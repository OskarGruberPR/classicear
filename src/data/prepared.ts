import {z} from 'zod';
import {workFields} from './works.ts';
import type {PlaylistTrack} from './years';

const entry = workFields.extend({
  year: z.number().int().min(1000).max(2100),
  source: z.enum(['reviewed', 'musicbrainz', 'wikidata', 'foundry']),
  work: z.uuid().optional(),
  subEra: z.string().trim().max(100).nullable().optional(),
  themes: z.array(z.string().trim().max(200)).max(5).optional(),
  historicalFact: z.string().trim().max(1000).nullable().optional(),
  funFact: z.string().trim().max(1000).nullable().optional()
});
export const lookupResult = z.union([
  entry.extend({source:z.enum(['musicbrainz','wikidata'])}),
  z.object({reason:z.string(), details:workFields.optional()})
]);
export type LookupResult = z.infer<typeof lookupResult>;
export const playlistId = z.string().regex(/^[A-Za-z0-9]{22}$/);
const trackId=z.string().regex(/^spotify:[A-Za-z0-9]+$/);
export const preparedSchema = z.object({
  id:playlistId,
  name:z.string().trim().min(1),
  tracks:z.record(trackId,entry),
  excluded:z.array(trackId).optional()
});
export type Prepared = z.infer<typeof preparedSchema>;
export type PreparedYear = z.infer<typeof entry>;

export function parsePreparedFile(path:string, data:unknown):Prepared {
  const playlist=preparedSchema.parse(data);
  if(path.split('/').at(-1)!==playlist.id+'.json') throw Error(`Playlist ID does not match ${path}`);
  return playlist;
}

export function parsePlaylistId(input:string) {
  const value=input.trim();
  const link=value.match(/^https:\/\/open\.spotify\.com\/(?:intl-[a-z]+\/)?playlist\/([A-Za-z0-9]+)\/?(?:[?#].*)?$/);
  const id=playlistId.safeParse(link?.[1] ?? value);
  if (!id.success) throw Error('Expected a Spotify playlist link or a 22-character playlist ID.');
  return id.data;
}

export function applyYears(playlist: Prepared | undefined, tracks: PlaylistTrack[]): PlaylistTrack[] {
  return tracks.map(track => {
    const match = playlist?.tracks[track.id];
    return match ? {...track, ...workFields.parse(match), compositionYear: match.year} : track;
  });
}
