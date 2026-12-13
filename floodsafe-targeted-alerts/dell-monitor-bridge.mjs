import {planCore,polygonFingerprint} from './recipient-plan.mjs';
import {evaluateSavedHome} from './targeting.mjs';
// Only trusted private local snapshot and registry objects. No HTTP endpoint or sender.
export function monitorEvidence(s,now){
 const bad={complete:false,candidates:[]};
 if(!Number.isFinite(now)||s?.mode!=="READ_ONLY_SHADOW"||s.dispatchAllowed!==false||s.allClear!==false||s.complete!==true||!Array.isArray(s.candidates)||!Number.isSafeInteger(s.records)||s.records<0||s.records>50||s.reviewCount!==s.candidates.length||s.reviewCount>s.records)return bad;
 const stamp=t=>typeof t==="string"&&/(?:Z|[+-]\d\d:\d\d)$/.test(t)?Date.parse(t):NaN;
 const checked=stamp(s.checkedAt);if(!Number.isFinite(checked)||checked>now||now-checked>120000)return bad;
 if(s.state==="EMPTY_RESPONSE"&&s.records===0&&s.reviewCount===0)return {complete:true,candidates:[],checkedAt:checked};
 if(s.state==="NO_ELIGIBLE_RECORDS"&&s.records>0&&s.reviewCount===0)return {complete:true,candidates:[],checkedAt:checked};
 if(s.state!=="REVIEW_REQUIRED"||!s.reviewCount)return bad;
 const ids=new Set(),candidates=[];
 for(const a of s.candidates){
 const start=stamp(a?.startedOn),end=stamp(a?.expireOn);
 if(!Number.isSafeInteger(a?.id)||a.id<=0||ids.has(a.id)||a.reviewRequired!==true||String(a.source).toLowerCase()!=="dhm"||!Number.isFinite(start)||!Number.isFinite(end)||start>checked||end<=now||end<=start||!["Polygon","MultiPolygon"].includes(a.polygon?.type)||!Array.isArray(a.polygon.coordinates)||!a.polygon.coordinates.length)return bad;
 ids.add(a.id);candidates.push({id:a.id,startedOn:a.startedOn,expireOn:a.expireOn,polygon:a.polygon});
 }
 return {complete:true,candidates,checkedAt:checked};
}
export function prepareCycle({monitor,registry,health,rows,feedReceivedAt,approvedSegments,insideNepal,now},{planCore,hash,evaluateSavedHome}){
 const blocked=reason=>({mode:"shadow-only",dispatchEnabled:false,allClear:false,reason,candidates:[]});
 const evidence=monitorEvidence(monitor,now);if(!evidence.complete)return blocked("official-monitor-unavailable-stale-or-incomplete");
 if(!evidence.candidates.length)return blocked("no-active-official-review-candidates");
 if(!Array.isArray(approvedSegments)||!approvedSegments.length)return blocked("no-event-specific-approved-reaches");
 if(typeof insideNepal!=="function")return blocked("nepal-boundary-unverified");
 let recipients;try{recipients=registry.plannerRows()}catch{return blocked("private-registry-unavailable")}
 if(!Array.isArray(recipients)||!recipients.length)return blocked("no-enrolled-recipients");
 return planCore({now,officialFetchedAt:evidence.checkedAt,feedReceivedAt,officialPayload:null,health,rows,approvedSegments,recipients,insideNepal},{inspect:()=>evidence,hash,evaluateSavedHome});
}
export function planDellCycle(inputs){return prepareCycle(inputs,{planCore,hash:polygonFingerprint,evaluateSavedHome})}
