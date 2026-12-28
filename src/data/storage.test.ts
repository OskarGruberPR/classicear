import {describe,it,expect} from 'vitest';
import {parsePlaylist} from './storage';
describe('local playlist validation',()=>{
 it('parses quoted CSV and normalizes records',()=>{const tracks=parsePlaylist('title,artist,release_year,filename\n"A, B",Artist,1995,song.mp3','x.csv');expect(tracks[0]).toMatchObject({title:'A, B',year:1995,filename:'song.mp3',source:'local'})});
 it('rejects missing years and malformed JSON',()=>{expect(()=>parsePlaylist('title,artist,release_year,filename\nA,B,,song.mp3','x.csv')).toThrow();expect(()=>parsePlaylist('no','x.json')).toThrow()});
});
