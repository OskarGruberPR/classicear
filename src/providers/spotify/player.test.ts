import {afterEach,expect,it,vi} from 'vitest';
import {SpotifyApi} from './api';
import {SpotifyPlayer,SpotifyPlayerError} from './player';
import {SpotifyAuthError} from './auth';
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers()});

function playbackFixture(){
 vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
 const devices:BrowserDevice[]=[];
 class BrowserDevice {
  handlers=new Map<string,(event:unknown)=>void>();
  id='browser-'+(devices.length+1);
  constructor(){devices.push(this)}
  addListener(name:string,handler:(event:unknown)=>void){this.handlers.set(name,handler);return true}
  async connect(){this.handlers.get('ready')?.({device_id:this.id});return true}
  disconnect=vi.fn(()=>this.handlers.get('not_ready')?.({device_id:this.id}));
  activateElement=vi.fn(async()=>{});
  resume=vi.fn(async()=>{});
  getCurrentState=vi.fn(async()=>({paused:true,track_window:{current_track:{uri:'spotify:track:other'}}}));
  pause=vi.fn(async()=>{});
 }
 vi.stubGlobal('window',{Spotify:{Player:BrowserDevice}});
 const request=vi.fn<(path:string,init?:RequestInit)=>Promise<Response>>().mockImplementation(async()=>new Response(null,{status:204}));
 const onError=vi.fn();
 const refresh=vi.fn(async()=>'fresh-token');
 const player=new SpotifyPlayer(new SpotifyApi(request),async()=>'token',onError,refresh);
 return {player,request,devices,onError,refresh};
}

const missing=(reason:string)=>Response.json({error:{status:404,reason}},{status:404});

it('never resumes an unrelated track after blocked autoplay and ignores late events after stop',async()=>{
 const {player,request,devices,onError}=playbackFixture();
 await player.play('spotify:track:quiz');
 const blocked=devices[0].handlers.get('autoplay_failed');
 blocked?.({});
 expect(onError).toHaveBeenCalledWith(expect.objectContaining({code:'autoplay'}));
 await player.play('spotify:track:quiz');
 expect(devices[0].resume).not.toHaveBeenCalled();
 expect(request).toHaveBeenCalledTimes(2);
 player.stop();
 blocked?.({});
 expect(onError).toHaveBeenCalledOnce();
 player.disconnect();
});

it('gives a newly announced device time to register without immediately disconnecting it',async()=>{
 const {player,request,devices}=playbackFixture();
 request.mockResolvedValueOnce(missing('DEVICE_NOT_FOUND'));
 const pending=player.play('spotify:track:abc');
 await vi.advanceTimersByTimeAsync(499);
 expect(request).toHaveBeenCalledTimes(1);
 await vi.advanceTimersByTimeAsync(1);
 await pending;
 expect(request.mock.calls.map(([path])=>path)).toEqual([
  '/v1/me/player/play?device_id=browser-1','/v1/me/player/play?device_id=browser-1'
 ]);
 expect(devices).toHaveLength(1);
 player.disconnect();
});

it('keeps the click-activated player through two consecutive device 404s',async()=>{
 const {player,request,devices}=playbackFixture();
 for(let i=0;i<2;i++)request.mockResolvedValueOnce(Response.json({error:{status:404,message:'Device not found'}},{status:404}));
 await player.initialize();
 const pending=player.play('spotify:track:abc');
 await vi.advanceTimersByTimeAsync(1500);
 await pending;
 expect(request).toHaveBeenCalledTimes(3);
 expect(devices).toHaveLength(1);
 expect(devices[0].activateElement).toHaveBeenCalledOnce();
 expect(devices[0].disconnect).not.toHaveBeenCalled();
 player.disconnect();
});

it('re-registers a persistently missing device once mid-game',async()=>{
 const {player,request,devices,onError,refresh}=playbackFixture();
 await player.initialize();
 await player.play('spotify:track:first');
 player.stop();
 for(let i=0;i<3;i++)request.mockResolvedValueOnce(missing('DEVICE_NOT_FOUND'));
 const pending=player.play('spotify:track:second');
 await vi.advanceTimersByTimeAsync(3000);
 await pending;
 expect(request.mock.calls.slice(1).map(([path])=>path)).toEqual([
  '/v1/me/player/play?device_id=browser-1','/v1/me/player/play?device_id=browser-1',
  '/v1/me/player/play?device_id=browser-1','/v1/me/player/play?device_id=browser-2'
 ]);
 for(const [,init] of request.mock.calls.slice(1)){
  expect(init?.body).toBe(JSON.stringify({uris:['spotify:track:second'],position_ms:0}));
 }
 expect(devices[0].disconnect).toHaveBeenCalledOnce();
 expect(devices[1].activateElement).toHaveBeenCalledOnce();
 devices[0].handlers.get('not_ready')?.({});
 expect(player.isReady()).toBe(true);
 expect(onError).not.toHaveBeenCalled();
 expect(refresh).not.toHaveBeenCalled();
 player.disconnect();
});

