import {lookupResult,type LookupResult,type Prepared} from '../../data/prepared';
import {workFields} from '../../data/works';
import type {PlaylistTrack} from '../../data/years';

export function lookupEndpoint() {
  const configured=import.meta.env.VITE_METADATA_WORKER_URL?.trim();
  const local=(host:string)=>['127.0.0.1','localhost','[::1]'].includes(host);
  if (!configured) return local(location.hostname) ? '/lookup' : undefined;
  try {
    const url=new URL(configured);
    if (url.protocol==='https:' || (url.protocol==='http:' && local(url.hostname))) {
      return new URL('/lookup',url).href;
    }
  } catch { /* Invalid configuration still permits manual review. */ }
}

async function lookup(endpoint:string,isrc:string,signal:AbortSignal) {
  for (let attempt=0;attempt<3;attempt++) {
    const response=await fetch(endpoint,{
      method:'POST', body:isrc, credentials:'omit', referrerPolicy:'origin',
      redirect:'error',cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(60000)])
    });
    if (response.ok) return lookupResult.parse(await response.json());
    if (response.status!==429 || attempt===2) break;
    const seconds=Number(response.headers.get('Retry-After')) || 5;
    if (seconds>60 || seconds<1) break;
    await new Promise<void>((resolve,reject)=>{
      const cancel=()=>{clearTimeout(timer);reject(signal.reason)};
      const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve()},seconds*1000);
      signal.addEventListener('abort',cancel,{once:true});
    });
  }
  throw Error('Lookup unavailable');
}

export async function prepareForReview(
  tracks:PlaylistTrack[], previous:Prepared|undefined, endpoint:string|undefined,
  signal:AbortSignal, progress:(done:number)=>void
) {
  const matches=new Map<string,LookupResult>();
  const entries:Prepared['tracks']={};
  const review:PlaylistTrack[]=[];
  let unavailable=false, failures=0;
  for (const track of tracks) {
    const code=track.isrc;
    const saved=previous?.tracks[track.id];
    // A single bad response should not prevent later matches. During an outage,
    // stop sending requests and keep the remaining tracks available for editing.
    if (!saved && code && endpoint && !matches.has(code) && failures<2 && !signal.aborted) {
      try {
        matches.set(code,await lookup(endpoint,code,signal));
        failures=0;
      } catch {
        if (!signal.aborted) {
          matches.set(code,{reason:'Lookup unavailable'});
          unavailable=true;
          failures++;
        }
      }
    }
    const match=saved ?? (code ? matches.get(code) : undefined);
    const dated=match && 'year' in match ? match : undefined;
    if (dated) entries[track.id]=dated;
    const fields=match && 'reason' in match ? match.details : dated && workFields.parse(dated);
    review.push({...track,...fields,piece:fields?.piece || track.piece || track.title.slice(0,500),
      compositionYear:dated?.year ?? track.compositionYear});
    if (!signal.aborted) progress(review.length);
  }
  return {review,entries,unavailable};
}
