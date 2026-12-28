import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {AIProjectClient} from '@azure/ai-projects';
import {DefaultAzureCredential} from '@azure/identity';
import {z} from 'zod';
import {parsePlaylistId,type Prepared} from '../src/data/prepared.ts';
import {spotify} from './spotify-client.ts';
import {savePlaylist} from './playlist-files.ts';
import {foundryInput,foundryPiece,foundryResultSchema,foundryRetryDelay,retryableFoundryError} from './foundry-playlist.ts';

const {values}=parseArgs({options:{playlist:{type:'string'},report:{type:'string'},concurrency:{type:'string'},refresh:{type:'boolean'}}});
const entrySchema=z.object({
  id:z.string(),input:z.string(),status:z.enum(['pending','completed','error']),
  result:foundryResultSchema.optional(),output:z.array(z.unknown()).optional(),error:z.string().optional()
});
const previousSchema=z.object({version:z.literal(1),agent:z.object({endpoint:z.string(),name:z.string(),version:z.string()}),
  playlist:z.object({id:z.string()}),tracks:z.array(entrySchema)});
type Entry=z.infer<typeof entrySchema>;

async function main() {
  if (!values.playlist) throw Error('Usage: npm run prepare:foundry -- --playlist URL_OR_ID [--concurrency 12] [--report FILE]');
  const id=parsePlaylistId(values.playlist);
  const concurrency=Number(values.concurrency??'12');
  if (!Number.isInteger(concurrency)||concurrency<1||concurrency>32) throw Error('Concurrency must be between 1 and 32.');
  const endpoint=process.env.FOUNDRY_PROJECT_ENDPOINT || 'https://classicear-resource.services.ai.azure.com/api/projects/classicear';
  const agentName=process.env.FOUNDRY_AGENT_NAME || 'classicear-research-metadata';
  const agentVersion=process.env.FOUNDRY_AGENT_VERSION || '2';
  const url=new URL(endpoint);
  if (url.protocol!=='https:' || url.username || url.password || url.search || url.hash) throw Error('Invalid Foundry project endpoint.');
  const market=process.env.SPOTIFY_MARKET || 'DE';
  if (!/^[A-Z]{2}$/.test(market)) throw Error('Invalid SPOTIFY_MARKET');
  const reportPath=resolve(values.report || `assets/analysis/${id}-foundry.json`);
  const api=await spotify();
  const [name,playlist]=await Promise.all([api.playlistName(id),api.tracks(id,market)]);
  if (!playlist.tracks.length) throw Error('No eligible Spotify tracks found.');
  const previous=new Map<string,Entry>();
  if (!values.refresh) {
    try {
      const report=previousSchema.parse(JSON.parse(await readFile(reportPath,'utf8')));
      if (report.playlist.id!==id || report.agent.endpoint!==endpoint || report.agent.name!==agentName || report.agent.version!==agentVersion)
        throw Error('Existing report belongs to a different playlist or agent; choose another report or use --refresh.');
      for (const entry of report.tracks) if (entry.status==='completed' && entry.result) previous.set(entry.id,entry);
    } catch (error) {
      if (!(error && typeof error==='object' && 'code' in error && error.code==='ENOENT')) throw error;
    }
  }
  const entries:Entry[]=playlist.tracks.map(track=>{
    const input=JSON.stringify(foundryInput(track));
    const saved=previous.get(track.id);
    return saved?.input===input ? saved : {id:track.id,input,status:'pending'};
  });
  const startedAt=new Date().toISOString();
  const credential=new DefaultAzureCredential();
  if (!await credential.getToken('https://ai.azure.com/.default')) throw Error('Azure authentication failed.');
  const project=new AIProjectClient(endpoint,credential);
  const client=project.getOpenAIClient({maxRetries:0});
  const directory=new URL('../assets/playlists/public/',import.meta.url);
  await mkdir(dirname(reportPath),{recursive:true});
  async function save(status:'running'|'completed'|'completed_with_errors') {
    const completed=entries.filter(entry=>entry.status==='completed');
    const playable=completed.filter(entry=>entry.result && foundryPiece(entry.result)).length;
    const report={version:1,startedAt,updatedAt:new Date().toISOString(),status,
      agent:{endpoint,name:agentName,version:agentVersion},
      playlist:{id,name,market,totalItems:playlist.total,eligibleUniqueTracks:entries.length,excludedOrDuplicateItems:playlist.excluded},
      summary:{completed:completed.length,playable,pending:entries.filter(e=>e.status==='pending').length,
        errors:entries.filter(e=>e.status==='error').length,incomplete:completed.length-playable},
      note:'Foundry outputs are unreviewed suggestions. Spotify album release years are not composition years.',tracks:entries};
    const temp=reportPath+'.'+process.pid+'.tmp';
    await writeFile(temp,JSON.stringify(report,null,2)+'\n','utf8');
    await rename(temp,reportPath);
  }
  let saving=Promise.resolve();
  function checkpoint() {saving=saving.then(()=>save('running'));return saving}
  await save('running');
  let next=0;
  let authFailed=false;
  let interval=4000;
  let nextStart=0;
  let blockedUntil=0;
  async function waitForSlot() {
    while (true) {
      const delay=Math.max(nextStart,blockedUntil)-Date.now();
      if (delay<=0) {nextStart=Date.now()+interval;return}
      await new Promise(resolve=>setTimeout(resolve,delay));
    }
  }
  async function worker() {
    while (next<entries.length && !authFailed) {
      const index=next++;
      const entry=entries[index];
      if (entry.status==='completed') continue;
      try {
        let lastError:unknown;
        for (let attempt=0;attempt<10;attempt++) {
          try {
            await waitForSlot();
            const response=await client.responses.create({input:entry.input,store:false},
              {body:{agent_reference:{name:agentName,version:agentVersion,type:'agent_reference'}},timeout:120000});
            if (response.status!=='completed' || !response.output_text) throw Error(`Agent response ${response.status}: ${response.error?.message ?? 'no output'}`);
            entry.result=foundryResultSchema.parse(JSON.parse(response.output_text));
            entry.output=response.output;
            entry.status='completed';
            interval=Math.max(4000,Math.floor(interval*0.98));
            delete entry.error;
            lastError=undefined;
            break;
          } catch (error) {
            lastError=error;
            if (!retryableFoundryError(error) || attempt===9) break;
            const rateLimited=error && typeof error==='object' && 'status' in error && error.status===429;
            if (rateLimited) {
              interval=Math.min(30000,interval*2);
              blockedUntil=Math.max(blockedUntil,Date.now()+Math.max(15000,foundryRetryDelay(error,attempt))+Math.random()*1000);
              console.log(`Rate limited; pausing requests and spacing starts by ${Math.round(interval/1000)} seconds.`);
            } else await new Promise(resolve=>setTimeout(resolve,foundryRetryDelay(error,attempt)+Math.random()*1000));
          }
        }
        if (lastError) throw lastError;
      } catch (error) {
        entry.status='error';
        entry.error=error instanceof Error ? error.message : 'Unknown agent error';
        if (error && typeof error==='object' && 'status' in error && (error.status===401||error.status===403)) authFailed=true;
      }
      await checkpoint();
      console.log(`${index+1}/${entries.length}: ${entry.status}${entry.result&&!foundryPiece(entry.result)?' (incomplete)':''}`);
    }
  }
  await Promise.all(Array.from({length:concurrency},()=>worker()));
  await saving;
  const failed=entries.some(entry=>entry.status!=='completed');
  await save(failed?'completed_with_errors':'completed');
  if (failed) throw Error('Some tracks failed or were not attempted. Rerun the same command to resume; the game playlist was not replaced.');
  const tracks:Prepared['tracks']={};
  for (const entry of entries) {
    const piece=entry.result && foundryPiece(entry.result);
    if (piece) tracks[entry.id]=piece;
  }
  if (!Object.keys(tracks).length) throw Error('No complete quiz entries. The game playlist was not replaced.');
  await savePlaylist(directory,{id,name,tracks});
  console.log(`${name}: ${entries.length} agent responses, ${Object.keys(tracks).length} playable; report: ${reportPath}`);
}

main().catch((error:unknown)=>{console.error(error instanceof Error?error.message:'Foundry preparation failed');process.exitCode=1});
