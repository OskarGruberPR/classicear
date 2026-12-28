import {expect,it,vi} from 'vitest';
import {prepareTracks} from './prepare.ts';

it('merges a reviewed entry, an automatic match and an undated recording without using release years',async()=>{
  const work='9e00ce98-e460-4101-b2e3-8096a5c60c59';
  const reviewed={year:1899,piece:'Finlandia',source:'reviewed' as const};
  const get=vi.fn().mockResolvedValueOnce({recordings:[{relations:[{type:'performance',work:{id:work}}]}]})
    .mockResolvedValueOnce({title:'Mars',type:'Suite',relations:[
      {type:'composer',artist:{name:'Gustav Holst'},begin:'1914'}
    ]});
  const progress=vi.fn();
  const result=await prepareTracks([
    {id:'spotify:a',isrc:'ABC'}, {id:'spotify:b',isrc:'DEA550105306'}, {id:'spotify:c'}
  ],{'spotify:a':reviewed},true,progress,get);
  expect(result).toEqual({'spotify:a':reviewed,'spotify:b':{
    year:1914,piece:'Mars',composer:'Gustav Holst',era:'≈ Moderne',pieceType:'Suite',work,source:'musicbrainz'
  }});
  expect(progress.mock.calls.map(call=>call[1])).toEqual([1,2,3]);
  expect(get).toHaveBeenCalledTimes(2);
});
