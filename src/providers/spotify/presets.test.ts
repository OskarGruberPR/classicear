import {describe, expect, it} from 'vitest';
import {defaultPlaylistId, groupPlaylists, preparedPlaylists} from './presets';
import {spotifyUrl} from './api';

describe('Spotify game playlists', () => {
  it('discovers the playlist JSON files without a Spotify library', () => {
    const ids = [...preparedPlaylists.keys()];
    expect(ids).toContain(defaultPlaylistId);
    expect(ids).not.toContain('3tb2u1zmjKfB7DzZvuQ2dy');
    expect(Object.keys(preparedPlaylists.get(defaultPlaylistId)!.tracks).length).toBeGreaterThan(2);
    expect(preparedPlaylists.get(defaultPlaylistId)!.tracks['spotify:0f8CP1qp31CMruelob5bEM']).toMatchObject({
      source:'foundry',year:1835,historicalFact:expect.any(String),funFact:expect.any(String)
    });
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-zA-Z0-9]{22}$/);
    const {presets, library} = groupPlaylists([], '');
    expect(presets.map(p => p.id)).toEqual(ids);
    expect(library).toEqual([]);
  });

  it('uses the live name and count once, and can find a renamed playlist under either name', () => {
    const [{id, name}] = preparedPlaylists.values();
    const saved = {id, name: 'New name', owner: 'host', total: 34, url: spotifyUrl('playlist', id)};
    const other = {...saved, id: 'other', name: 'Rock', url: spotifyUrl('playlist', 'other')};
    const list = [other, saved];
    expect(groupPlaylists(list, '').library).toEqual([other]);
    for (const term of [name, '  NEW NAME ']) {
      expect(groupPlaylists(list, term)).toEqual({presets: [saved], library: []});
    }
    expect(groupPlaylists(list, 'rock')).toEqual({presets: [], library: [other]});
  });
});
