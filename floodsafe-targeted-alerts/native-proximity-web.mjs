// Native-style advisory only: no automatic siren, push or inundation claim.
export function nearbyRiverAdvisory({home,stations,waterways,boundary,now}){
 const bad=reason=>({ok:false,reason,matches:[],allClear:false});
 const num=Number.isFinite,point=p=>Array.isArray(p)&&p.length>=2&&num(p[0])&&num(p[1])&&p[0]>=79&&p[0]<=89&&p[1]>=26&&p[1]<=31;
 if(!num(now)||home?.schema!==1||home.consent!==true||!num(home.confirmedAt)||home.confirmedAt>now||now-home.confirmedAt>90*86400000||!num(home.accuracyM)||home.accuracyM<0||home.accuracyM>100||!point([home.lon,home.lat]))return bad("location-unavailable");
 if(!Array.isArray(boundary?.features)||boundary.features.length!==77||!Array.isArray(waterways?.waterways)||!waterways.waterways.length||!Array.isArray(stations)||stations.length>10000)return bad("map-unavailable");
 const inRing=(p,ring)=>{if(!Array.isArray(ring)||ring.length<4||!ring.every(point))return false;let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit};
 const polys=boundary.features.flatMap(f=>f?.geometry?.type==="Polygon"?[f.geometry.coordinates]:f?.geometry?.type==="MultiPolygon"?f.geometry.coordinates:[]);
 const inside=p=>polys.some(a=>Array.isArray(a)&&a.length&&inRing(p,a[0])&&!a.slice(1).some(r=>inRing(p,r)));
 const h=[home.lon,home.lat];if(!inside(h))return bad("outside-or-unverified-nepal");
 const norm=s=>String(s??"").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu," ").trim();
 const generic=new Set(["river","khola","nadi","station","gauge","नदी","खोला"]);
 const tokens=s=>norm(s).split(" ").filter(x=>x.length>=3&&!generic.has(x));
 const namesMatch=(a,b)=>{const x=tokens(a),y=tokens(b);return x.length>0&&y.length>0&&(norm(a)===norm(b)||y.every(v=>x.includes(v)))};
 function dist(p,pts){
  const kx=111320*Math.cos(p[1]*Math.PI/180),ky=110574;let best=Infinity;
  for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i];if(!point(a)||!point(b))continue;const x=(a[0]-p[0])*kx,y=(a[1]-p[1])*ky,dx=(b[0]-a[0])*kx,dy=(b[1]-a[1])*ky,den=dx*dx+dy*dy;if(!den)continue;const t=Math.max(0,Math.min(1,-(x*dx+y*dy)/den));best=Math.min(best,Math.hypot(x+t*dx,y+t*dy));}
  return best;
 }
 const counts=new Map();for(const s of stations)counts.set(s?.id,(counts.get(s?.id)||0)+1);
 let unresolved=0;const matches=[];
 for(const s of stations){
  if(!s||typeof s.id!=="string"||!/^[1-9]\d*$/.test(s.id)||counts.get(s.id)!==1||!["warning","danger"].includes(s.stage)||!num(s.observedAt)||s.observedAt>now||now-s.observedAt>600000||!num(s.level)||!num(s.warning)||!num(s.danger)||s.warning>=s.danger||!(s.stage==="danger"?s.level>=s.danger:s.level>=s.warning&&s.level<s.danger)||!point(s.coordinates)||!inside(s.coordinates)||!tokens(s.name).length){unresolved++;continue}
  const options=waterways.waterways.filter(w=>Array.isArray(w?.pts)&&w.pts.length>=2&&[w.name_ne,w.name,w.name_en].some(n=>namesMatch(s.name,n))&&dist(s.coordinates,w.pts)<=500);
  // Require unique native-style station association; no station-circle fallback.
  if(options.length!==1){unresolved++;continue}
  const d=dist(h,options[0].pts);
  if(num(d)&&d+home.accuracyM+25<=2000)matches.push({id:s.id,name:s.name,stage:s.stage,level:s.level,observedAt:s.observedAt,distanceM:Math.round(d)});
 }
 return {ok:true,matches,unresolved,allClear:false};
}
