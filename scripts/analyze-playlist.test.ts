import {describe,expect,it,vi} from 'vitest';
import {createAnalyzer,hasErrors} from './analyze-playlist.ts';
import type {Track} from '../src/game/engine.ts';

const id='9e00ce98-e460-4101-b2e3-8096a5c60c59';
const track:Track={id:'spotify:one',title:'Mars',artist:'Orchestra',artists:['Orchestra'],
  year:2001,source:'spotify',isrc:'DEA550105306'};

describe('playlist source analysis',()=>{
  it('records both sources independently, including imprecise dates',async()=>{
    const get=vi.fn().mockResolvedValueOnce({recordings:[{id:'recording',relations:[{type:'performance',work:{id}}]}]})
      .mockResolvedValueOnce({title:'Mars',type:'Suite',relations:[{type:'composer',artist:{name:'Gustav Holst'},begin:'1914',end:'1916'}]})
      .mockResolvedValueOnce({results:{bindings:[{item:{value:'https://www.wikidata.org/entity/Q1'},itemLabel:{value:'Mars'},
        composerLabel:{value:'Gustav Holst'},date:{value:'1914-01-01T00:00:00Z'},precision:{value:'8'}}]}});
    const result=await createAnalyzer(get)(track);
    expect(result.musicbrainz).toEqual({status:'found',recordingIds:['recording'],workIds:[id]});
    expect(result.works[0].musicbrainz).toMatchObject({title:'Mars',composers:[{name:'Gustav Holst',begin:'1914',end:'1916'}]});
    expect(result.works[0].wikidata).toMatchObject({status:'found',items:[{label:'Mars',dates:[{precision:'8'}]}]});
    expect(new URL(get.mock.calls[2][0]).searchParams.get('query')).toContain(`wdt:P435 "${id}"`);
    expect(hasErrors(result)).toBe(false);
  });
  it('distinguishes missing recordings, missing ISRCs and service errors',async()=>{
    const missing=await createAnalyzer(async()=>null)(track);
    expect(missing.musicbrainz.status).toBe('not_found');
    expect(hasErrors(missing)).toBe(false);
    expect((await createAnalyzer(async()=>null)({...track,isrc:undefined})).musicbrainz.status).toBe('not_requested');
    const error=await createAnalyzer(async()=>{throw Error('offline')})(track);
    expect(error.musicbrainz).toEqual({status:'error',message:'offline'});
    expect(hasErrors(error)).toBe(true);
  });
  it('checks every work when the recording is ambiguous',async()=>{
    const other='809aadce-6229-3164-96ed-478ca72a06c6';
    const get=vi.fn().mockResolvedValueOnce({recordings:[{relations:[
      {type:'performance',work:{id}},{type:'performance',work:{id:other}}
    ]}]}).mockResolvedValueOnce({title:'A'}).mockResolvedValueOnce({results:{bindings:[]}})
      .mockResolvedValueOnce({title:'B'}).mockResolvedValueOnce({results:{bindings:[]}});
    const result=await createAnalyzer(get)(track);
    expect(result.musicbrainz.status).toBe('multiple_works');
    expect(result.works.map(work=>work.id)).toEqual([id,other]);
    expect(get).toHaveBeenCalledTimes(5);
  });
});
