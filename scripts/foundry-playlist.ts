import {z} from 'zod';
import type {Track} from '../src/game/engine.ts';
import type {PreparedYear} from '../src/data/prepared.ts';

const nullableText=z.string().trim().min(1).nullable();
export const foundryResultSchema=z.object({
  piece:nullableText,composer:nullableText,era:nullableText,subEra:nullableText,pieceType:nullableText,
  year:z.number().int().min(1000).max(new Date().getUTCFullYear()).nullable(),
  themes:z.array(z.string()),historicalFact:nullableText,funFact:nullableText
}).strict();
export type FoundryResult=z.infer<typeof foundryResultSchema>;

export function foundryInput(track:Track) {
  return {id:track.id,url:track.spotifyUrl,title:track.title,artists:track.artists??[track.artist],
    album:track.album,releaseYear:track.year,isrc:track.isrc};
}

// Only complete answers can be used as quiz questions. The full response is
// retained in the report even when one or more quiz fields are missing.
export function foundryPiece(value:FoundryResult):PreparedYear|undefined {
  const {piece,composer,era,pieceType,year}=value;
  if (!piece || !composer || !era || !pieceType || year===null) return;
  if (piece.length>500 || composer.length>300 || era.length>100 || pieceType.length>100) return;
  return {piece,composer,era,pieceType,year,source:'foundry',subEra:value.subEra,themes:value.themes,
    historicalFact:value.historicalFact,funFact:value.funFact};
}

export function retryableFoundryError(error:unknown) {
  if (error && typeof error==='object' && 'status' in error && typeof error.status==='number') {
    return error.status===408 || error.status===409 || error.status===429 || error.status>=500;
  }
  return error instanceof Error && (error.name==='AbortError'||error.name==='APIConnectionError'||error.name==='APIConnectionTimeoutError');
}

export function foundryRetryDelay(error:unknown,attempt:number) {
  if (error && typeof error==='object' && 'headers' in error && error.headers instanceof Headers) {
    const milliseconds=Number(error.headers.get('retry-after-ms'));
    if (Number.isFinite(milliseconds) && milliseconds>0) return milliseconds;
    const retryAfter=error.headers.get('retry-after');
    const seconds=Number(retryAfter);
    if (Number.isFinite(seconds) && seconds>0) return seconds*1000;
    if (retryAfter) {
      const deadline=Date.parse(retryAfter);
      if (Number.isFinite(deadline)) return Math.max(0,deadline-Date.now());
    }
  }
  return Math.min(60000,2000*2**attempt);
}
