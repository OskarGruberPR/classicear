import {z} from 'zod';
import type {Game} from '../game/engine';
import type {PlaylistTrack} from './years';
import {importFields, importedInfo, workFields, type WorkInfo} from './works.ts';
const year=z.number().int().min(1000).max(2100);
const track=workFields.extend({id:z.string(),title:z.string(),artist:z.string(),year,releaseYear:year.optional(),yearSource:z.enum(['manual','composition']).optional(),source:z.enum(['demo','local']),filename:z.string().optional(),start:z.number().optional()});
const playlistTrack=track.extend({year:year.optional(),compositionYear:year.optional()})
 .refine(t=>t.year!==undefined||t.compositionYear!==undefined);
const player=z.object({name:z.string(),color:z.string(),timeline:z.array(track),correct:z.number().int().nonnegative(),incorrect:z.number().int().nonnegative()});
const gameSchema=z.object({version:z.literal(1),players:z.array(player).min(1).max(8),pool:z.array(track),active:z.number().int().nonnegative(),current:track.nullable(),phase:z.enum(['guess','reveal','over']),selected:z.number().int().nullable(),correct:z.boolean().nullable(),valid:z.array(z.number()),round:z.number(),target:z.number(),difficulty:z.enum(['classic','expert','legend']),started:z.number(),ended:z.number().optional(),reason:z.enum(['win','exhausted']).optional()}).refine(g=>g.active<g.players.length&&!!g.current);
export function loadGame():Game|null {try {const s=localStorage.getItem('trackback.game.v1'); if(!s)return null; const p=gameSchema.safeParse(JSON.parse(s)); return p.success?p.data:null;}catch{return null;}}
export function saveGame(g:Game|null){try{if(g&&g.current?.source!=='spotify')localStorage.setItem('trackback.game.v1',JSON.stringify(g));else localStorage.removeItem('trackback.game.v1');}catch{/* storage can be unavailable */}}
export function loadLocalTracks():PlaylistTrack[]{try{const raw=localStorage.getItem('trackback.local.v1');if(!raw)return [];const result=z.array(playlistTrack).safeParse(JSON.parse(raw));return result.success?result.data.filter(t=>t.source==='local'):[]}catch{return []}}
export function saveLocalTracks(tracks:PlaylistTrack[]){try{localStorage.setItem('trackback.local.v1',JSON.stringify(tracks))}catch{/* storage can be unavailable */}}
const db=()=>new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open('trackback',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
export async function saveFiles(files:File[]){const d=await db();await new Promise<void>((resolve,reject)=>{const tx=d.transaction('files','readwrite');for(const f of files)tx.objectStore('files').put(f,f.name);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});d.close();}
export async function getFile(name:string):Promise<Blob|null>{const d=await db();return new Promise((resolve,reject)=>{const r=d.transaction('files').objectStore('files').get(name);r.onsuccess=()=>{d.close();resolve(r.result??null)};r.onerror=()=>{d.close();reject(r.error)}});}
function parseRows(text:string,filename:string){let rows:unknown; if(filename.toLowerCase().endsWith('.json'))rows=JSON.parse(text);else {const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/);const parse=(line:string)=>{const result:string[]=[];let value='',quoted=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'&&quoted&&line[i+1]==='"'){value+='"';i++;}else if(c==='"')quoted=!quoted;else if(c===','&&!quoted){result.push(value.trim());value='';}else value+=c;}if(quoted)throw Error('Invalid CSV');result.push(value.trim());return result;};const headers=parse(lines.shift()??'');rows=lines.filter(Boolean).map(line=>Object.fromEntries(parse(line).map((v,i)=>[headers[i],v])));}
 return rows;
}

const inputYear=z.union([year,z.string().regex(/^\d{4}$/).transform(Number).pipe(year)]);
const optionalYear=z.preprocess(value=>value===''?undefined:value,inputYear.optional());
const playlist=z.array(importFields.extend({
 title:z.string().trim().min(1).max(200),
 artist:z.string().trim().min(1).max(200),
 release_year:optionalYear,
 composition_year:optionalYear,
 filename:z.string().trim().min(1).max(255)
}).refine(row=>row.release_year!==undefined||row.composition_year!==undefined)).min(1).max(5000);

export function parsePlaylist(text:string,filename:string):PlaylistTrack[]{
 const parsed=playlist.parse(parseRows(text,filename));
 if(new Set(parsed.map(r=>r.filename.toLowerCase())).size!==parsed.length)throw Error('Duplicate filenames');
 return parsed.map(r=>({
  id:`local:${r.filename.toLowerCase()}`,title:r.title,artist:r.artist,...importedInfo(r),
  year:r.release_year,compositionYear:r.composition_year,filename:r.filename,source:'local'
 }));
}

// Only match a unique title, optionally narrowed to one of the credited artists.
export function readCompositions(text:string,filename:string,tracks:PlaylistTrack[]){
 const rows=z.array(importFields.extend({
  title:z.string().trim().min(1),artist:z.string().trim().optional(),composition_year:inputYear
 })).min(1).max(5000).parse(parseRows(text,filename));
 const works=new Map<string,WorkInfo & {compositionYear:number}>();
 const byTitle=new Map<string,PlaylistTrack[]>();
 for(const track of tracks){
  const key=track.title.trim().toLowerCase();
  if(!byTitle.has(key))byTitle.set(key,[]);
  byTitle.get(key)!.push(track);
 }
 for(const row of rows){
  const matches=(byTitle.get(row.title.toLowerCase())??[]).filter(t=>
   !row.artist||[t.artist,...t.artists??[]].some(name=>name.trim().toLowerCase()===row.artist?.toLowerCase())
  );
  if(matches.length!==1)continue;
  const id=matches[0].id;
  const previous=works.get(id);
  const fields={...importedInfo(row),compositionYear:row.composition_year};
  if(previous && Object.entries(fields).some(([key,value])=>{
   const old=previous[key as keyof typeof previous];
   return old!==undefined && old!==value;
  }))throw Error('Conflicting composition details');
  works.set(id,{...previous,...fields});
 }
 return works;
}
