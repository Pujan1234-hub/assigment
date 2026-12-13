/* Read-only evidence intake. Polygons require independent review; never dispatches. */
export function inspect(payload,now){
 if(!Number.isFinite(now)||!Array.isArray(payload?.results)||!Object.hasOwn(payload,"next"))return {state:"unavailable",candidates:[],complete:false};
 const candidates=[];let rejected=0;const ids=new Map();
 const stamp=x=>typeof x==="string"&&/(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
 for(const a of payload.results){const k=String(a?.id??"");ids.set(k,(ids.get(k)||0)+1)}
 for(const a of payload.results){
  const start=stamp(a?.startedOn),end=stamp(a?.expireOn),created=stamp(a?.createdOn);
  if(!Number.isSafeInteger(a?.id)||a.id<=0||ids.get(String(a.id))!==1||a.hazard!==11||a.verified!==true||a.public!==true||String(a.source).toLowerCase()!=="dhm"||!Number.isFinite(start)||!Number.isFinite(end)||!Number.isFinite(created)||created>now||start>now||end<=now||end<=start||!["Polygon","MultiPolygon"].includes(a.polygon?.type)||!Array.isArray(a.polygon.coordinates)||!a.polygon.coordinates.length){rejected++;continue}
  candidates.push({id:a.id,event:a.event??null,referenceType:a.referenceType??null,referenceId:a.referenceId??null,source:a.source,title:String(a.title??"").slice(0,200),startedOn:a.startedOn,expireOn:a.expireOn,polygon:a.polygon,reviewRequired:true});
 }
 return {state:candidates.length?"review-required":payload.results.length?"no-eligible-records":"empty-response",complete:payload.next===null,candidates,rejected,dispatchAllowed:false,allClear:false};
}
export async function poll({fetcher=fetch,now=Date.now()}={}){
 const url=new URL("https://bipadportal.gov.np/api/v1/alert/");
 url.searchParams.set("hazard","11");url.searchParams.set("expire_on__gt",new Date(now).toISOString());url.searchParams.set("limit","50");
 try{const r=await fetcher(url.href,{headers:{Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error("HTTP "+r.status);const raw=await r.text();if(raw.length>8000000)throw Error("Response too large");return inspect(JSON.parse(raw),now)}catch{return {state:"unavailable",complete:false,candidates:[],dispatchAllowed:false,allClear:false}}
}
