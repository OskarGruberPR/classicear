import {afterEach,expect,it,vi} from 'vitest';
import worker,{MusicLookup} from './index';

const origin='https://music.example';
const code='DEA550105306';
const work='9e00ce98-e460-4101-b2e3-8096a5c60c59';
function request(body=code,site=origin) {
  return new Request('https://worker.example/lookup',{
    method:'POST',body,
    headers:{Origin:site,'Content-Length':String(body.length),Authorization:'Bearer never-forward'}
  });
}
function environment() {
  const settings={SITE_URL:origin+'/trackback/'};
  const lookup=new MusicLookup(null,settings);
  return {...settings,LOOKUPS:{getByName:vi.fn(()=>lookup)},
    IMPORT_LIMIT:{limit:vi.fn(async()=>({success:true}))}};
}
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers()});

it('rejects unauthorized origins, malformed recording codes and excess requests before lookup',async()=>{
  const env=environment();
  const blocked=await worker.fetch(request(code,'https://other.example'),env);
  expect(blocked.status).toBe(403);
  expect(blocked.headers.has('access-control-allow-origin')).toBe(false);
  expect((await worker.fetch(request('invalid-code'),env)).status).toBe(400);
  env.IMPORT_LIMIT.limit.mockResolvedValue({success:false});
  const busy=await worker.fetch(request(),env);
  expect(busy.status).toBe(429);
  expect(busy.headers.get('retry-after')).toBe('60');
  expect(env.LOOKUPS.getByName).not.toHaveBeenCalled();
});

it('paces overlapping imports, identifies the app and returns only work data',async()=>{
  vi.useFakeTimers();
  const env=environment();
  const calls:{time:number;url:string;headers:Headers}[]=[];
  vi.stubGlobal('fetch',async(url:string,init:RequestInit)=>{
    calls.push({url,headers:new Headers(init.headers),time:Date.now()});
    if(url.includes('USABC1234567'))return new Response(null,{status:404});
    if(url.includes('/isrc/'))return Response.json({recordings:[{relations:[{type:'performance',work:{id:work}}]}]});
    return Response.json({title:'Mars',type:'Suite',relations:[
      {type:'composer',begin:'1914',artist:{name:'Gustav Holst'}}
    ]});
  });
  const results=Promise.all([worker.fetch(request(),env),worker.fetch(request('USABC1234567'),env)]);
  await vi.advanceTimersByTimeAsync(5000);
  const [found,missing]=await results;
  expect(found.headers.get('access-control-allow-origin')).toBe(origin);
  expect(await found.json()).toEqual({piece:'Mars',composer:'Gustav Holst',year:1914,
    era:'≈ Moderne',pieceType:'Suite',work,source:'musicbrainz'});
  expect(await missing.json()).toEqual({reason:'Unknown recording'});
  expect(calls).toHaveLength(3);
  for (const [i,call] of calls.entries()) {
    if (i) expect(call.time-calls[i-1].time).toBeGreaterThanOrEqual(1000);
    expect(new URL(call.url).origin).toBe('https://musicbrainz.org');
    expect(call.headers.get('user-agent')).toContain(env.SITE_URL);
    expect(call.headers.has('authorization')).toBe(false);
  }
});
