import {afterEach,expect,it,vi} from 'vitest';
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.resetModules()});
it('cleans a repository-path callback and validates account access with mocked transport',async()=>{
 const state='a'.repeat(48), verifier='b'.repeat(64);const values=new Map<string,string>([['trackback.oauth.transaction',JSON.stringify({state,verifier,redirectUri:'https://example.github.io/trackback/',created:Date.now(),route:'#/game'})]]);
 vi.stubEnv('VITE_SPOTIFY_ENABLED','true');vi.stubEnv('VITE_SPOTIFY_APPROVAL_CONFIRMED','true');vi.stubEnv('VITE_SPOTIFY_CLIENT_ID','client');vi.stubEnv('VITE_SPOTIFY_REDIRECT_URI','https://example.github.io/trackback/');
 vi.stubGlobal('sessionStorage',{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k)});
 vi.stubGlobal('window',{location:{href:`https://example.github.io/trackback/?code=abc&state=${state}`}});
 const replace=vi.fn();vi.stubGlobal('history',{state:null,replaceState:replace});
 const fetchMock=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({access_token:'access',refresh_token:'refresh',expires_in:3600,scope:''}))).mockResolvedValueOnce(new Response(JSON.stringify({id:'host',display_name:'Host'})));vi.stubGlobal('fetch',fetchMock);
 const browser=await import('./browser');await expect(browser.processSpotifyCallback()).resolves.toEqual({id:'host',displayName:'Host'});expect(replace).toHaveBeenNthCalledWith(1,null,'','/trackback/');expect(replace).toHaveBeenNthCalledWith(2,null,'','/trackback/#/game');expect(fetchMock).toHaveBeenCalledTimes(2);expect(values.get('trackback.spotify.session.v1')).not.toContain('"access"');browser.disconnectSpotify();expect(values.has('trackback.spotify.session.v1')).toBe(false);
});
it('aborts an in-flight callback when the user disconnects',async()=>{
 const state='a'.repeat(48),verifier='b'.repeat(64);const values=new Map<string,string>([['trackback.oauth.transaction',JSON.stringify({state,verifier,redirectUri:'http://127.0.0.1:5173/',created:Date.now(),route:'#/'})]]);
 vi.stubEnv('VITE_SPOTIFY_ENABLED','true');vi.stubEnv('VITE_SPOTIFY_APPROVAL_CONFIRMED','true');vi.stubEnv('VITE_SPOTIFY_CLIENT_ID','client');vi.stubEnv('VITE_SPOTIFY_REDIRECT_URI','http://127.0.0.1:5173/');
 vi.stubGlobal('sessionStorage',{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k)});vi.stubGlobal('window',{location:{href:`http://127.0.0.1:5173/?code=abc&state=${state}`}});vi.stubGlobal('history',{state:null,replaceState:vi.fn()});
 const transport=vi.fn((_url:unknown,init:RequestInit)=>new Promise<Response>((_resolve,reject)=>{init.signal?.addEventListener('abort',()=>reject(Error('aborted')))}));vi.stubGlobal('fetch',transport);
 const browser=await import('./browser');const pending=browser.processSpotifyCallback()!;browser.disconnectSpotify();await expect(pending).rejects.toThrow('aborted');expect(transport).toHaveBeenCalledTimes(1);expect(values.has('trackback.spotify.session.v1')).toBe(false);expect(values.has('trackback.oauth.transaction')).toBe(false);
});
it('blocks gameplay requests and expanded scopes without both approval flags',async()=>{
 vi.stubEnv('VITE_SPOTIFY_ENABLED','true');vi.stubEnv('VITE_SPOTIFY_APPROVAL_CONFIRMED','true');vi.stubEnv('VITE_SPOTIFY_GAME_APPROVED','true');vi.stubEnv('VITE_SPOTIFY_MYSTERY_METADATA_APPROVED','false');vi.stubEnv('VITE_SPOTIFY_CLIENT_ID','client');vi.stubEnv('VITE_SPOTIFY_REDIRECT_URI','http://127.0.0.1:5173/');
 const transport=vi.fn();vi.stubGlobal('fetch',transport);const browser=await import('./browser');expect(browser.spotifyGameEnabled()).toBe(false);await expect(browser.spotifyRequest('/v1/me/playlists')).rejects.toThrow('approval');await expect(browser.connectSpotify(true)).rejects.toThrow('approval');expect(transport).not.toHaveBeenCalled();
});