it('transfers to the current browser when Spotify reports no active device',async()=>{
 const {player,request}=playbackFixture();
 request.mockResolvedValueOnce(missing('NO_ACTIVE_DEVICE'));
 await player.initialize();
 const pending=player.play('spotify:track:abc');
 await vi.advanceTimersByTimeAsync(1500);
 await pending;
 expect(request).toHaveBeenCalledTimes(3);
 expect(request).toHaveBeenNthCalledWith(2,'/v1/me/player',expect.objectContaining({
  method:'PUT',body:JSON.stringify({device_ids:['browser-1'],play:false}),signal:expect.any(AbortSignal)
 }));
 expect(request.mock.calls[2][0]).toBe('/v1/me/player/play?device_id=browser-1');
 player.disconnect();
});

it('retries a missing transfer destination on the replacement browser before starting',async()=>{
 const {player,request}=playbackFixture();
 request.mockResolvedValueOnce(missing('NO_ACTIVE_DEVICE')).mockResolvedValueOnce(missing('DEVICE_NOT_FOUND'));
 const pending=player.play('spotify:track:abc');
 await vi.advanceTimersByTimeAsync(2500);
 await pending;
 expect(request.mock.calls.map(([path])=>path)).toEqual([
  '/v1/me/player/play?device_id=browser-1','/v1/me/player','/v1/me/player','/v1/me/player/play?device_id=browser-2'
 ]);
 expect(request.mock.calls[2][1]?.body).toBe(JSON.stringify({device_ids:['browser-2'],play:false}));
 player.disconnect();
});

it('bounds retries for persistent device errors and starts a manual retry with a fresh device',async()=>{
 const {player,request}=playbackFixture();
 request.mockImplementation(async()=>missing('DEVICE_NOT_FOUND'));
 const pending=expect(player.play('spotify:track:abc')).rejects.toMatchObject({status:404,playbackFailure:'device'});
 await vi.advanceTimersByTimeAsync(10000);
 await pending;
 expect(request).toHaveBeenCalledTimes(4);
 expect(player.isReady()).toBe(false);
 request.mockResolvedValueOnce(new Response(null,{status:204}));
 await player.play('spotify:track:abc');
 expect(request.mock.calls[4][0]).toBe('/v1/me/player/play?device_id=browser-3');
 player.disconnect();
});

it('limits recovery for ambiguous 404s and discards the device if retry fails',async()=>{
 const {player,request}=playbackFixture();
 request.mockResolvedValueOnce(new Response(null,{status:404})).mockResolvedValueOnce(new Response('Not Found',{status:404}));
 await player.initialize();
 const pending=expect(player.play('spotify:track:abc')).rejects.toMatchObject({status:404,playbackFailure:'unknown'});
 await vi.advanceTimersByTimeAsync(2000);
 await pending;
 expect(request).toHaveBeenCalledTimes(2);
 expect(player.isReady()).toBe(false);
 await player.play('spotify:track:abc');
 expect(request.mock.calls[2][0]).toBe('/v1/me/player/play?device_id=browser-2');
 player.disconnect();
});

it('cancels the retry if the host has already moved on',async()=>{
 const {player,request}=playbackFixture();
 request.mockResolvedValueOnce(missing('NO_ACTIVE_DEVICE'));
 await player.initialize();
 const pending=expect(player.play('spotify:track:abc')).rejects.toMatchObject({code:'cancelled'});
 await vi.advanceTimersByTimeAsync(600);
 expect(request).toHaveBeenCalledTimes(2);
 player.stop();
 await vi.advanceTimersByTimeAsync(2000);
 await pending;
 expect(request).toHaveBeenCalledTimes(2);
 expect(request.mock.calls[1][1]?.signal?.aborted).toBe(true);
 player.disconnect();
});

