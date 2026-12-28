import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {SpotifyAuthError} from './auth';
import {connectSpotify,disconnectSpotify,getSpotifyAccessToken,processSpotifyCallback,refreshSpotifyAccessToken,retrySpotifySession,spotifyConfigured,spotifyGameEnabled,spotifyHasGameScopes,subscribeSpotifySessionExpired,type SpotifyProfile} from './browser';

type Status='disconnected'|'connecting'|'connected'|'error';
type ErrorKind='reauthorize'|'configuration'|'temporary'|'unknown';
type SpotifyAuth={
  status:Status;profile:SpotifyProfile|null;error:ErrorKind|null;configured:boolean;gameEnabled:boolean;canPlay:boolean;refreshing:boolean;refreshedAt:number|null;
  signIn:(forGame?:boolean)=>void;signOut:()=>void;retry:()=>void;
  getAccessToken:()=>Promise<string|null>;refreshAccessToken:()=>Promise<string|null>;
};
const Context=createContext<SpotifyAuth|null>(null);
// Run before rendering, so a one-time callback is consumed once under StrictMode.
const startup=processSpotifyCallback();
function errorKind(error:unknown):ErrorKind{return error instanceof SpotifyAuthError?error.code:'unknown'}

export function SpotifyAuthProvider({children}:{children:ReactNode}){
  const [status,setStatus]=useState<Status>(startup?'connecting':'disconnected');
  const [profile,setProfile]=useState<SpotifyProfile|null>(null);
  const [error,setError]=useState<ErrorKind|null>(null);
  const [refreshing,setRefreshing]=useState(false);
  const [refreshedAt,setRefreshedAt]=useState<number|null>(null);
  const generation=useRef(0);

  useEffect(()=>{
    let active=true;
    if(startup)void startup.then(result=>{if(active){setProfile(result);setStatus(result?'connected':'disconnected')}}).catch(cause=>{if(active){setError(errorKind(cause));setStatus('error')}});
    return()=>{active=false};
  },[]);
  useEffect(()=>subscribeSpotifySessionExpired(()=>{generation.current++;setProfile(null);setError('reauthorize');setRefreshedAt(null);setRefreshing(false);setStatus('disconnected')}),[]);
  function signOut(){generation.current++;disconnectSpotify();setProfile(null);setError(null);setRefreshedAt(null);setRefreshing(false);setStatus('disconnected')}
  function signIn(forGame=false){const current=++generation.current;setError(null);setStatus('connecting');void connectSpotify(forGame).catch(cause=>{if(current===generation.current){setError(errorKind(cause));setStatus('error')}})}
  function retry(){
    const current=++generation.current;setError(null);setStatus('connecting');const pending=retrySpotifySession();
    if(!pending){setStatus('disconnected');return}
    void pending.then(result=>{if(current===generation.current){setProfile(result);setStatus(result?'connected':'disconnected')}}).catch(cause=>{if(current===generation.current){setError(errorKind(cause));setStatus('error')}});
  }
  async function withSession(renew:()=>Promise<string|null>):Promise<string|null>{
    const current=generation.current;
    try {const token=await renew();if(current!==generation.current)return null;setError(null);if(!token){setProfile(null);setStatus('disconnected')}return token}
    catch(cause){if(current===generation.current){const kind=cause instanceof SpotifyAuthError?cause.code:'temporary';setError(kind);if(kind==='reauthorize'){setProfile(null);setStatus('disconnected')}}throw cause}
  }
  async function refreshAccessToken(){
    const current=generation.current;setRefreshing(true);
    try {const token=await withSession(refreshSpotifyAccessToken);if(token&&current===generation.current)setRefreshedAt(Date.now());return token}
    finally{if(current===generation.current)setRefreshing(false)}
  }
  return <Context.Provider value={{status,profile,error,configured:spotifyConfigured(),gameEnabled:spotifyGameEnabled(),canPlay:spotifyGameEnabled()&&spotifyHasGameScopes(),refreshing,refreshedAt,signIn,signOut,retry,getAccessToken:()=>withSession(getSpotifyAccessToken),refreshAccessToken}}>{children}</Context.Provider>;
}
export function useSpotifyAuth(){const auth=useContext(Context);if(!auth)throw Error('useSpotifyAuth must be used within SpotifyAuthProvider.');return auth}
