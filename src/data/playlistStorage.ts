import {preparedSchema,type Prepared} from './prepared';

const prefix='trackback.playlist.v1.';
const keyFor=(account:string)=>prefix+encodeURIComponent(account)+':';

export function savedPlaylists(account:string):Prepared[] {
  const playlists:Prepared[]=[];
  const scope=keyFor(account);
  try {
    for (let i=0;i<localStorage.length;i++) {
      const key=localStorage.key(i);
      if (!key?.startsWith(scope)) continue;
      try {
        const data=preparedSchema.parse(JSON.parse(localStorage.getItem(key)??'null'));
        if (key===scope+data.id) playlists.push(data);
      } catch { /* Skip a damaged entry without hiding the other playlists. */ }
    }
  } catch { /* The public presets still work if storage is blocked. */ }
  return playlists;
}

export function saveImportedPlaylist(account:string,playlist:Prepared) {
  const data=preparedSchema.parse(playlist);
  localStorage.setItem(keyFor(account)+data.id,JSON.stringify(data));
}

export function clearImportedPlaylists() {
  for (let i=localStorage.length-1;i>=0;i--) {
    const key=localStorage.key(i);
    if (key?.startsWith(prefix)) localStorage.removeItem(key);
  }
}
