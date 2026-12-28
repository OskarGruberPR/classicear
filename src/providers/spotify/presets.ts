import {spotifyUrl, type SpotifyPlaylist} from './api.ts';
import {parsePreparedFile} from '../../data/prepared';
import {savedPlaylists} from '../../data/playlistStorage';

const files = import.meta.glob('../../../assets/playlists/public/*.json', {eager:true, import:'default'});
export const defaultPlaylistId = '5Qzl6GyEPtMWOky2XPmYty';
export const preparedPlaylists = new Map(Object.entries(files)
  .map(([path,data]) => parsePreparedFile(path,data))
  .sort((a,b) => a.name.localeCompare(b.name,'de'))
  .map(playlist => [playlist.id,playlist]));

export function catalogFor(account?:string) {
  const catalog=new Map(preparedPlaylists);
  if (account) {
    for (const item of savedPlaylists(account)) catalog.set(item.id,item);
  }
  return catalog;
}

export function groupPlaylists(playlists: SpotifyPlaylist[], search: string, catalog=preparedPlaylists) {
  const query = search.trim().toLowerCase();
  const matches = (name: string) => name.toLowerCase().includes(query);
  const library = new Map(playlists.map(p => [p.id, p]));
  const presets: SpotifyPlaylist[] = [];

  for (const {id, name} of catalog.values()) {
    const saved = library.get(id);
    library.delete(id);
    if (matches(name) || (saved && matches(saved.name))) {
      presets.push(saved ?? {id, name, url: spotifyUrl('playlist', id), owner: null, total: null});
    }
  }
  return {presets, library: [...library.values()].filter(p => matches(p.name))};
}
