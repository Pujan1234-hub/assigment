/* Catalog identity review only. Not affected reach geometry or approval. */
export function reviewCatalog(rivers,catalog){
 const id=x=>typeof x==="string"&&/^[1-9]\d*$/.test(x)?x:Number.isSafeInteger(x)&&x>0?String(x):null;
 const point=p=>p?.type==="Point"&&Array.isArray(p.coordinates)&&p.coordinates.length===2&&p.coordinates.every(Number.isFinite)&&p.coordinates[0]>=79.8&&p.coordinates[0]<=88.5&&p.coordinates[1]>=26.1&&p.coordinates[1]<=30.8?p.coordinates:null;
 const norm=x=>typeof x==="string"?x.trim().toLowerCase():"";
 const distance=(a,b)=>{const k=Math.PI/180,h=Math.sin((a[1]-b[1])*k/2)**2+Math.cos(a[1]*k)*Math.cos(b[1]*k)*Math.sin((a[0]-b[0])*k/2)**2;return 12742000*Math.asin(Math.min(1,Math.sqrt(h)))};
 if(!Array.isArray(rivers)||!Array.isArray(catalog))return {state:"unavailable",reviewCandidates:[],dispatchAllowed:false};
 const index=new Map(),counts=new Map(),providers=new Map();
 for(const s of rivers){const k=id(s?.stationSeriesId);if(k)counts.set(k,(counts.get(k)||0)+1);const provider=norm(s?.dataSource),pk=id(s?.dataSourceId);if(provider&&pk){const k=JSON.stringify([provider,pk]);providers.set(k,(providers.get(k)||0)+1)}}
 for(const c of catalog){
  if(c?.is_activated!==true)continue;
  const pairs=[[c.provider_1,c.provider_1_id],[c.provider_2,c.provider_2_id]];
  for(const [provider,raw] of pairs){const p=norm(provider),k=id(raw);if(!p||!k)continue;const key=JSON.stringify([p,k]),arr=index.get(key)||[];if(!arr.includes(c))arr.push(c);index.set(key,arr)}
 }
 const reviewCandidates=[];let unresolved=0;
 for(const s of rivers){
  const station=id(s?.stationSeriesId),provider=norm(s?.dataSource),providerId=id(s?.dataSourceId),a=point(s?.point),key=JSON.stringify([provider,providerId]);
  if(!station||counts.get(station)!==1||!provider||!providerId||providers.get(key)!==1||!a){unresolved++;continue}
  const matches=index.get(key)||[];
  if(matches.length!==1){unresolved++;continue}
  const c=matches[0],b=point(c.corrected_point),catalogId=id(c.id),river=typeof c.river_name==="string"?c.river_name.trim():"";
  if(!b||!catalogId||!river||distance(a,b)>500){unresolved++;continue}
  reviewCandidates.push({stationSeriesId:station,catalogId,provider,providerId,riverName:river,basin:String(c.river_basin??""),gaugePoint:a,catalogPoint:b,separationM:Math.round(distance(a,b)),status:"catalog-link-review-only",affectedReachVerified:false});
 }
 return {state:"review-only",total:rivers.length,unresolved,reviewCandidates,dispatchAllowed:false};
}
