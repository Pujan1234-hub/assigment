(()=>{'use strict';
if(window.__fsOfficialLiveFetchFixV1)return;window.__fsOfficialLiveFetchFixV1=true;
const original=window.fetch.bind(window);
const OFFICIAL_HOSTS=new Set(['camkoacuokffryyrygda.supabase.co','bipadportal.gov.np','www.bipadportal.gov.np']);
function urlOf(input){try{return new URL(typeof input==='string'?input:input?.url,location.href)}catch{return null}}
function cleanHeaders(raw){const h=new Headers(raw||{});h.delete('Cache-Control');h.delete('cache-control');h.delete('Pragma');h.delete('pragma');return h}
const snapshotRoute=/^\/data\/(?:floodsafe-core\.json|nepal-waterways-seed\.json|nepal-waterways-tiles\/[A-Za-z0-9_./-]+\.json)$/;
const rawBase='https://raw.githubusercontent.com/Pujan1234-hub/assigment/main';
async function publicDataFallback(u,init){
  const opt={...(init||{}),credentials:'omit',cache:'no-store'};
  try{const r=await original(u.href,opt);if(r.ok&&!/text\/html/i.test(r.headers.get('content-type')||''))return r}catch(e){if(opt.signal?.aborted)throw e}
  if(opt.signal?.aborted)throw new DOMException('Aborted','AbortError');
  return original(rawBase+u.pathname,opt);
}
window.fetch=function(input,init){
  const u=urlOf(input);
  if(u&&u.origin===location.origin&&snapshotRoute.test(u.pathname)&&!u.pathname.split('/').includes('..')&&(!init?.method||init.method==='GET'))return publicDataFallback(u,init);
  if(!u||!OFFICIAL_HOSTS.has(u.hostname))return original(input,init);
  const next={...(init||{})};
  next.headers=cleanHeaders(next.headers);
  next.cache='no-store';
  if(!('credentials' in next))next.credentials='omit';
  return original(input,next);
};
window.__fsOfficialLiveFetchPolicy={hosts:[...OFFICIAL_HOSTS],cache:'no-store',corsSimpleHeadersOnly:true};
})();
