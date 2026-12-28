import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {parsePlaylistId} from '../src/data/prepared.ts';
import {spotify} from './spotify-client.ts';
import {metadataClient} from './metadata.ts';
import {createAnalyzer,hasErrors,type Analysis} from './analyze-playlist.ts';

const {values}=parseArgs({options:{playlist:{type:'string'},output:{type:'string'},refresh:{type:'boolean'}}});

async function main() {
  if (!values.playlist || !values.output) throw Error('Usage: npm run analyze:playlist -- --playlist URL_OR_ID --output FILE');
  const id=parsePlaylistId(values.playlist);
  const file=resolve(values.output);
  const api=await spotify();
  const market=process.env.SPOTIFY_MARKET || 'DE';
  if (!/^[A-Z]{2}$/.test(market)) throw Error('Invalid SPOTIFY_MARKET');
  const [name,playlist]=await Promise.all([api.playlistName(id),api.tracks(id,market)]);
  if (!playlist.tracks.length) throw Error('No eligible Spotify tracks found.');
  const previous=new Map<string,Analysis>();
  if (!values.refresh) {
    try {
      const report=JSON.parse(await readFile(file,'utf8')) as {playlist?:{id?:string};tracks?:Array<{analysis?:Analysis}>};
      if (report.playlist?.id!==id || !Array.isArray(report.tracks)) throw Error('Output belongs to a different playlist or is not an analysis report.');
      for (const entry of report.tracks) if (entry.analysis && !hasErrors(entry.analysis)) previous.set(entry.analysis.spotify.id,entry.analysis);
    } catch (error) {
      if (!(error && typeof error==='object' && 'code' in error && error.code==='ENOENT')) throw error;
    }
  }
  const startedAt=new Date().toISOString();
  const entries: Array<{position:number;trackId:string;analysis?:Analysis}> = playlist.tracks.map((track,index)=>({
    position:index+1,trackId:track.id,analysis:previous.get(track.id)
  }));
  const clients=new Map<string,ReturnType<typeof metadataClient>>();
  const failures=new Map<string,number>();
  const get=async (url:string) => {
    const host=new URL(url).hostname;
    if ((failures.get(host)??0)>=3) throw Error(`Skipped: ${host} unavailable after three failed requests; retry this report later.`);
    let client=clients.get(host);
    if (!client) {client=metadataClient(process.env.METADATA_USER_AGENT || 'ClassicEar/0.1 (classical playlist analysis)');clients.set(host,client)}
    try {const response=await client(url);failures.set(host,0);return response}
    catch(error) {failures.set(host,(failures.get(host)??0)+1);throw error}
  };
  const analyze=createAnalyzer(get);
  await mkdir(dirname(file),{recursive:true});
  async function save(finished:boolean) {
    const analyses=entries.flatMap(entry=>entry.analysis?[entry.analysis]:[]);
    const status=!finished?'running':analyses.some(hasErrors)?'completed_with_errors':'completed';
    const report={version:1,startedAt,updatedAt:new Date().toISOString(),status,
      playlist:{id,name,market,totalItems:playlist.total,eligibleUniqueTracks:playlist.tracks.length,excludedOrDuplicateItems:playlist.excluded},
      notes:['Spotify releaseYear is the album release year, not the composition year.',
        'Wikidata is queried independently for each MusicBrainz work, including ambiguous matches.',
        'Errors and unrequested lookups are not evidence that data is absent.',
        'MusicBrainz composer dates and Wikidata dates can represent ranges or imprecise dates; they are not automatically verified.',
        'Field coverage counts tracks with at least one value, including ambiguous works; presence does not mean correctness or quiz eligibility.'],
      summary:{analyzed:analyses.length,pending:entries.length-analyses.length,withErrors:analyses.filter(hasErrors).length,
        musicbrainz:Object.fromEntries(['found','multiple_works','no_work','not_found','not_requested','error'].map(s=>[s,analyses.filter(a=>a.musicbrainz.status===s).length])),
        wikidata:{workResults:analyses.flatMap(a=>a.works).length,
          found:analyses.flatMap(a=>a.works).filter(w=>w.wikidata.status==='found').length,
          notFound:analyses.flatMap(a=>a.works).filter(w=>w.wikidata.status==='not_found').length,
          errors:analyses.flatMap(a=>a.works).filter(w=>w.wikidata.status==='error').length},
        fieldCoverage:{
          spotify:{title:analyses.filter(a=>!!a.spotify.title).length,artists:analyses.filter(a=>a.spotify.artists.length>0).length,
            album:analyses.filter(a=>!!a.spotify.album).length,releaseYear:analyses.filter(a=>!!a.spotify.releaseYear).length,isrc:analyses.filter(a=>!!a.spotify.isrc).length},
          musicbrainz:{workTitle:analyses.filter(a=>a.works.some(w=>w.musicbrainz.status==='found'&&!!w.musicbrainz.title)).length,
            workType:analyses.filter(a=>a.works.some(w=>w.musicbrainz.status==='found'&&!!w.musicbrainz.type)).length,
            composer:analyses.filter(a=>a.works.some(w=>w.musicbrainz.status==='found'&&w.musicbrainz.composers.some(c=>!!c.name))).length,
            composerDates:analyses.filter(a=>a.works.some(w=>w.musicbrainz.status==='found'&&w.musicbrainz.composers.some(c=>!!c.begin||!!c.end))).length},
          wikidata:{workLabel:analyses.filter(a=>a.works.some(w=>w.wikidata.status==='found'&&w.wikidata.items.some(i=>!!i.label))).length,
            composer:analyses.filter(a=>a.works.some(w=>w.wikidata.status==='found'&&w.wikidata.items.some(i=>i.composers.length>0))).length,
            genre:analyses.filter(a=>a.works.some(w=>w.wikidata.status==='found'&&w.wikidata.items.some(i=>i.genres.length>0))).length,
            dates:analyses.filter(a=>a.works.some(w=>w.wikidata.status==='found'&&w.wikidata.items.some(i=>i.dates.length>0))).length}}},tracks:entries};
    const temp=file+'.tmp';
    await writeFile(temp,JSON.stringify(report,null,2)+'\n','utf8');
    await rename(temp,file);
  }
  await save(false);
  let nextIndex=0;
  let saving=Promise.resolve();
  async function worker() {
    while (nextIndex<playlist.tracks.length) {
      const index=nextIndex++;
      const track=playlist.tracks[index];
      if (entries[index].analysis) continue;
      entries[index].analysis=await analyze(track);
      saving=saving.then(()=>save(false));
      await saving;
      console.log(`${index+1}/${entries.length}: ${track.title} — ${entries[index].analysis.musicbrainz.status}`);
    }
  }
  await Promise.all(Array.from({length:24},()=>worker()));
  await save(true);
  console.log(`Report saved to ${file}`);
}

main().catch((error:unknown)=>{console.error(error instanceof Error?error.message:'Analysis failed');process.exitCode=1});
