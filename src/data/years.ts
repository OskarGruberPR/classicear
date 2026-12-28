import type {Track} from '../game/engine';

export type YearMode = 'release' | 'composition';
// Existing playlists store the release year in "year". Only a game needs a single scoring year.
export type PlaylistTrack = Omit<Track, 'year' | 'releaseYear'> & {
  year?: number;
  compositionYear?: number;
};

export function tracksForGame(tracks: PlaylistTrack[], mode: YearMode): Track[] {
  const result: Track[] = [];
  for (const {year: releaseYear, compositionYear, ...track} of tracks) {
    const year = mode === 'composition' ? compositionYear : releaseYear;
    if (year === undefined || !Number.isInteger(year) || year < 1000 || year > 2100) continue;
    result.push(mode === 'composition'
      ? {...track, year, releaseYear, yearSource: 'composition'}
      : {...track, year});
  }
  return result;
}