it('uses a replacement ID announced during a request and ignores late events for the previous ID',async()=>{
 const {player,request,devices,onError}=playbackFixture();
 await player.initialize();
 request.mockImplementationOnce(async()=>{
  devices[0].handlers.get('ready')?.({device_id:'replacement'});
  devices[0].handlers.get('not_ready')?.({device_id:'browser-1'});
  return missing('DEVICE_NOT_FOUND');
 });
 const pending=player.play('spotify:track:abc');
 await vi.advanceTimersByTimeAsync(1000);
 await pending;
 expect(request.mock.calls[1][0]).toBe('/v1/me/player/play?device_id=replacement');
 expect(devices).toHaveLength(1);
 expect(onError).not.toHaveBeenCalled();
 player.disconnect();
});

it('does not resume a stale track after stopping during activation',async()=>{
 const {player,devices}=playbackFixture();
 await player.initialize();
 await player.play('spotify:track:abc');
 const pending=player.restart();
 player.stop();
 await expect(pending).rejects.toMatchObject({code:'cancelled'});
 expect(devices[0].activateElement).toHaveBeenCalledTimes(2);
 player.disconnect();
});

it('keeps a working device for unavailable tracks, denied access and rate limits',async()=>{
 const {player,request,devices}=playbackFixture();
 request.mockResolvedValueOnce(missing('TRACK_NOT_FOUND'))
  .mockResolvedValueOnce(new Response(null,{status:403}))
  .mockResolvedValueOnce(new Response(null,{status:429,headers:{'Retry-After':'10'}}));
 await player.initialize();
 await expect(player.play('spotify:track:abc')).rejects.toMatchObject({status:404,playbackFailure:'track'});
 await expect(player.play('spotify:track:abc')).rejects.toMatchObject({status:403});
 await expect(player.play('spotify:track:abc')).rejects.toMatchObject({status:429});
 await expect(player.play('spotify:track:abc')).rejects.toMatchObject({status:429});
 expect(devices).toHaveLength(1);
 expect(player.isReady()).toBe(true);
 expect(request).toHaveBeenCalledTimes(3);
 player.disconnect();
});
it('registers a Spotify device and plays only on that device',async()=>{
 const events=new Map<string,(x:unknown)=>void>();const instance={addListener:(event:string,callback:(x:unknown)=>void)=>{events.set(event,callback);return true},connect:vi.fn(async()=>{queueMicrotask(()=>events.get('ready')?.({device_id:'device'}));return true}),disconnect:vi.fn(),activateElement:vi.fn(async()=>{}),pause:vi.fn(async()=>{}),resume:vi.fn(async()=>{}),seek:vi.fn(async()=>{}),getCurrentState:vi.fn(async()=>null)};
 class FakePlayer{constructor(){return instance}}
 vi.stubGlobal('window',{Spotify:{Player:FakePlayer}});const request=vi.fn().mockResolvedValue(new Response(null,{status:204}));const player=new SpotifyPlayer(new SpotifyApi(request),async()=>'token',vi.fn(),async()=>'new-token');await player.initialize();expect(player.isReady()).toBe(true);await player.play('spotify:track:abc');expect(instance.activateElement).toHaveBeenCalled();expect(request).toHaveBeenCalledWith('/v1/me/player/play?device_id=device',expect.objectContaining({method:'PUT'}));events.get('player_state_changed')?.({track_window:{current_track:{uri:'spotify:track:abc'}}});events.get('player_state_changed')?.({track_window:{current_track:{uri:'spotify:track:unrelated'}}});expect(instance.pause).toHaveBeenCalled();player.stop();await player.play('spotify:track:def');expect(request).toHaveBeenCalledTimes(2);player.disconnect();expect(instance.disconnect).toHaveBeenCalled();
});
it('refreshes once and reconnects when the SDK rejects its access token',async()=>{
 let current='old-token';let attempts=0;const supplied:string[]=[];const listeners:Map<string,(x:unknown)=>void>[]=[];const refresh=vi.fn(async()=>{current='fresh-token';return current});
 class FakePlayer{private handlers=new Map<string,(x:unknown)=>void>();constructor(private options:{getOAuthToken:(callback:(token:string)=>void)=>void}){listeners.push(this.handlers)}addListener(name:string,fn:(x:unknown)=>void){this.handlers.set(name,fn);return true}connect(){attempts++;const attempt=attempts;this.options.getOAuthToken(token=>{supplied.push(token);queueMicrotask(()=>this.handlers.get(attempt===1?'authentication_error':'ready')?.(attempt===1?{}:{device_id:'device'}))});return Promise.resolve(true)}disconnect(){}activateElement(){return Promise.resolve()}pause(){return Promise.resolve()}resume(){return Promise.resolve()}seek(){return Promise.resolve()}getCurrentState(){return Promise.resolve(null)}}
 vi.stubGlobal('window',{Spotify:{Player:FakePlayer}});const onError=vi.fn();const player=new SpotifyPlayer(new SpotifyApi(vi.fn()),async()=>current,onError,refresh);await player.initialize();expect(player.isReady()).toBe(true);expect(refresh).toHaveBeenCalledTimes(1);expect(supplied).toEqual(['old-token','fresh-token']);listeners[0].get('not_ready')?.({});expect(player.isReady()).toBe(true);expect(onError).not.toHaveBeenCalled();player.disconnect();
});
it('does not mislabel Premium or temporary token failures as an expired login',async()=>{
 const events=new Map<string,(x:unknown)=>void>();class FakePlayer{addListener(name:string,fn:(x:unknown)=>void){events.set(name,fn);return true}connect(){queueMicrotask(()=>events.get('account_error')?.({}));return Promise.resolve(true)}disconnect(){}activateElement(){return Promise.resolve()}pause(){return Promise.resolve()}resume(){return Promise.resolve()}seek(){return Promise.resolve()}getCurrentState(){return Promise.resolve(null)}}
 vi.stubGlobal('window',{Spotify:{Player:FakePlayer}});const refresh=vi.fn(async()=>'token');const player=new SpotifyPlayer(new SpotifyApi(vi.fn()),async()=>'token',vi.fn(),refresh);await expect(player.initialize()).rejects.toMatchObject({code:'account'} satisfies Partial<SpotifyPlayerError>);expect(refresh).not.toHaveBeenCalled();
});
it('stops after one refresh when the SDK still rejects the player',async()=>{
 let attempts=0;class FakePlayer{private handlers=new Map<string,(x:unknown)=>void>();constructor(private options:{getOAuthToken:(callback:(token:string)=>void)=>void}){}addListener(name:string,fn:(x:unknown)=>void){this.handlers.set(name,fn);return true}connect(){attempts++;this.options.getOAuthToken(()=>queueMicrotask(()=>this.handlers.get('authentication_error')?.({})));return Promise.resolve(true)}disconnect(){}activateElement(){return Promise.resolve()}pause(){return Promise.resolve()}resume(){return Promise.resolve()}seek(){return Promise.resolve()}getCurrentState(){return Promise.resolve(null)}}
 vi.stubGlobal('window',{Spotify:{Player:FakePlayer}});const refresh=vi.fn(async()=>'fresh-token');const player=new SpotifyPlayer(new SpotifyApi(vi.fn()),async()=>'token',vi.fn(),refresh);await expect(player.initialize()).rejects.toMatchObject({code:'authentication'});expect(refresh).toHaveBeenCalledTimes(1);expect(attempts).toBe(2);expect(player.isReady()).toBe(false);
});
it('distinguishes an expired authorization from a temporary token failure',async()=>{
 class FakePlayer{constructor(private options:{getOAuthToken:(callback:(token:string)=>void)=>void}){}addListener(){return true}connect(){this.options.getOAuthToken(()=>{});return Promise.resolve(true)}disconnect(){}activateElement(){return Promise.resolve()}pause(){return Promise.resolve()}resume(){return Promise.resolve()}seek(){return Promise.resolve()}getCurrentState(){return Promise.resolve(null)}}
 vi.stubGlobal('window',{Spotify:{Player:FakePlayer}});const refresh=vi.fn(async()=>'token');const expired=new SpotifyPlayer(new SpotifyApi(vi.fn()),async()=>{throw new SpotifyAuthError('reauthorize','expired')},vi.fn(),refresh);await expect(expired.initialize()).rejects.toMatchObject({code:'reauthorize'});const offline=new SpotifyPlayer(new SpotifyApi(vi.fn()),async()=>{throw Error('offline')},vi.fn(),refresh);await expect(offline.initialize()).rejects.toMatchObject({code:'temporary'});expect(refresh).not.toHaveBeenCalled();
});
