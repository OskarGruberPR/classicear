import {mkdtemp, readFile, readdir, rmdir, unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {describe,expect,it} from 'vitest';
import {parsePreparedFile} from '../src/data/prepared.ts';
import {parsePlaylistId, playlistFiles, savePlaylist} from './playlist-files.ts';

describe('one file per playlist',()=>{
  const first='A'.repeat(22), second='B'.repeat(22);
  it('only accepts playlist links and safe IDs',()=>{
    expect(parsePlaylistId(first)).toBe(first);
    expect(parsePlaylistId(`https://open.spotify.com/playlist/${first}?si=share`)).toBe(first);
    expect(()=>parsePlaylistId(`https://open.spotify.com/track/${first}`)).toThrow();
    expect(()=>parsePlaylistId('../other')).toThrow();
    expect(()=>parsePreparedFile(first+'.json',{id:second,name:'Mix',tracks:{}})).toThrow('does not match');
  });

  it('discovers files and only replaces the selected playlist',async()=>{
    const dir=pathToFileURL(await mkdtemp(join(tmpdir(),'trackback-'))+sep);
    try {
      expect(await playlistFiles(dir,first)).toEqual([{id:first,previous:undefined}]);
      await savePlaylist(dir,{id:first,name:'One',tracks:{}});
      await savePlaylist(dir,{id:second,name:'Two',tracks:{'spotify:abc':{year:1914,source:'reviewed'}}});
      const original=await readFile(new URL(second+'.json',dir),'utf8');
      expect((await playlistFiles(dir)).map(p=>p.id)).toEqual([first,second]);
      await savePlaylist(dir,{id:first,name:'Updated',tracks:{}});
      const selected=await playlistFiles(dir,first);
      expect(selected).toHaveLength(1);
      expect(selected[0].previous?.name).toBe('Updated');
      expect(await readFile(new URL(second+'.json',dir),'utf8')).toBe(original);
      await expect(savePlaylist(dir,{id:second,name:'',tracks:{}})).rejects.toThrow();
      expect(await readFile(new URL(second+'.json',dir),'utf8')).toBe(original);
    } finally {
      for (const file of await readdir(dir)) await unlink(new URL(file,dir));
      await rmdir(dir);
    }
  });
});
