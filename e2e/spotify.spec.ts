import {test,expect} from '@playwright/test';
test('mocked Spotify sign-in, session restore and logout',async({page})=>{
 const tokenBodies:string[]=[];let calls=0;let refreshFailure=false;
 await page.route('https://accounts.spotify.com/authorize**',async route=>{calls++;const u=new URL(route.request().url());expect(u.searchParams.get('code_challenge_method')).toBe('S256');expect(u.searchParams.has('code_verifier')).toBe(false);expect(u.searchParams.get('scope')).toBe('playlist-read-private streaming user-read-email user-read-private user-modify-playback-state');await route.fulfill({status:302,headers:{location:`http://127.0.0.1:5174/?code=mock-code&state=${u.searchParams.get('state')}`}})});
 await page.route('https://accounts.spotify.com/api/token',async route=>{calls++;if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type'}});return}tokenBodies.push(route.request().postData()??'');if(refreshFailure){await route.fulfill({status:503,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{}'});return}await route.fulfill({status:200,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:JSON.stringify({access_token:'mock-access',refresh_token:tokenBodies.length===1?'mock-refresh':'rotated-refresh',expires_in:3600,scope:'playlist-read-private streaming user-read-email user-read-private user-modify-playback-state'})})});
 await page.route('https://api.spotify.com/**',async route=>{calls++;if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET, OPTIONS','access-control-allow-headers':'authorization'}});return}expect(route.request().url()).toBe('https://api.spotify.com/v1/me');await route.fulfill({status:200,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:JSON.stringify({id:'host',display_name:'Test Host'})})});
 await page.goto('http://127.0.0.1:5174/');await page.getByRole('button',{name:'Start playing'}).click();await page.getByRole('button',{name:'Play quiz'}).click();expect(calls).toBe(0);await page.getByRole('button',{name:'Sign in with Spotify'}).click();await page.waitForURL(/127\.0\.0\.1:5174\/#\//);await page.getByText('Timeline and demo').click();await expect(page.getByText('Signed in as Test Host')).toBeVisible();expect(tokenBodies[0]).toContain('grant_type=authorization_code');expect(tokenBodies[0]).toContain('code_verifier=');expect(tokenBodies[0]).toContain('client_id=mock-client');
 await page.reload();await page.getByRole('button',{name:'Start playing'}).click();await page.getByRole('button',{name:'Play quiz'}).click();await page.getByText('Timeline and demo').click();await expect(page.getByText('Signed in as Test Host')).toBeVisible();expect(tokenBodies[1]).toContain('grant_type=refresh_token');const saved=await page.evaluate(()=>sessionStorage.getItem('trackback.spotify.session.v1'));expect(saved).not.toContain('mock-access');expect(saved).toContain('rotated-refresh');
 refreshFailure=true;await page.getByRole('button',{name:'Refresh connection'}).click();await expect(page.getByRole('alert')).toContainText('temporarily unavailable');await expect(page.getByText('Signed in as Test Host')).toBeVisible();expect(await page.evaluate(()=>sessionStorage.getItem('trackback.spotify.session.v1'))).toContain('rotated-refresh');
 refreshFailure=false;await page.getByRole('button',{name:'Refresh connection'}).click();await expect(page.getByRole('status')).toContainText('Connection refreshed');await expect(page.getByRole('alert')).toHaveCount(0);await page.getByRole('button',{name:'Disconnect'}).click();expect(await page.evaluate(()=>sessionStorage.getItem('trackback.spotify.session.v1'))).toBeNull();
});
test('asks existing Spotify sessions for the additional web-player permissions',async({page})=>{
 const oldScopes='playlist-read-private streaming user-modify-playback-state';const newScopes='playlist-read-private streaming user-read-email user-read-private user-modify-playback-state';
 await page.addInitScript(({oldScopes})=>{if(location.hostname==='127.0.0.1'&&!sessionStorage.getItem('trackback.spotify.session.v1'))sessionStorage.setItem('trackback.spotify.session.v1',JSON.stringify({clientId:'mock-client',redirectUri:'http://127.0.0.1:5174/',refreshToken:'old-refresh',scope:oldScopes}))},{oldScopes});
 await page.route('https://accounts.spotify.com/authorize**',async route=>{const u=new URL(route.request().url());expect(u.searchParams.get('scope')).toBe(newScopes);await route.fulfill({status:302,headers:{location:`http://127.0.0.1:5174/?code=mock-code&state=${u.searchParams.get('state')}`}})});
 await page.route('https://accounts.spotify.com/api/token',async route=>{const refresh=route.request().postData()?.includes('grant_type=refresh_token');await route.fulfill({status:200,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:JSON.stringify({access_token:'mock-access',refresh_token:'mock-refresh',expires_in:3600,scope:refresh?oldScopes:newScopes})})});
 await page.route('https://api.spotify.com/**',async route=>{const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET, OPTIONS','access-control-allow-headers':'authorization','content-type':'application/json'};if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers});return}await route.fulfill({status:200,headers,body:JSON.stringify({id:'host',display_name:'Test Host'})})});
 await page.goto('http://127.0.0.1:5174/');await page.getByRole('button',{name:'Start playing'}).click();await page.getByRole('button',{name:'Play quiz'}).click();await expect(page.getByRole('button',{name:'Authorize Spotify gameplay'})).toBeVisible();await page.getByRole('button',{name:'Authorize Spotify gameplay'}).click();await page.waitForURL(/127\.0\.0\.1:5174\/#\//);await page.getByText('Timeline and demo').click();await expect(page.getByRole('button',{name:'Choose Spotify playlist'})).toBeVisible();
});
test('selects a Spotify playlist and plays a mystery track with the official player interface',async({page})=>{
 const playbackCalls:{device:string|null;uri:string}[]=[];
 let missingDevices=0;
 await page.route('https://accounts.spotify.com/authorize**',async route=>{const state=new URL(route.request().url()).searchParams.get('state');await route.fulfill({status:302,headers:{location:`http://127.0.0.1:5174/?code=mock-code&state=${state}`}})});
 await page.route('https://accounts.spotify.com/api/token',async route=>{const refresh=route.request().postData()?.includes('grant_type=refresh_token');await route.fulfill({status:200,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:JSON.stringify({access_token:refresh?'refreshed-access':'mock-access',refresh_token:'mock-refresh',expires_in:3600,scope:'playlist-read-private streaming user-read-email user-read-private user-modify-playback-state'})})});
 await page.route('https://sdk.scdn.co/spotify-player.js',async route=>{await route.fulfill({status:200,contentType:'application/javascript',body:`window.__spotifySdkAttempts=0;window.Spotify={Player:class {constructor(options){window.__trackbackDevice=this;this.handlers={};this.options=options} addListener(name,fn){this.handlers[name]=fn;return true} connect(){return new Promise(resolve=>this.options.getOAuthToken(token=>{const attempt=++window.__spotifySdkAttempts;window.__spotifySdkReceivedToken=attempt===1?token==='mock-access':token==='refreshed-access';queueMicrotask(()=>attempt===1?this.handlers.authentication_error({}):this.handlers.ready({device_id:'mock-device-'+attempt}));resolve(true)}))} disconnect(){} activateElement(){return Promise.resolve()} pause(){return Promise.resolve()} resume(){return Promise.resolve()} seek(){return Promise.resolve()} getCurrentState(){return Promise.resolve({paused:false,position:1000,duration:200000})}}};window.onSpotifyWebPlaybackSDKReady();`})});
 await page.route('https://api.spotify.com/**',async route=>{const request=route.request();const url=new URL(request.url());const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,PUT,OPTIONS','access-control-allow-headers':'authorization,content-type','content-type':'application/json'};if(request.method()==='OPTIONS'){await route.fulfill({status:204,headers});return}
  if(url.pathname==='/v1/me/player/play'){
   const uri=JSON.parse(request.postData()??'{}').uris[0];
   expect(uri).toMatch(/^spotify:track:/);
   playbackCalls.push({device:url.searchParams.get('device_id'),uri});
   if(missingDevices>0){
    missingDevices--;
    await route.fulfill({status:404,headers,json:{error:{status:404,message:'Player command failed: Device not found'}}});
   }else await route.fulfill({status:204,headers});
   return;
  }
  let payload:unknown;if(url.pathname==='/v1/me')payload={id:'host',display_name:'Test Host'};else if(url.pathname==='/v1/me/playlists')payload={items:[{id:'p1',name:'My Mix',owner:{id:'host'},items:{total:8}}],next:null};else if(url.pathname==='/v1/playlists/p1/items')payload={items:Array.from({length:8},(_,i)=>({item:{type:'track',id:`song${i}`,name:`Song ${i}`,artists:[{name:'Artist'}],album:{name:'Album',release_date:String(1980+i)}}})),next:null};else throw Error('Unexpected mocked API path');await route.fulfill({status:200,headers,body:JSON.stringify(payload)})});
 await page.goto('http://127.0.0.1:5174/');await page.getByRole('button',{name:'Start playing'}).click();await page.getByRole('button',{name:'Play quiz'}).click();await page.getByRole('button',{name:'Sign in with Spotify'}).click();await page.waitForURL(/127\.0\.0\.1:5174\/#\//);await page.getByText('Timeline and demo').click();await page.getByRole('button',{name:'Choose Spotify playlist'}).click();await page.getByRole('button',{name:/My Mix/}).click();await expect(page.getByText('8 playable')).toBeVisible();await page.getByRole('button',{name:'Continue with this playlist'}).click();await expect(page.getByText('Spotify player is ready.')).toBeVisible();expect(await page.evaluate(()=>Reflect.get(window,'__spotifySdkReceivedToken'))).toBe(true);expect(await page.evaluate(()=>Reflect.get(window,'__spotifySdkAttempts'))).toBe(2);await page.getByLabel('Cards to win').selectOption('5');await page.getByRole('button',{name:'Start game'}).click();await expect(page.getByText('Mystery track')).toBeVisible();await expect(page.getByRole('link',{name:/Song/})).toHaveCount(1);await page.getByRole('button',{name:'Play track'}).click();await expect(page.getByRole('button',{name:'Pause'})).toBeVisible();expect(playbackCalls[0].device).toBe('mock-device-2');expect(await page.evaluate(()=>localStorage.getItem('trackback.game.v1'))).toBeNull();await page.getByRole('button',{name:'Insert at position 1'}).click();await page.getByRole('button',{name:'Lock in answer'}).click();await expect(page.getByText('THE TRACK WAS')).toBeVisible();await page.getByRole('button',{name:'Next turn'}).click();await expect(page.getByText('Mystery track')).toBeVisible();
 // Spotify still cannot find the browser after a short wait. Retry the same song on a fresh device.
 missingDevices=2;
 await page.getByRole('button',{name:'Insert at position 1'}).click();
 await page.getByRole('button',{name:'Play track'}).click();
 await expect(page.getByRole('button',{name:'Pause'})).toBeVisible();
 expect(playbackCalls.map(c=>c.device)).toEqual(['mock-device-2','mock-device-2','mock-device-2','mock-device-3']);
 expect(new Set(playbackCalls.slice(1).map(c=>c.uri)).size).toBe(1);
 expect(playbackCalls[1].uri).not.toBe(playbackCalls[0].uri);
 await expect(page.getByRole('alert')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Insert at position 1'})).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'Lock in answer'}).click();
 await page.getByRole('button',{name:'Next turn'}).click();

 // A persistent 404 should leave the round intact and allow a fresh attempt.
 const turnStart=playbackCalls.length;
 missingDevices=4;
 await page.getByRole('button',{name:'Insert at position 1'}).click();
 await page.getByRole('button',{name:'Play track'}).click();
 await expect(page.getByRole('alert')).toContainText('cannot find the ClassicEar player (404)');
 await expect(page.getByText('Mystery track')).toBeVisible();
 expect(playbackCalls).toHaveLength(turnStart+4);
 await page.getByRole('button',{name:'Try again'}).click();
 await expect(page.getByRole('button',{name:'Pause'})).toBeVisible();
 await expect(page.getByRole('alert')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Insert at position 1'})).toHaveAttribute('aria-pressed','true');
 expect(playbackCalls.slice(turnStart).map(c=>c.device)).toEqual(['mock-device-3','mock-device-3','mock-device-4','mock-device-4','mock-device-5']);
 expect(new Set(playbackCalls.slice(turnStart).map(c=>c.uri)).size).toBe(1);

 // Losing device readiness during playback must not resume a stale SDK session.
 await page.evaluate(()=>Reflect.get(window,'__trackbackDevice').handlers.not_ready({device_id:'mock-device-5'}));
 await expect(page.getByRole('alert')).toContainText('device is not ready');
 await page.getByRole('button',{name:'Try again'}).click();
 await expect(page.getByRole('button',{name:'Pause'})).toBeVisible();
 expect(playbackCalls.at(-1)).toEqual({device:'mock-device-6',uri:playbackCalls[turnStart].uri});
 await expect(page.getByRole('alert')).toHaveCount(0);
});
