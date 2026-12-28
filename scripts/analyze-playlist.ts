import {z} from 'zod';
import type {Track} from '../src/game/engine.ts';

type Get = (url:string)=>Promise<unknown>;
type Issue = {status:'error'; message:string}|{status:'not_requested'; reason:string};
type Wikidata = Issue | {status:'found'|'not_found'; items:Array<{
  id:string; label?:string; composers:string[]; genres:string[];
  dates:Array<{value:string; precision?:string; start?:string; end?:string}>;
}>};
type Work = {id:string; musicbrainz:Issue|{status:'found'|'not_found'; title?:string|null; type?:string|null;
  composers:Array<{name?:string|null; begin?:string|null; end?:string|null}>}; wikidata:Wikidata};
export type Analysis = {
  spotify:{id:string; url?:string; title:string; artists:string[]; album?:string; releaseYear:number; isrc?:string};
  musicbrainz:Issue|{status:'found'|'not_found'|'no_work'|'multiple_works'; recordingIds:string[]; workIds:string[]};
  works:Work[];
};

const recordingSchema=z.object({recordings:z.array(z.object({id:z.string().optional(),relations:z.array(z.object({
  type:z.string(),work:z.object({id:z.uuid()}).optional()
})).default([])}))});
const workSchema=z.object({title:z.string().nullish(),type:z.string().nullish(),relations:z.array(z.object({
  type:z.string(),begin:z.string().nullish(),end:z.string().nullish(),artist:z.object({name:z.string().nullish()}).nullish()
})).default([])});
const field=z.object({value:z.string()});
const wikidataSchema=z.object({results:z.object({bindings:z.array(z.object({
  item:field,itemLabel:field.optional(),composerLabel:field.optional(),genreLabel:field.optional(),
  date:field.optional(),precision:field.optional(),start:field.optional(),end:field.optional()
}))})});

function wikidataUrl(id:string) {
  const query=`SELECT ?item ?itemLabel ?composerLabel ?genreLabel ?date ?precision ?start ?end WHERE {
    ?item wdt:P435 "${id}" .
    OPTIONAL { ?item wdt:P86 ?composer . }
    OPTIONAL { ?item wdt:P136 ?genre . }
    OPTIONAL {
      ?item p:P571 ?statement . ?statement a wikibase:BestRank ; psv:P571 ?time .
      ?time wikibase:timeValue ?date ; wikibase:timePrecision ?precision .
      OPTIONAL { ?statement pq:P580 ?start } OPTIONAL { ?statement pq:P582 ?end }
    }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "de,en". }
  }`;
  return 'https://query.wikidata.org/sparql?'+new URLSearchParams({query,format:'json'});
}

function message(error:unknown) {return error instanceof Error ? error.message : 'Unknown error'}
function unique(values:string[]) {return [...new Set(values)]}
function responseItems(value:unknown):Extract<Wikidata,{items:unknown}>['items'] {
  const items:Extract<Wikidata,{items:unknown}>['items']=[];
  for (const row of wikidataSchema.parse(value).results.bindings) {
    let item=items.find(entry=>entry.id===row.item.value);
    if (!item) {item={id:row.item.value,label:row.itemLabel?.value,composers:[],genres:[],dates:[]};items.push(item)}
    if (row.composerLabel && !item.composers.includes(row.composerLabel.value)) item.composers.push(row.composerLabel.value);
    if (row.genreLabel && !item.genres.includes(row.genreLabel.value)) item.genres.push(row.genreLabel.value);
    if (row.date) {
      const date={value:row.date.value,precision:row.precision?.value,start:row.start?.value,end:row.end?.value};
      if (!item.dates.some(existing=>JSON.stringify(existing)===JSON.stringify(date))) item.dates.push(date);
    }
  }
  return items;
}

export function createAnalyzer(get:Get) {
  const works=new Map<string,Work>();
  const pendingWorks=new Map<string,Promise<Work>>();
  const recordings=new Map<string,Analysis['musicbrainz']>();
  async function findWork(id:string):Promise<Work> {
    const cached=works.get(id);
    if (cached) return cached;
    let pending=pendingWorks.get(id);
    if (!pending) {pending=loadWork(id);pendingWorks.set(id,pending)}
    try {return await pending} finally {if (pendingWorks.get(id)===pending) pendingWorks.delete(id)}
  }
  async function loadWork(id:string):Promise<Work> {
    let musicbrainz:Work['musicbrainz'];
    try {
      const data=await get(`https://musicbrainz.org/ws/2/work/${id}?inc=artist-rels&fmt=json`);
      if (data===null) musicbrainz={status:'not_found',composers:[]};
      else {
        const work=workSchema.parse(data);
        musicbrainz={status:'found',title:work.title,type:work.type,composers:work.relations
          .filter(rel=>rel.type==='composer').map(rel=>({name:rel.artist?.name,begin:rel.begin,end:rel.end}))};
      }
    } catch (error) {musicbrainz={status:'error',message:message(error)}}
    let wikidata:Wikidata;
    try {
      const data=await get(wikidataUrl(id));
      if (data===null) wikidata={status:'not_found',items:[]};
      else {const items=responseItems(data);wikidata={status:items.length?'found':'not_found',items}}
    } catch (error) {wikidata={status:'error',message:message(error)}}
    const work={id,musicbrainz,wikidata};
    if (musicbrainz.status!=='error' && wikidata.status!=='error') works.set(id,work);
    return work;
  }
  return async (track:Track):Promise<Analysis> => {
    const spotify={id:track.id,url:track.spotifyUrl,title:track.title,artists:track.artists??[track.artist],
      album:track.album,releaseYear:track.year,isrc:track.isrc};
    if (!track.isrc) return {spotify,musicbrainz:{status:'not_requested',reason:'No ISRC supplied by Spotify'},works:[]};
    let musicbrainz=recordings.get(track.isrc);
    if (!musicbrainz) {
      try {
        const data=await get(`https://musicbrainz.org/ws/2/isrc/${encodeURIComponent(track.isrc)}?inc=work-rels&fmt=json`);
        if (data===null) musicbrainz={status:'not_found',recordingIds:[],workIds:[]};
        else {
          const parsed=recordingSchema.parse(data);
          const recordingIds=unique(parsed.recordings.map(r=>r.id).filter((id):id is string=>!!id));
          const workIds=unique(parsed.recordings.flatMap(r=>r.relations
            .filter(rel=>rel.type==='performance'&&rel.work).map(rel=>rel.work!.id)));
          musicbrainz={status:workIds.length===0?'no_work':workIds.length===1?'found':'multiple_works',recordingIds,workIds};
        }
        recordings.set(track.isrc,musicbrainz);
      } catch (error) {musicbrainz={status:'error',message:message(error)}}
    }
    const workIds='workIds' in musicbrainz ? musicbrainz.workIds : [];
    const found:Work[]=[];
    for (const id of workIds) found.push(await findWork(id));
    return {spotify,musicbrainz,works:found};
  };
}

export function hasErrors(result:Analysis) {
  return result.musicbrainz.status==='error' || result.works.some(w=>w.musicbrainz.status==='error'||w.wikidata.status==='error');
}
