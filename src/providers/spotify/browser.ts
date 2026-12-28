import {authorizeUrl,clearPendingAuthorization,consumeCallback,TokenManager,type Config,type Tokens} from './auth';

const SESSION_KEY='trackback.spotify.session.v1';
const config=():Config=>({clientId:import.meta.env.VITE_SPOTIFY_CLIENT_ID||'',redirectUri:import.meta.env.VITE_SPOTIFY_REDIRECT_URI||'',enabled:import.meta.env.VITE_SPOTIFY_ENABLED==='true',approved:import.meta.env.VITE_SPOTIFY_APPROVAL_CONFIRMED==='true'});
export type SpotifyProfile={id:string;displayName:string};
let manager:TokenManager|null=null;
let startupPromise:Promise<SpotifyProfile|null>|null=null;
let generation=0;
let callbackController:AbortController|null=null;
const expiredListeners=new Set<()=>void>();
export function subscribeSpotifySessionExpired(listener:()=>void){expiredListeners.add(listener);return()=>{expiredListeners.delete(listener)}}
// Spotify's Web Playback SDK guide lists streaming plus these two account scopes.
// ClassicEar itself does not read or store the user's email address.
export const SPOTIFY_GAME_SCOPES=['playlist-read-private','streaming','user-read-email','user-read-private','user-modify-playback-state'] as const;

export function spotifyConfigured(){const c=config();return c.approved&&c.enabled&&!!c.clientId&&!!c.redirectUri}
export function spotifyGameEnabled(){return spotifyConfigured()&&import.meta.env.VITE_SPOTIFY_GAME_APPROVED==='true'&&import.meta.env.VITE_SPOTIFY_MYSTERY_METADATA_APPROVED==='true'}
export function spotifyHasGameScopes(){return !!manager?.hasScopes(SPOTIFY_GAME_SCOPES)}
export async function spotifyRequest(path:string,init:RequestInit={}):Promise<Response>{if(!spotifyGameEnabled())throw Error('Spotify game approval is required.');if(!manager||!spotifyHasGameScopes())throw Error('Spotify game permissions are missing. Reconnect.');return manager.authorizedFetch(path,init)}
export async function connectSpotify(gameplay=false){
  if(!spotifyConfigured())throw Error('Spotify is not configured or approval is not confirmed.');
  if(gameplay&&!spotifyGameEnabled())throw Error('Spotify game approval is required.');
  const currentGeneration=generation;const url=await authorizeUrl(config(),'#/',gameplay?[...SPOTIFY_GAME_SCOPES]:[]);
  if(currentGeneration!==generation){clearPendingAuthorization();return}
  window.location.assign(url);
}
export function disconnectSpotify(){generation++;callbackController?.abort();callbackController=null;manager?.clear();manager=null;clearPendingAuthorization();sessionStorage.removeItem(SESSION_KEY);startupPromise=null}
export async function getSpotifyAccessToken():Promise<string|null>{return manager?manager.getAccessToken():null}
export async function refreshSpotifyAccessToken():Promise<string|null>{return manager?manager.refresh():null}
export function retrySpotifySession():Promise<SpotifyProfile|null>|null{startupPromise=null;return processSpotifyCallback()}

function saveSession(tokens:Tokens|null){
  if(!tokens?.refreshToken){sessionStorage.removeItem(SESSION_KEY);return}
  const {clientId,redirectUri}=config();
  sessionStorage.setItem(SESSION_KEY,JSON.stringify({clientId,redirectUri,refreshToken:tokens.refreshToken,scope:tokens.scope}));
}
function loadSession():Tokens|null{
  try {const raw=sessionStorage.getItem(SESSION_KEY);if(!raw)return null;const item:unknown=JSON.parse(raw);if(!item||typeof item!=='object')throw Error('Invalid session');const value=item as Record<string,unknown>;const c=config();if(value.clientId!==c.clientId||value.redirectUri!==c.redirectUri||typeof value.refreshToken!=='string'||!value.refreshToken||typeof value.scope!=='string')throw Error('Invalid session');return {accessToken:'',refreshToken:value.refreshToken,scope:value.scope,expiresAt:0}}catch{sessionStorage.removeItem(SESSION_KEY);return null}
}
async function validateProfile(candidate:TokenManager):Promise<SpotifyProfile>{
  const response=await candidate.authorizedFetch('/v1/me');
  if(!response.ok)throw Error(response.status===403?'The account or app is not eligible for this request.':'Spotify account validation failed.');
  const data:unknown=await response.json();if(!data||typeof data!=='object'||!('id' in data)||typeof data.id!=='string'||!data.id)throw Error('Spotify returned an invalid profile.');
  const name='display_name' in data&&typeof data.display_name==='string'&&data.display_name.trim()?data.display_name:data.id;
  return {id:data.id,displayName:name};
}

/** Process the entry URL or restore the same tab once, including under React StrictMode. */
export function processSpotifyCallback():Promise<SpotifyProfile|null>|null{
  if(startupPromise)return startupPromise;
  const url=new URL(window.location.href);
  const isCallback=url.searchParams.has('code')||url.searchParams.has('error')||url.searchParams.has('state');
  if(!isCallback&&!spotifyConfigured())return null;
  const existing=isCallback?null:loadSession();if(!isCallback&&!existing)return null;
  const cleaned=new URL(url);for(const key of ['code','state','error'])cleaned.searchParams.delete(key);
  if(isCallback)history.replaceState(history.state,'',cleaned.pathname+cleaned.search+cleaned.hash);
  const currentGeneration=generation;
  const controller=new AbortController();callbackController=controller;
  startupPromise=(async()=>{
    let candidate:TokenManager|null=null;
    try{
      const callback=isCallback?await consumeCallback(config(),url,fetch.bind(globalThis),controller.signal):null;
      if(currentGeneration!==generation)throw Error('Spotify connection cancelled.');
      candidate=new TokenManager(config(),fetch.bind(globalThis),tokens=>{if(currentGeneration===generation){saveSession(tokens);if(!tokens)for(const listener of expiredListeners)listener()}});
      manager=candidate;
      candidate.set(callback?callback.tokens:existing!);
      const profile=await validateProfile(candidate);
      if(currentGeneration!==generation)throw Error('Spotify connection cancelled.');
      if(callback)history.replaceState(history.state,'',cleaned.pathname+cleaned.search+callback.route);
      return profile;
    }catch(error){
      // Refresh failures caused by network or server outages retain the session for retry.
      if(currentGeneration===generation&&(!candidate||!candidate.hasRefreshToken()))disconnectSpotify();
      throw error;
    }finally{if(callbackController===controller)callbackController=null}
  })();
  return startupPromise;
}
