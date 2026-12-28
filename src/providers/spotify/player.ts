import {SpotifyApi,SpotifyApiError} from './api';
import {SpotifyAuthError} from './auth';

type PlayerState={paused:boolean;position:number;duration:number;track_window?:{current_track?:{uri?:string}}}|null;
type SdkPlayer={addListener:(event:string,callback:(value:never)=>void)=>boolean;connect:()=>Promise<boolean>;disconnect:()=>void;activateElement:()=>Promise<void>;pause:()=>Promise<void>;resume:()=>Promise<void>;seek:(position:number)=>Promise<void>;getCurrentState:()=>Promise<PlayerState>};
type SdkNamespace={Player:new (options:{name:string;getOAuthToken:(callback:(token:string)=>void)=>void;volume:number})=>SdkPlayer};
declare global {interface Window {Spotify?:SdkNamespace;onSpotifyWebPlaybackSDKReady?:()=>void}}

export type SpotifyPlayerErrorCode='authentication'|'reauthorize'|'configuration'|'account'|'initialization'|'temporary'|'not_ready'|'playback'|'autoplay'|'ended'|'cancelled';
export class SpotifyPlayerError extends Error {constructor(public readonly code:SpotifyPlayerErrorCode){super(code);this.name='SpotifyPlayerError'}}

let sdkPromise:Promise<SdkNamespace>|null=null;
function loadSdk():Promise<SdkNamespace>{
 if(window.Spotify)return Promise.resolve(window.Spotify);if(sdkPromise)return sdkPromise;
 sdkPromise=new Promise<SdkNamespace>((resolve,reject)=>{const script=document.createElement('script');script.src='https://sdk.scdn.co/spotify-player.js';script.async=true;const timer=setTimeout(()=>{script.remove();reject(new SpotifyPlayerError('temporary'))},20000);const previous=window.onSpotifyWebPlaybackSDKReady;window.onSpotifyWebPlaybackSDKReady=()=>{clearTimeout(timer);previous?.();if(window.Spotify)resolve(window.Spotify);else reject(new SpotifyPlayerError('initialization'))};script.onerror=()=>{clearTimeout(timer);script.remove();reject(new SpotifyPlayerError('temporary'))};document.head.appendChild(script)}).catch(e=>{sdkPromise=null;throw e});return sdkPromise;
}
function tokenError(error:unknown):SpotifyPlayerError{return new SpotifyPlayerError(error instanceof SpotifyAuthError&&error.code==='reauthorize'?'reauthorize':error instanceof SpotifyAuthError&&error.code==='configuration'?'configuration':'temporary')}

// Connect can lag behind the SDK's ready event, including after a reconnect.
const deviceRetryDelays=[500,1000,1500];
function waitForConnect(signal:AbortSignal,delay:number){
 return new Promise<void>((resolve,reject)=>{
  const cancel=()=>{clearTimeout(timer);reject(new SpotifyPlayerError('cancelled'))};
  const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve()},delay);
  if(signal.aborted)cancel();
  else signal.addEventListener('abort',cancel,{once:true});
 });
}

