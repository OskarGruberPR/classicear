import {describe,expect,it,vi} from 'vitest';
import {resolveComposition} from './composition.ts';

const id = '9e00ce98-e460-4101-b2e3-8096a5c60c59';
const recording = {relations:[{type:'performance',work:{id}}], 'first-release-date':'2002'};
const lookup = () => vi.fn().mockResolvedValueOnce({recordings:[recording,recording]});
const row = {item:{value:'Q1'},date:{value:'1914-01-01T00:00:00Z'},precision:{value:'9'}};

describe('backend composition lookup',()=>{
  it('uses the work and composer relationship instead of the release or performance date',async()=>{
    const get=lookup().mockResolvedValueOnce({title:'The Planets · Mars',type:'Suite',relations:[
      {type:'conductor',begin:'2001',artist:{name:'Director'}},
      {type:'composer',begin:'1914-03',end:'1914-08',artist:{name:'Gustav Holst'}}
    ]});
    expect(await resolveComposition('DEA550105306',get)).toEqual({
      piece:'The Planets · Mars',composer:'Gustav Holst',year:1914,era:'≈ Moderne',pieceType:'Suite',
      work:id,source:'musicbrainz'
    });
    expect(get).toHaveBeenNthCalledWith(1,'https://musicbrainz.org/ws/2/isrc/DEA550105306?inc=work-rels&fmt=json');
    expect(get).toHaveBeenNthCalledWith(2,`https://musicbrainz.org/ws/2/work/${id}?inc=artist-rels&fmt=json`);
  });
  it('requires review for Mars when MusicBrainz only gives the whole suite period',async()=>{
    const get=lookup().mockResolvedValueOnce({relations:[{type:'composer',begin:'1914',end:'1916'}]});
    expect(await resolveComposition('test',get)).toHaveProperty('reason');
    expect(get).toHaveBeenCalledTimes(2);
  });
  it('rejects unknown and ambiguous recordings',async()=>{
    expect(await resolveComposition('test',async()=>null)).toHaveProperty('reason');
    const second={relations:[{type:'performance',work:{id:'809aadce-6229-3164-96ed-478ca72a06c6'}}]};
    expect(await resolveComposition('test',async()=>({recordings:[recording,second]}))).toHaveProperty('reason');
  });
  it('uses an exact dated Wikidata item if the work has no composer dates',async()=>{
    const get=lookup().mockResolvedValueOnce({relations:[]}).mockResolvedValueOnce({results:{bindings:[row]}});
    expect(await resolveComposition('test',get)).toMatchObject({year:1914,work:id,source:'wikidata',era:'≈ Moderne'});
    expect(new URL(get.mock.calls[2][0]).searchParams.get('query')).toContain(`wdt:P435 "${id}"`);
  });
  it('skips missing, coarse, conflicting and qualified date ranges',async()=>{
    for (const bindings of [[],[{item:row.item}],[{...row,precision:{value:'8'}}],
      [row,{...row,item:{value:'Q2'}}],[{...row,end:{value:'1916-01-01'}}]]) {
      const get=lookup().mockResolvedValueOnce({relations:[]}).mockResolvedValueOnce({results:{bindings}});
      expect(await resolveComposition('test',get)).toHaveProperty('reason');
    }
  });
});
