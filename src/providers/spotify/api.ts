import type {Track} from '../../game/engine';

type Transport=(path:string,init?:RequestInit)=>Promise<Response>;
export type SpotifyPlaylist={id:string;name:string;owner:string|null;total:number|null;url:string};
export type SpotifyImport={tracks:Track[];total:number;excluded:number};
type PlaybackFailure='no_active_device'|'device'|'track'|'unknown';
export class SpotifyApiError extends Error {
 readonly status:number;
 readonly retryAfter:number|null;
 readonly playbackFailure?:PlaybackFailure;
 constructor(status:number,retryAfter:number|null=null,playbackFailure?:PlaybackFailure){
  super(status===403?'Spotify verweigert den Zugriff. Prüfe App-Freigabe, Konto und Premium.':status===429?'Spotify begrenzt die Anfragen. Bitte später erneut versuchen.':playbackFailure?'Spotify konnte die Wiedergabe nicht starten.':status===404?'Diese Playlist ist nicht über deine Spotify-App verfügbar.':'Spotify ist momentan nicht erreichbar.');
  this.status=status;this.retryAfter=retryAfter;this.playbackFailure=playbackFailure;
 }
}
const object=(x:unknown):Record<string,unknown>|null=>x!==null&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:null;
// Keep only the category. Never surface Spotify's raw response or track details in a mystery round.
async function playbackFailure(response:Response):Promise<PlaybackFailure>{
 const body=object(await response.json().catch(()=>null));
 const error=object(body?.error);
 const reason=typeof error?.reason==='string'?error.reason:'';
 const message=typeof error?.message==='string'?error.message:'';
 if(reason==='NO_ACTIVE_DEVICE'||/no active device/i.test(message))return 'no_active_device';
 if(reason.includes('DEVICE')||/\bdevice\b/i.test(message))return 'device';
 if(/TRACK|INVALID_URI|NOT_PLAYABLE|CONTENT|CONTEXT|NON_PLAYABLE/.test(reason)||/\b(track|context|uri|content)\b/i.test(message))return 'track';
 return 'unknown';
}
export const spotifyUrl=(kind:'track'|'playlist',id:string)=>`https://open.spotify.com/${kind}/${id}`;
const validId=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z0-9]{1,128}$/.test(x);
function parseYear(value:unknown):number|null{if(typeof value!=='string'||!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(value))return null;const [year,month,day]=value.split('-').map(Number);if(year<1000||year>2100||month!==undefined&&(month<1||month>12))return null;if(day!==undefined){const date=new Date(Date.UTC(year,month-1,day));if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return null}return year}
function safeNext(value:unknown,expectedPath:string):string|null{if(value===null)return null;if(typeof value!=='string')throw Error('Invalid Spotify pagination.');const u=new URL(value);if(u.origin!=='https://api.spotify.com'||u.pathname!==expectedPath||u.username||u.password||u.hash)throw Error('Invalid Spotify pagination URL.');return u.pathname+u.search;}
function pageData(value:unknown,expectedPath:string){const data=object(value);if(!data||!Array.isArray(data.items)||!('next' in data))throw Error('Invalid Spotify response.');return {items:data.items as unknown[],next:safeNext(data.next,expectedPath)}}
export function normalizeSpotifyTrack(entry:unknown):Track|null{
  const row=object(entry);if(!row||row.is_local===true)return null;const track=object(row.item??row.track);if(!track||track.type!=='track'||!validId(track.id)||track.is_local===true||track.is_playable===false||track.restrictions||typeof track.name!=='string'||!track.name.trim())return null;
  const album=object(track.album);const year=parseYear(album?.release_date);if(year===null)return null;
  if(!Array.isArray(track.artists))return null;const names=track.artists.map(x=>object(x)?.name).filter((x):x is string=>typeof x==='string'&&!!x.trim());if(!names.length)return null;
  const code=object(track.external_ids)?.isrc;
  const isrc=typeof code==='string'&&/^[a-z]{2}[a-z0-9]{3}\d{7}$/i.test(code)?code.toUpperCase():undefined;
  return {id:`spotify:${track.id}`,isrc,title:track.name,artist:names.join(', '),artists:names,year,source:'spotify',spotifyUri:`spotify:track:${track.id}`,spotifyUrl:spotifyUrl('track',track.id),album:typeof album?.name==='string'?album.name:undefined,explicit:track.explicit===true,yearSource:'album'};
}
export class SpotifyApi{
 private readonly request:Transport;
 constructor(request:Transport){this.request=request}
 async playlistName(id:string):Promise<string>{
  if(!validId(id))throw Error('Invalid Spotify playlist ID.');
  const response=await this.fetch(`/v1/playlists/${id}?fields=name`);
  const name=object(await response.json())?.name;
  if(typeof name!=='string'||!name.trim())throw Error('Missing Spotify playlist name.');
  return name.trim();
 }
 private async fetch(path:string,init?:RequestInit){
  const r=await this.request(path,init);
  if(!r.ok){
   const seconds=Number(r.headers.get('Retry-After'));
   const failure=r.status===404&&path.startsWith('/v1/me/player')?await playbackFailure(r):undefined;
   throw new SpotifyApiError(r.status,Number.isFinite(seconds)&&seconds>0?seconds:null,failure);
  }
  return r;
 }
 private async pages(path:string,expectedPath:string):Promise<unknown[]>{let next:string|null=path;const all:unknown[]=[];const seen=new Set<string>();while(next){if(seen.has(next)||seen.size>=200)throw Error('Invalid Spotify pagination.');seen.add(next);const response=await this.fetch(next);const page=pageData(await response.json(),expectedPath);all.push(...page.items);next=page.next}return all}
 async playlists(userId:string):Promise<SpotifyPlaylist[]>{const items=await this.pages('/v1/me/playlists?limit=50','/v1/me/playlists');const seen=new Set<string>();const result:SpotifyPlaylist[]=[];for(const value of items){const p=object(value);const owner=object(p?.owner);if(!p||!validId(p.id)||typeof p.name!=='string'||typeof owner?.id!=='string'||seen.has(p.id))continue;seen.add(p.id);const counts=object(p.items)??object(p.tracks);result.push({id:p.id,name:p.name,owner:owner.id,total:typeof counts?.total==='number'?counts.total:null,url:spotifyUrl('playlist',p.id)})}return result.sort((a,b)=>Number(b.owner===userId)-Number(a.owner===userId)||a.name.localeCompare(b.name));}
 async tracks(id:string,market?:string):Promise<SpotifyImport>{if(!validId(id))throw Error('Invalid Spotify playlist ID.');const path=`/v1/playlists/${id}/items`;const query=market?`limit=50&market=${encodeURIComponent(market)}`:'limit=50';const rows=await this.pages(`${path}?${query}`,path);const tracks:Track[]=[];const seen=new Set<string>();for(const row of rows){const track=normalizeSpotifyTrack(row);if(!track||seen.has(track.id))continue;seen.add(track.id);tracks.push(track)}return {tracks,total:rows.length,excluded:rows.length-tracks.length};}
 async transfer(deviceId:string,signal:AbortSignal){
  if(!deviceId)throw Error('Invalid Spotify device.');
  await this.fetch('/v1/me/player',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({device_ids:[deviceId],play:false}),signal});
 }
 async start(deviceId:string,uri:string,signal?:AbortSignal){if(!deviceId||!/^spotify:track:[A-Za-z0-9]+$/.test(uri))throw Error('Invalid Spotify track or device.');await this.fetch(`/v1/me/player/play?device_id=${encodeURIComponent(deviceId)}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({uris:[uri],position_ms:0}),...(signal?{signal}:{})})}
}
