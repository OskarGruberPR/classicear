import {resolveComposition} from '../scripts/composition.ts';
import {metadataClient} from '../scripts/metadata.ts';
import {lookupResult} from '../src/data/prepared.ts';

type Settings = {SITE_URL:string; METADATA_USER_AGENT?:string};
type Env = Settings & {
  IMPORT_LIMIT:{limit(input:{key:string}):Promise<{success:boolean}>};
  LOOKUPS:{getByName(name:string):{fetch(request:Request):Promise<Response>}};
};

// All locations use one named Durable Object to pace requests to MusicBrainz.
// Only the bounded lookup cache and timers live here, all in memory.
export class MusicLookup {
  private readonly get;
  private active=0;

  constructor(_state:unknown, env:Settings) {
    this.get=metadataClient(env.METADATA_USER_AGENT || `ClassicEar/0.1 (${env.SITE_URL})`);
  }

  async fetch(request:Request):Promise<Response> {
    if (this.active>=6) return new Response(null,{status:429,headers:{'Retry-After':'5'}});
    this.active++;
    try {
      const result=await resolveComposition(await request.text(),this.get);
      return Response.json(lookupResult.parse(result));
    } catch {
      return new Response(null,{status:503});
    } finally {
      this.active--;
    }
  }
}

export default {
  async fetch(request:Request,env:Env):Promise<Response> {
    const url=new URL(request.url);
    if (url.pathname!=='/lookup' || url.search) return new Response(null,{status:404});
    const origin=new URL(env.SITE_URL).origin;
    if (request.headers.get('Origin')!==origin) return new Response(null,{status:403});
    const headers=new Headers({
      'Access-Control-Allow-Origin':origin, 'Access-Control-Allow-Methods':'POST',
      'Access-Control-Allow-Headers':'Content-Type', 'Access-Control-Expose-Headers':'Retry-After',
      'Cache-Control':'no-store', 'Vary':'Origin'
    });
    if (request.method==='OPTIONS') return new Response(null,{status:204,headers});
    if (request.method!=='POST') return new Response(null,{status:405,headers});
    // A single ISRC in a plain text body keeps recording IDs out of URLs and access logs.
    if (!request.headers.get('Content-Type')?.startsWith('text/plain') ||
        request.headers.get('Content-Length')!=='12') return new Response(null,{status:400,headers});
    const code=await request.text();
    if (!/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(code)) return new Response(null,{status:400,headers});
    const key=request.headers.get('CF-Connecting-IP') || 'local';
    try {
      if (!(await env.IMPORT_LIMIT.limit({key})).success) {
        headers.set('Retry-After','60');
        return new Response(null,{status:429,headers});
      }
      const internal=new Request('https://lookup.internal/',{method:'POST',body:code});
      const response=await env.LOOKUPS.getByName('musicbrainz').fetch(internal);
      const retry=response.headers.get('Retry-After');
      if (retry) headers.set('Retry-After',retry);
      headers.set('Content-Type','application/json');
      return new Response(response.body,{status:response.status,headers});
    } catch {
      return new Response(null,{status:503,headers});
    }
  }
};
