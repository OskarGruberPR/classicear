import type {Prepared} from '../src/data/prepared.ts';
import type {WorkInfo} from '../src/data/works.ts';
import {metadataClient} from './metadata.ts';
import {resolveComposition} from './composition.ts';

type Recording = {id:string; isrc?:string};
const metadata = metadataClient(process.env.METADATA_USER_AGENT || 'ClassicEar/0.1 (classical playlist preparation)');
export async function prepareTracks(
  tracks:Recording[], saved:Prepared['tracks'], refresh=false,
  progress?:(track:Recording, done:number, reason?:string,details?:WorkInfo)=>void,
  lookup=metadata
) {
  const prepared:Prepared['tracks'] = {};
  for (const [i,track] of tracks.entries()) {
    const entry = saved[track.id];
    let reason:string|undefined;
    let details:WorkInfo|undefined;
    if (entry && (entry.source==='reviewed' || !refresh)) prepared[track.id]=entry;
    else {
      const result = track.isrc ? await resolveComposition(track.isrc,lookup) : {reason:'No ISRC'};
      if ('reason' in result) {reason=result.reason;details=result.details}
      else prepared[track.id]=result;
    }
    progress?.(track,i+1,reason,details);
  }
  return Object.fromEntries(Object.entries(prepared).sort(([a],[b])=>a.localeCompare(b,'en')));
}
