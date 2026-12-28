import {challenge,randomString} from './pkce';
export type Config={clientId:string;redirectUri:string;enabled:boolean;approved:boolean};
type Transaction={verifier:string;state:string;redirectUri:string;created:number;route:string};
export type Tokens={accessToken:string;refreshToken?:string;expiresAt:number;scope:string};
export class SpotifyAuthError extends Error {
  constructor(public readonly code:'reauthorize'|'configuration'|'temporary',message:string){super(message);this.name='SpotifyAuthError'}
}
const KEY='trackback.oauth.transaction';
export function clearPendingAuthorization(){sessionStorage.removeItem(KEY)}

export function validateConfig(c:Config){
  if(!c.approved)throw Error('Spotify use requires written approval.');
  if(!c.enabled)throw Error('Spotify is disabled.');
  if(!c.clientId.trim())throw Error('Spotify client ID is missing.');
  const u=new URL(c.redirectUri);
  if(u.username||u.password||u.hash||u.search||!(u.protocol==='https:'||(u.protocol==='http:'&&['127.0.0.1','[::1]'].includes(u.hostname))))throw Error('Invalid redirect URI.');
}
export async function authorizeUrl(c:Config,route='#/',scopes:string[]=[]):Promise<string>{
  validateConfig(c);
  const t:Transaction={verifier:randomString(64),state:randomString(48),redirectUri:c.redirectUri,created:Date.now(),route:route.startsWith('#/')?route:'#/'};
  sessionStorage.setItem(KEY,JSON.stringify(t));
  const u=new URL('https://accounts.spotify.com/authorize');
  const params=new URLSearchParams({response_type:'code',client_id:c.clientId,redirect_uri:c.redirectUri,state:t.state,code_challenge_method:'S256',code_challenge:await challenge(t.verifier)});if(scopes.length)params.set('scope',scopes.join(' '));u.search=params.toString();
  return u.toString();
}
export async function consumeCallback(c:Config,url:URL,transport:typeof fetch=fetch,signal?:AbortSignal):Promise<{tokens:Tokens;route:string}>{
  validateConfig(c);const raw=sessionStorage.getItem(KEY);clearPendingAuthorization();if(!raw)throw Error('Authorization session missing.');
  let t:Transaction;try{t=JSON.parse(raw) as Transaction}catch{throw Error('Invalid authorization session.')}
  if(typeof t.state!=='string'||!/^[A-Za-z0-9_-]{48}$/.test(t.state)||typeof t.verifier!=='string'||!/^[A-Za-z0-9._~-]{43,128}$/.test(t.verifier)||typeof t.created!=='number'||!Number.isFinite(t.created)||typeof t.route!=='string'||!t.route.startsWith('#/')||Date.now()-t.created>600000||Date.now()<t.created||url.searchParams.get('state')!==t.state||t.redirectUri!==c.redirectUri)throw Error('Authorization state mismatch or expired.');
  if(url.searchParams.get('error'))throw Error('Authorization was denied.');const code=url.searchParams.get('code');if(!code)throw Error('Authorization code missing.');
  const response=await transport('https://accounts.spotify.com/api/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',code,redirect_uri:c.redirectUri,client_id:c.clientId,code_verifier:t.verifier}),signal});
  if(!response.ok)throw Error('Token exchange failed.');const data=await response.json();
  if(typeof data.access_token!=='string'||!data.access_token||typeof data.expires_in!=='number'||!Number.isFinite(data.expires_in)||data.expires_in<=0)throw Error('Invalid token response.');
  return {tokens:{accessToken:data.access_token,refreshToken:typeof data.refresh_token==='string'?data.refresh_token:undefined,expiresAt:Date.now()+data.expires_in*1000,scope:typeof data.scope==='string'?data.scope:''},route:t.route};
}

