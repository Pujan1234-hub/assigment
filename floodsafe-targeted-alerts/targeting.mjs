import {validHome} from './home-location.mjs';
/* Shadow-only candidate selection. Does not dispatch alarms or grant safety clearance. */
function evaluateAtLocation({health,rows,location,segments,insideNepal,now=Date.now()}){
 const none=reason=>({state:"unverified",reason,targets:[]});
 const num=v=>typeof v==="number"&&Number.isFinite(v);
 const id=v=>typeof v==="string"&&/^[1-9]\d*$/.test(v)?v:Number.isSafeInteger(v)&&v>0?String(v):null;
 const ms=v=>typeof v==="string"&&/(?:Z|[+-]\d\d:\d\d)$/.test(v)?Date.parse(v):NaN;
 const recent=(t,max)=>num(t)&&t<=now&&now-t<=max;
 if(!num(now)||health?.ok!==true||health.version!=="0.6.2"||!num(health.age_ms)||health.age_ms<0||health.age_ms>120000||!Array.isArray(rows)||!rows.length)return none("gateway-unavailable-or-stale");

 if(typeof insideNepal!=="function"||insideNepal(location.lat,location.lon,location.accuracyM)!==true)return none("nepal-boundary-not-verified");
 if(!Array.isArray(segments)||!segments.length)return none("no-reviewed-affected-segments");
 const counts=new Map(),mapping=new Map();
 for(const r of rows){const k=id(r?.stationSeriesId);if(k)counts.set(k,(counts.get(k)||0)+1)}
 for(const s of segments){const k=id(s?.stationId);if(k){const a=mapping.get(k)||[];a.push(s);mapping.set(k,a)}}
 const point=p=>Array.isArray(p)&&p.length===2&&p.every(num)&&p[0]>=79.8&&p[0]<=88.5&&p[1]>=26.1&&p[1]<=30.8;
 // Local metric projection; margin of 25 m protects the cutoff from approximation.
 function distance(points){const ky=110574,kx=111320*Math.cos(location.lat*Math.PI/180);let best=Infinity;
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],x=(a[0]-location.lon)*kx,y=(a[1]-location.lat)*ky,dx=(b[0]-a[0])*kx,dy=(b[1]-a[1])*ky,den=dx*dx+dy*dy;if(den===0)continue;const t=Math.max(0,Math.min(1,-(x*dx+y*dy)/den));best=Math.min(best,Math.hypot(x+t*dx,y+t*dy));}return best}
 const targets=[];let unresolved=0;
 for(const r of rows){
  const k=id(r?.stationSeriesId),t=ms(r?.waterLevelOn),level=r?.waterLevel,w=r?.warningLevel,d=r?.dangerLevel,stage=String(r?.status??"").trim().toUpperCase().replace(/_/g," ");
  const danger=["DANGER","ABOVE DANGER LEVEL"].includes(stage),warning=["WARNING","ABOVE WARNING LEVEL"].includes(stage);
  if(!danger&&!warning){if(r?.potentialDanger===true||r?.riskConflict===true||r?.observationVerified!==true||r?.riskVerified!==true||r?.observationFreshness!=="FRESH"||!recent(t,1200000)||!num(level)||!num(w)||!num(d)||w>=d||level>=w)unresolved++;continue}
  if(!k||counts.get(k)!==1||!recent(t,1200000)||r.observationVerified!==true||r.riskVerified!==true||r.observationFreshness!=="FRESH"||r.riskConflict===true||r.potentialDanger===true||!num(level)||!num(w)||!num(d)||w>=d||!(danger?level>=d:level>=w&&level<d)||!point(r?.point?.coordinates)){unresolved++;continue}
  const candidates=mapping.get(k)||[];
  if(candidates.length!==1){unresolved++;continue}
  const s=candidates[0],approved=ms(s.reviewedAt),expiry=ms(s.expiresAt);
  // Registry must be privately reviewed/controlled. Never accept caller-submitted approvals.
  if(s.reviewStatus!=="approved"||s.scope!=="official-affected-segment"||!recent(approved,30*86400000)||!num(expiry)||expiry<=now||typeof s.evidenceUrl!=="string"||!/^https:\/\/(?:www\.)?(?:dhm\.gov\.np|bipadportal\.gov\.np)(?:\/|$)/i.test(s.evidenceUrl)||!Array.isArray(s.points)||s.points.length<2||!s.points.every(point)){unresolved++;continue}
  const m=distance(s.points);
  if(num(m)&&m+location.accuracyM+25<=2000)targets.push({stationId:k,segmentId:String(s.segmentId),stage:danger?"danger":"warning",level,observedAt:t,distanceM:Math.round(m),maxAlarmSeconds:danger?30:0});
 }
 return {state:targets.length?"targeted-candidates":unresolved?"incomplete-coverage":"no-targeted-candidate",targets,unresolved,allClear:false};
}

export function evaluate(input){const now=input.now??Date.now(),l=input.location;if(!l||l.kind!=="gps"||!Number.isFinite(l.lat)||!Number.isFinite(l.lon)||Math.abs(l.lat)>90||Math.abs(l.lon)>180||!Number.isFinite(l.accuracyM)||l.accuracyM<0||l.accuracyM>100||!Number.isFinite(l.observedAt)||l.observedAt>now||now-l.observedAt>120000)return {state:"unverified",reason:"fresh-accurate-gps-required",targets:[]};return evaluateAtLocation({...input,now});}
export function evaluateSavedHome(input){const now=input.now??Date.now(),home=input.home;if(!validHome(home,now))return {state:"unverified",reason:"home-consent-missing-or-expired",targets:[]};return evaluateAtLocation({...input,now,location:{lat:home.lat,lon:home.lon,accuracyM:home.accuracyM}});}
