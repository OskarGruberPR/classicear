import {z} from 'zod';
import type {LookupResult} from '../src/data/prepared.ts';

const recording = z.object({
  recordings:z.array(z.object({
    relations:z.array(z.object({
      type:z.string(), work:z.object({id:z.uuid()}).optional()
    }))
  }))
});
const workData = z.object({
  title:z.string().nullish(),type:z.string().nullish(),
  relations:z.array(z.object({
    type:z.string(), begin:z.string().nullish(), end:z.string().nullish(),
    artist:z.object({name:z.string()}).nullish()
  }))
});
const field = z.object({value:z.string()});
const statements = z.object({
  results:z.object({bindings:z.array(z.object({
    item:field, date:field.optional(), precision:field.optional(),
    start:field.optional(), end:field.optional()
  }))})
});

type Get = (url: string) => Promise<unknown>;

function classify(type?:string|null,title?:string|null) {
  const kinds:Record<string,string> = {
    symphony:'Sinfonie',sinfonie:'Sinfonie',symphonie:'Sinfonie',opera:'Oper',song:'Lied',lied:'Lied',
    concerto:'Konzert',concert:'Konzert',konzert:'Konzert',sonata:'Sonate',sonate:'Sonate',
    overture:'Ouvertüre',ouvertüre:'Ouvertüre',suite:'Suite',ballet:'Ballett',motet:'Motette',
    'string quartet':'Streichquartett','symphonic poem':'Sinfonische Dichtung','tone poem':'Sinfonische Dichtung'
  };
  for (const text of [type,title]) {
    if (!text) continue;
    const name=text.trim().toLowerCase();
    const match=Object.keys(kinds).find(key=>name===key||name.startsWith(key+' '));
    if(match) return kinds[match];
  }
}

// Broad chronological suggestion only. Reviewed entries can use a more specific style.
function approximateEra(year:number) {
  if(year<1400) return 'Mittelalter';
  if(year<1600) return 'Renaissance';
  if(year<1750) return 'Barock';
  if(year<1820) return 'Klassik';
  if(year<1900) return 'Romantik';
  return year<2000 ? 'Moderne' : 'Gegenwart';
}

function year(date: string) {
  const y = Number(date.match(/^(\d{4})(?:-|$)/)?.[1]);
  return y >= 1000 && y <= new Date().getUTCFullYear() ? y : null;
}

// Work dates belong to the composer relationship. Recording dates and release
// dates must never supply a missing composition year.
export async function resolveComposition(isrc: string, get: Get): Promise<LookupResult> {
  const mb = 'https://musicbrainz.org/ws/2';
  const recordings = await get(`${mb}/isrc/${encodeURIComponent(isrc)}?inc=work-rels&fmt=json`);
  if (!recordings) return {reason:'Unknown recording'};
  const works = new Set(recording.parse(recordings).recordings.flatMap(r =>
    r.relations.flatMap(rel => rel.type === 'performance' && rel.work ? [rel.work.id] : [])));
  if (works.size !== 1) return {reason:'No unique work'};
  const [work] = works;
  const details = await get(`${mb}/work/${work}?inc=artist-rels&fmt=json`);
  if (!details) return {reason:'Missing work'};
  const info=workData.parse(details);
  const composers=info.relations.filter(r=>r.type==='composer');
  const dates = composers.flatMap(r => [r.begin, r.end]).filter((s): s is string => !!s);
  const composer=[...new Set(composers.map(r=>r.artist?.name).filter(Boolean))].join(', ');
  const detailsForReview={
    piece:info.title || undefined,composer:composer || undefined,
    pieceType:classify(info.type,info.title)
  };
  function resolved(year:number,source:'musicbrainz'|'wikidata') {
    return {year,source,work,...detailsForReview,era:'≈ '+approximateEra(year)};
  }
  const years = new Set(dates.map(year));
  if (years.has(null) || years.size > 1) return {details:detailsForReview,reason:`Check composition period ${dates.join(' – ')}`};
  if (years.size === 1) return resolved([...years][0]!,'musicbrainz');

  // Match by the exact MusicBrainz work ID. Keep precision and date qualifiers
  // so a decade, an approximate time span or an ambiguous item can't silently win.
  const query = `SELECT ?item ?date ?precision ?start ?end WHERE {
    ?item wdt:P435 "${work}" .
    OPTIONAL {
      ?item p:P571 ?statement .
      ?statement a wikibase:BestRank ; psv:P571 ?time .
      ?time wikibase:timeValue ?date ; wikibase:timePrecision ?precision .
      OPTIONAL { ?statement pq:P580 ?start }
      OPTIONAL { ?statement pq:P582 ?end }
    }
  }`;
  const result = await get('https://query.wikidata.org/sparql?' + new URLSearchParams({query,format:'json'}));
  const rows = statements.parse(result).results.bindings;
  if (new Set(rows.map(r => r.item.value)).size !== 1) return {details:detailsForReview,reason:'No unique Wikidata item'};
  for (const row of rows) {
    if (!row.date || !row.precision || !(Number(row.precision.value) >= 9)) return {details:detailsForReview,reason:'Missing or imprecise date'};
    for (const value of [row.date, row.start, row.end]) if (value) years.add(year(value.value));
  }
  if (years.has(null) || years.size !== 1) return {details:detailsForReview,reason:'Conflicting Wikidata dates'};
  return resolved([...years][0]!,'wikidata');
}
