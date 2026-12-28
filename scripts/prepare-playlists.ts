import {readFile} from 'node:fs/promises';
import {prepareTracks} from './prepare.ts';
import {parseArgs} from 'node:util';
import {readCompositions} from '../src/data/storage.ts';
import {workFields} from '../src/data/works.ts';
import type {Prepared} from '../src/data/prepared.ts';
import {spotify} from './spotify-client.ts';
import {playlistFiles, savePlaylist} from './playlist-files.ts';

const directory = new URL('../assets/playlists/public/', import.meta.url);
const {values} = parseArgs({options:{
  playlist:{type:'string'}, review:{type:'string'}, refresh:{type:'boolean'}
}});

async function prepare() {
  const market = process.env.SPOTIFY_MARKET || 'DE';
  if (!/^[A-Z]{2}$/.test(market)) throw Error('Invalid SPOTIFY_MARKET');
  const selected = await playlistFiles(directory,values.playlist);
  if (!selected.length || (values.review && selected.length!==1)) throw Error('Select one playlist with --playlist URL or ID.');
  const review = values.review ? await readFile(values.review,'utf8') : null;
  for (const {id,previous} of selected) {
    const api = await spotify();
    const name = previous?.name ?? await api.playlistName(id);
    const {tracks,total} = await api.tracks(id,market);
    if (!tracks.length) throw Error(`No usable tracks in ${name}. Check market and permissions.`);
    const reviewed = review===null ? null : readCompositions(review,values.review!,tracks);
    if (reviewed && !reviewed.size) throw Error('No matching titles in the review file.');
    const saved: Prepared['tracks'] = {...previous?.tracks};
    for (const [key,manual] of reviewed ?? []) {
      saved[key]={...workFields.parse(saved[key] ?? {}), ...workFields.parse(manual), year:manual.compositionYear,source:'reviewed'};
    }
    const prepared=await prepareTracks(tracks,saved,values.refresh,(_,done,reason)=>{
      if (reason) console.log('Review '+tracks[done-1].spotifyUrl+' — '+reason);
    });
    await savePlaylist(directory,{id,name,tracks:prepared});
    const count = Object.keys(prepared).length;
    console.log(`${name} (${market}): ${total} items, ${tracks.length} eligible, ${count} dated, ${tracks.length-count} to review.`);
  }
}

prepare().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Playlist preparation failed');
  process.exitCode = 1;
});