export class TokenManager {
  private tokens:Tokens|null=null;
  private refreshing:Promise<string>|null=null;
  private generation=0;
  private controllers=new Set<AbortController>();
  constructor(private config:Config,private transport:typeof fetch=fetch.bind(globalThis),private onChange?:(tokens:Tokens|null)=>void){}
  set(t:Tokens){this.tokens=t;this.onChange?.(t)}
  hasRefreshToken(){return !!this.tokens?.refreshToken}
  hasScopes(scopes:readonly string[]){const granted=new Set(this.tokens?.scope.split(/\s+/).filter(Boolean));return scopes.every(scope=>granted.has(scope))}
  clear(){this.generation++;for(const controller of this.controllers)controller.abort();this.controllers.clear();this.tokens=null;sessionStorage.removeItem(KEY);this.onChange?.(null)}
  private async request(url:string|URL,init:RequestInit):Promise<Response>{
    const controller=new AbortController();this.controllers.add(controller);const timer=setTimeout(()=>controller.abort(),15000);
    const external=init.signal;const abort=()=>controller.abort();if(external?.aborted)controller.abort();else external?.addEventListener('abort',abort,{once:true});
    try{return await this.transport(url,{...init,signal:controller.signal})}finally{clearTimeout(timer);external?.removeEventListener('abort',abort);this.controllers.delete(controller)}
  }
  async refresh():Promise<string>{
    validateConfig(this.config);if(this.refreshing)return this.refreshing;
    const generation=this.generation;
    this.refreshing=(async()=>{
      const old=this.tokens;if(!old?.refreshToken)throw new SpotifyAuthError('reauthorize','Please reconnect.');
      const r=await this.request('https://accounts.spotify.com/api/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',refresh_token:old.refreshToken,client_id:this.config.clientId})});
      if(!r.ok){let error='';try{const body=await r.json();error=typeof body.error==='string'?body.error:''}catch{/* non-JSON error */}if(error==='invalid_grant'){this.clear();throw new SpotifyAuthError('reauthorize','Please reconnect.')}if(error==='invalid_client')throw new SpotifyAuthError('configuration','Spotify rejected the client ID.');throw new SpotifyAuthError('temporary','Spotify refresh temporarily unavailable.');}
      const d=await r.json();if(typeof d.access_token!=='string'||!d.access_token||typeof d.expires_in!=='number'||!Number.isFinite(d.expires_in)||d.expires_in<=0)throw Error('Invalid token response.');
      if(generation!==this.generation)throw Error('Spotify connection cancelled.');
      this.set({accessToken:d.access_token,refreshToken:typeof d.refresh_token==='string'&&d.refresh_token?d.refresh_token:old.refreshToken,expiresAt:Date.now()+d.expires_in*1000,scope:typeof d.scope==='string'?d.scope:old.scope});return d.access_token;
    })().finally(()=>{this.refreshing=null});return this.refreshing;
  }
  async getAccessToken():Promise<string|null>{
    validateConfig(this.config);if(!this.tokens)return null;
    return this.tokens.expiresAt-Date.now()<60000?this.refresh():this.tokens.accessToken;
  }
  async authorizedFetch(path:string,init:RequestInit={}):Promise<Response>{
    validateConfig(this.config);const url=new URL(path,'https://api.spotify.com');if(url.origin!=='https://api.spotify.com')throw Error('Invalid API URL.');
    const generation=this.generation;let token=await this.getAccessToken();if(generation!==this.generation)throw Error('Spotify connection cancelled.');if(!token)throw new SpotifyAuthError('reauthorize','Please reconnect.');
    const makeRequest=(accessToken:string)=>{const headers=new Headers(init.headers);headers.set('Authorization',`Bearer ${accessToken}`);return this.request(url,{...init,headers,cache:'no-store',credentials:'omit'})};
    let r=await makeRequest(token);
    if(generation!==this.generation)throw Error('Spotify connection cancelled.');
    if(r.status===401){token=await this.refresh();if(generation!==this.generation)throw Error('Spotify connection cancelled.');r=await makeRequest(token);if(generation!==this.generation)throw Error('Spotify connection cancelled.');if(r.status===401)this.clear()}
    return r;
  }
}
