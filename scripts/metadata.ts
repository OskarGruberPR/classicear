// One client per CLI process or shared Worker object. Recheck the deadline
// after waking because another import may have used the same slot.
export function metadataClient(userAgent:string) {
  let nextRequest = 0;
  const cache = new Map<string, {data:unknown; expires:number}>();
  return async (url:string):Promise<unknown> => {
    for (let attempt=0; attempt<3; attempt++) {
      const hit=cache.get(url);
      if (hit && hit.expires>Date.now()) return hit.data;
      while (nextRequest>Date.now()) {
        if (nextRequest-Date.now()>60000) throw Error('Metadata rate limit');
        await new Promise(resolve=>setTimeout(resolve,nextRequest-Date.now()));
      }
      nextRequest=Date.now()+1100;
      const response=await fetch(url,{
        headers:{'User-Agent':userAgent}, redirect:'manual', signal:AbortSignal.timeout(15000)
      });
      if (response.ok || response.status===404) {
        const data=response.ok ? await response.json() : null;
        if (cache.size>=128) cache.delete(cache.keys().next().value!);
        cache.set(url,{data,expires:Date.now()+3600000});
        return data;
      }
      if (response.status!==429 && response.status<500) throw Error(`Metadata request failed (${response.status})`);
      const retry=response.headers.get('Retry-After');
      const seconds=Number(retry) || (retry && (Date.parse(retry)-Date.now())/1000) || 0;
      nextRequest=Math.max(nextRequest, Date.now()+Math.max(seconds,3*(attempt+1))*1000);
    }
    throw Error('Metadata service unavailable. Previous playlist data retained.');
  };
}
