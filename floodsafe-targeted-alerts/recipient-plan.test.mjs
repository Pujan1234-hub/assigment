import {planCore} from './recipient-plan.mjs';
function unitTests(){
 const now=Date.parse("2026-12-13T11:10:00Z"),iso=t=>new Date(t).toISOString(),e={id:11,startedOn:iso(now-60000),expireOn:iso(now+600000),polygon:{type:"Polygon",coordinates:[]}},s={stationId:101,segmentId:"r1",officialAlertId:11,officialStartedOn:e.startedOn,officialExpireOn:e.expireOn,officialPolygonSha256:"a",reviewStatus:"approved",scope:"official-affected-segment",reviewedAt:iso(now-30000),expiresAt:iso(now+300000)},r={recipientId:"r1",subscriptionFingerprint:"a".repeat(64),backgroundOptIn:"server-home-web-push-v1",backgroundConsentAt:now-1000,revoked:false,home:{confirmedAt:now-2000}};
 const base={now,officialFetchedAt:now,feedReceivedAt:now,officialPayload:{},approvedSegments:[s],recipients:[r],insideNepal:()=>true};
 const deps={inspect:()=>({complete:true,candidates:[e]}),hash:()=>"a",evaluateSavedHome:()=>({state:"targeted-candidates",targets:[{stationId:"101",segmentId:"r1",stage:"danger",observedAt:now-1000,level:8}]})};
 let n=0;const check=v=>{if(!v)throw Error("test "+n);n++};const go=(x={},d={})=>planCore({...base,...x},{...deps,...d});
 const ok=go();check(ok.candidates.length===1&&!ok.dispatchEnabled&&!ok.allClear);check(!JSON.stringify(ok).includes(r.subscriptionFingerprint));
 for(const x of [{officialFetchedAt:now-120001},{feedReceivedAt:now-120001},{approvedSegments:[]},{approvedSegments:[{...s,officialPolygonSha256:"b"}]},{approvedSegments:[{...s,officialAlertId:12}]},{approvedSegments:[{...s,reviewedAt:iso(now-61000)}]},{approvedSegments:[{...s,expiresAt:iso(now+600001)}]},{recipients:[{...r,backgroundOptIn:"local-only"}]},{recipients:[{...r,revoked:true}]},{recipients:[{...r,backgroundConsentAt:now-91*86400000}]},{recipients:[{...r,home:{confirmedAt:now}}]},{recipients:[r,{...r,recipientId:"r2"}]},{recipients:[r,{...r,subscriptionFingerprint:"b".repeat(64)}]}])check(go(x).candidates.length===0);
 check(go({}, {inspect:()=>({complete:false,candidates:[e]})}).candidates.length===0);
 check(go({}, {inspect:()=>({complete:true,candidates:[]})}).candidates.length===0);
 check(go({}, {evaluateSavedHome:()=>({state:"unverified",targets:[]})}).candidates.length===0);
 return n;
}
console.log(unitTests()+' recipient gate tests passed');
