import {afterEach,expect,it,vi} from 'vitest';
import type {PlaylistTrack} from '../../data/years';
import {prepareForReview} from './lookup';

const first='DEA550105306',second='USABC1234567';
function track(id:string,isrc?:string):PlaylistTrack {
  return {id:'spotify:'+id,title:id,artist:'Orchestra',source:'spotify',year:2018,isrc};
}
const match={piece:'Mars',composer:'Gustav Holst',era:'≈ Moderne',pieceType:'Suite',
  year:1914,source:'musicbrainz'};
afterEach(()=>vi.unstubAllGlobals());

it('keeps later matches and avoids duplicate requests when a recording fails',async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(new Response(null,{status:503}))
    .mockResolvedValueOnce(Response.json(match));
  vi.stubGlobal('fetch',fetch);
  const tracks=[track('unknown',first),track('missing'),track('one',second),track('two',second)];
  const result=await prepareForReview(tracks,undefined,'/lookup',new AbortController().signal,vi.fn());
  expect(result.unavailable).toBe(true);
  expect(result.review.map(t=>t.compositionYear)).toEqual([undefined,undefined,1914,1914]);
  expect(result.entries).toEqual({'spotify:one':match,'spotify:two':match});
  expect(fetch.mock.calls.map(([,init])=>init.body)).toEqual([first,second]);
});

it('stops during a rate limit delay without discarding earlier matches',async()=>{
  const controller=new AbortController();
  const fetch=vi.fn().mockResolvedValueOnce(Response.json(match)).mockImplementationOnce(()=>{
    setTimeout(()=>controller.abort(),0);
    return Response.json({},{status:429,headers:{'Retry-After':'60'}});
  });
  vi.stubGlobal('fetch',fetch);
  const result=await prepareForReview([track('one',first),track('two',second),track('three','GBABC1234567')],
    undefined,'/lookup',controller.signal,vi.fn());
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(result.review.map(t=>t.compositionYear)).toEqual([1914,undefined,undefined]);
  expect(result.unavailable).toBe(false);
});
