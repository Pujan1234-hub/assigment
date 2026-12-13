import {monitorEvidence,prepareCycle} from './dell-monitor-bridge.mjs';
function checks(){
 const now=Date.parse("2026-12-13T12:00:00Z"),iso=n=>new Date(n).toISOString(),candidate={id:1,source:"dhm",reviewRequired:true,startedOn:iso(now-60000),expireOn:iso(now+60000),polygon:{type:"Polygon",coordinates:[[[85,27],[85.01,27],[85.01,27.01],[85,27]]]}};
 const base={checkedAt:iso(now-1000),mode:"READ_ONLY_SHADOW",state:"REVIEW_REQUIRED",complete:true,records:1,reviewCount:1,candidates:[candidate],dispatchAllowed:false,allClear:false};
 const b={monitor:base,registry:{plannerRows:()=>[{recipientId:"fixture"}]},approvedSegments:[{}],insideNepal:()=>true,now,feedReceivedAt:now};
 let calls=0, n=0;const deps={planCore:(x,d)=>{calls++;if(d.inspect().candidates.length!==1||x.recipients.length!==1)throw Error("adapter");return {dispatchEnabled:false,candidates:[]}},hash:()=>"",evaluateSavedHome:()=>({targets:[]})};
 const check=x=>{if(!x)throw Error("check "+n);n++};
 check(monitorEvidence(base,now).complete);check(!monitorEvidence({...base,checkedAt:iso(now-120001)},now).complete);check(!monitorEvidence({...base,complete:false},now).complete);check(!monitorEvidence({...base,dispatchAllowed:true},now).complete);check(!monitorEvidence({...base,allClear:true},now).complete);check(!monitorEvidence({...base,candidates:[{...candidate,expireOn:iso(now)}]},now).complete);check(!monitorEvidence({...base,reviewCount:2,records:2,candidates:[candidate,candidate]},now).complete);
 check(prepareCycle({...b,monitor:{...base,state:"EMPTY_RESPONSE",records:0,reviewCount:0,candidates:[]}},deps).reason==="no-active-official-review-candidates");
 check(prepareCycle({...b,approvedSegments:[]},deps).reason==="no-event-specific-approved-reaches");
 check(prepareCycle({...b,insideNepal:null},deps).reason==="nepal-boundary-unverified");
 check(prepareCycle({...b,registry:{plannerRows:()=>[]}},deps).reason==="no-enrolled-recipients");check(calls===0);
 check(prepareCycle(b,deps).dispatchEnabled===false&&calls===1);return n;
}
console.log(checks()+' private monitor adapter checks passed');
