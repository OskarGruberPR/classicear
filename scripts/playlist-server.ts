import {loadEnv,type Connect,type Plugin} from 'vite';
import worker,{MusicLookup} from '../worker/index.ts';

// Use the same single-recording endpoint on loopback in Vite and preview.
export function playlistPlugin():Plugin {
  let lookup:MusicLookup;
  const middleware:Connect.NextHandleFunction=async (req,res,next)=>{
    if (req.url!=='/lookup') return next();
    const host=req.headers.host??'';
    const origin='http://'+host;
    if (!['::1','127.0.0.1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress??'') ||
        !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host) ||
        req.headers.origin!==origin) {
      res.writeHead(403).end();
      return;
    }
    if (req.method!=='POST' || req.headers['content-length']!=='12') {
      res.writeHead(400).end();
      return;
    }
    try {
      const chunks:Buffer[]=[];
      for await (const chunk of req) chunks.push(chunk);
      const request=new Request(origin+'/lookup',{
        method:'POST', body:Buffer.concat(chunks).toString('utf8'),
        headers:{Origin:origin,'Content-Length':'12','Content-Type':req.headers['content-type']??''}
      });
      const response=await worker.fetch(request,{
        SITE_URL:origin, LOOKUPS:{getByName:()=>lookup},
        IMPORT_LIMIT:{limit:async()=>({success:true})}
      });
      res.writeHead(response.status,Object.fromEntries(response.headers)).end(await response.text());
    } catch {res.writeHead(503).end()}
  };
  return {
    name:'trackback-metadata',
    configResolved(config) {
      const {METADATA_USER_AGENT}=loadEnv(config.mode,config.envDir,'METADATA_USER_AGENT');
      lookup=new MusicLookup(null,{SITE_URL:'http://127.0.0.1:5173/',METADATA_USER_AGENT});
    },
    configureServer(server){server.middlewares.use(middleware)},
    configurePreviewServer(server){server.middlewares.use(middleware)}
  };
}