export class SpotifyPlayer{
 private player:SdkPlayer|null=null;private deviceId:string|null=null;private initializing:Promise<void>|null=null;private lifecycle=0;private command=0;private request:AbortController|null=null;private retryAt=0;private expectedUri:string|null=null;private expectedTrackStarted=false;private playbackRequested=false;private cancelInitialization:(()=>void)|null=null;
 constructor(private readonly api:SpotifyApi,private readonly getToken:()=>Promise<string|null>,private readonly onError:(error:SpotifyPlayerError)=>void,private readonly refreshToken:()=>Promise<string|null>){}
 isReady(){return !!this.deviceId&&!!this.player}
 private releaseSdk(){
  const old=this.player;
  this.player=null;
  this.deviceId=null;
  // disconnect() can synchronously emit not_ready for the obsolete SDK instance.
  old?.disconnect();
 }
 async initialize():Promise<void>{
  if(this.isReady())return;if(this.initializing)return this.initializing;const generation=this.lifecycle;
  this.initializing=(async()=>{
   const sdk=await loadSdk();if(generation!==this.lifecycle)throw new SpotifyPlayerError('cancelled');
   for(let attempt=0;attempt<2;attempt++){
    try {await this.connectSdk(sdk,generation);return}
    catch(error){
     if(generation!==this.lifecycle)throw new SpotifyPlayerError('cancelled');
     this.releaseSdk();
     if(!(error instanceof SpotifyPlayerError&&error.code==='authentication'&&attempt===0))throw error;
     let refreshed:string|null;try{refreshed=await this.refreshToken()}catch(cause){throw tokenError(cause)}
     if(generation!==this.lifecycle)throw new SpotifyPlayerError('cancelled');
     if(!refreshed)throw new SpotifyPlayerError('reauthorize');
    }
   }
  })().finally(()=>{if(generation===this.lifecycle)this.initializing=null});return this.initializing;
 }
 private async connectSdk(sdk:SdkNamespace,generation:number):Promise<void>{
  this.releaseSdk();
  let finish:((error?:SpotifyPlayerError)=>void)|null=null;
  const player=new sdk.Player({name:'ClassicEar',volume:0.8,getOAuthToken:callback=>{void this.getToken().then(token=>{if(generation!==this.lifecycle||this.player!==player)return;if(token)callback(token);else if(finish)finish(new SpotifyPlayerError('reauthorize'));else{this.deviceId=null;this.onError(new SpotifyPlayerError('reauthorize'))}}).catch(error=>{if(generation!==this.lifecycle||this.player!==player)return;const failure=tokenError(error);if(finish)finish(failure);else{this.deviceId=null;this.onError(failure)}})}});this.player=player;
  await new Promise<void>((resolve,reject)=>{
   let settled=false;const timer=setTimeout(()=>finish?.(new SpotifyPlayerError('temporary')),20000);
   finish=(error?:SpotifyPlayerError)=>{if(settled)return;settled=true;clearTimeout(timer);this.cancelInitialization=null;finish=null;if(error)reject(error);else resolve()};
   this.cancelInitialization=()=>finish?.(new SpotifyPlayerError('cancelled'));
   player.addListener('ready',((data:{device_id:string})=>{if(generation!==this.lifecycle||this.player!==player)return;if(!data?.device_id){finish?.(new SpotifyPlayerError('not_ready'));return}this.deviceId=data.device_id;finish?.()}) as (value:never)=>void);
   player.addListener('not_ready',((data:{device_id?:string})=>{
    if(generation!==this.lifecycle||this.player!==player)return;
    if(data?.device_id&&this.deviceId&&data.device_id!==this.deviceId)return;
    this.deviceId=null;
    const error=new SpotifyPlayerError('not_ready');
    if(finish)finish(error);else this.onError(error);
   }) as (value:never)=>void);
   player.addListener('player_state_changed',((state:PlayerState)=>{if(generation!==this.lifecycle||this.player!==player)return;const uri=state?.track_window?.current_track?.uri;if(!this.expectedUri||!uri)return;if(uri===this.expectedUri)this.expectedTrackStarted=true;else if(this.expectedTrackStarted){this.expectedUri=null;this.expectedTrackStarted=false;void player.pause().catch(()=>{});this.onError(new SpotifyPlayerError('ended'))}}) as (value:never)=>void);
   for(const event of ['initialization_error','authentication_error','account_error','playback_error'])player.addListener(event,(()=>{if(generation!==this.lifecycle||this.player!==player)return;const code:SpotifyPlayerErrorCode=event==='account_error'?'account':event==='authentication_error'?'authentication':event==='initialization_error'?'initialization':'playback';const error=new SpotifyPlayerError(code);if(finish)finish(error);else{if(code==='authentication'||code==='account'||code==='initialization')this.deviceId=null;this.onError(error)}}) as (value:never)=>void);
   player.addListener('autoplay_failed',(()=>{
    if(generation===this.lifecycle&&this.player===player&&this.playbackRequested)this.onError(new SpotifyPlayerError('autoplay'));
   }) as (value:never)=>void);
   void player.connect().then(ok=>{if(!ok)finish?.(new SpotifyPlayerError('temporary'))}).catch(()=>finish?.(new SpotifyPlayerError('temporary')));
  });
 }
 async play(uri:string){
  if(Date.now()<this.retryAt)throw new SpotifyApiError(429,Math.ceil((this.retryAt-Date.now())/1000));
  const command=++this.command;
  this.request?.abort();
  const controller=new AbortController();
  this.request=controller;
  const checkCurrent=()=>{if(command!==this.command)throw new SpotifyPlayerError('cancelled')};
  let transfer=false;
  let deviceFailures=0;
  let activated:SdkPlayer|null=null;
  try{
   for(let attempt=0;attempt<=deviceRetryDelays.length;attempt++){
    if(!this.isReady())await this.initialize();
    checkCurrent();
    const player=this.player;
    let deviceId=this.deviceId;
    try{
     if(!player)throw new SpotifyPlayerError('not_ready');
     if(activated!==player){
      deviceFailures=0;
      try{await player.activateElement()}catch{throw new SpotifyPlayerError('autoplay')}
      activated=player;
      checkCurrent();
      // A blocked start can leave the requested track loaded and paused.
      if(this.playbackRequested&&this.expectedUri===uri){
       const state=await player.getCurrentState().catch(()=>null);
       checkCurrent();
       if(this.deviceId===deviceId&&state?.track_window?.current_track?.uri===uri){
        if(state.paused)await player.resume();
        checkCurrent();
        return;
       }
      }
     }
     if(attempt>0)await waitForConnect(controller.signal,deviceRetryDelays[attempt-1]);
     checkCurrent();
     deviceId=this.deviceId;
     if(!deviceId||player!==this.player)throw new SpotifyPlayerError('not_ready');
     // Never fall back to another device on the host's account.
     if(transfer){
      await this.api.transfer(deviceId,controller.signal);
      await waitForConnect(controller.signal,500);
      checkCurrent();
      if(deviceId!==this.deviceId)throw new SpotifyPlayerError('not_ready');
      transfer=false;
     }
     this.expectedUri=uri;
     this.expectedTrackStarted=false;
     this.playbackRequested=true;
     await this.api.start(deviceId,uri,controller.signal);
     checkCurrent();
     if(deviceId!==this.deviceId)throw new SpotifyPlayerError('not_ready');
     return;
    }catch(error){
     checkCurrent();
     const missing=error instanceof SpotifyApiError&&error.status===404&&error.playbackFailure!=='track';
     if(!missing&&!(error instanceof SpotifyPlayerError&&error.code==='not_ready'))throw error;
     this.expectedUri=null;
     this.playbackRequested=false;
     const ambiguous=missing&&error.playbackFailure==='unknown';
     const exhausted=attempt>=(ambiguous?1:deviceRetryDelays.length);
     // Keep the player activated by the click through two transient play failures.
     // Replacing it during a timer can lose browser playback permission.
     if(this.deviceId===deviceId){
      deviceFailures++;
      if(exhausted||transfer||deviceFailures>=3)this.releaseSdk();
     }
     if(exhausted)throw error;
     if(missing&&error.playbackFailure==='no_active_device')transfer=true;
    }
   }
  }catch(error){
   checkCurrent();
   this.expectedUri=null;
   this.playbackRequested=false;
   if(error instanceof SpotifyApiError&&error.status===429)this.retryAt=Date.now()+(error.retryAfter??30)*1000;
   throw error;
  }finally{if(this.request===controller)this.request=null}
 }
 async pause(){await this.player?.pause()}
 async resume(restart=false){
  const command=this.command;
  const player=this.player;
  if(!player||!this.deviceId)throw new SpotifyPlayerError('not_ready');
  await player.activateElement();
  if(command!==this.command)throw new SpotifyPlayerError('cancelled');
  if(restart)await player.seek(0);
  if(command!==this.command)throw new SpotifyPlayerError('cancelled');
  if(!this.deviceId||this.player!==player)throw new SpotifyPlayerError('not_ready');
  await player.resume();
 }
 async restart(){await this.resume(true)}
 async state(){return this.player?.getCurrentState()??null}
 stop(){this.command++;this.expectedUri=null;this.expectedTrackStarted=false;this.request?.abort();this.request=null;const shouldPause=this.playbackRequested;this.playbackRequested=false;if(this.player&&shouldPause)void this.player.pause().catch(()=>{});}
 disconnect(){this.lifecycle++;this.cancelInitialization?.();this.cancelInitialization=null;this.stop();this.releaseSdk();this.initializing=null}
}
