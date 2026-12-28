import {mkdir, readFile, readdir, rename, writeFile} from 'node:fs/promises';
import {parsePreparedFile, parsePlaylistId, playlistId, preparedSchema, type Prepared} from '../src/data/prepared.ts';

export {parsePlaylistId};

export async function playlistFiles(directory:URL, selection?:string) {
  await mkdir(directory,{recursive:true});
  const files=(await readdir(directory)).filter(name=>name.endsWith('.json')).sort();
  const ids=selection===undefined ? files.map(name=>playlistId.parse(name.slice(0,-5))) : [parsePlaylistId(selection)];
  return Promise.all(ids.map(async id=>{
    const filename=id+'.json';
    const previous=files.includes(filename)
      ? parsePreparedFile(filename,JSON.parse(await readFile(new URL(filename,directory),'utf8')))
      : undefined;
    return {id,previous};
  }));
}

export async function savePlaylist(directory:URL, playlist:Prepared) {
  const data=preparedSchema.parse(playlist);
  const temp=new URL(`.${data.id}.${process.pid}.tmp`,directory);
  await writeFile(temp,JSON.stringify(data,null,2)+'\n','utf8');
  await rename(temp,new URL(data.id+'.json',directory));
}
