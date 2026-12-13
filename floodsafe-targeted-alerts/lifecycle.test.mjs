import assert from 'node:assert/strict';
import {advance} from './lifecycle.mjs';
import {simulateCycle} from './shadow-integration.mjs';
function runTests(advance){
 const now=1797152400000,target={stationId:"101",segmentId:"synthetic-1",stage:"danger",level:8,observedAt:now-1000,distanceM:500};
 const sel=(...targets)=>({state:targets.length?"targeted-candidates":"incomplete-coverage",targets});
 const step=(previous,offset,targets=[target],stop=false)=>advance(previous,{now:now+offset,selection:sel(...targets),stop});
 const has=(r,type)=>r.actions.some(a=>a.type===type);const tests=[];
 function check(n,v){if(!v)throw Error(n);tests.push(n)}
 let a=step(null,0);check("new danger",has(a,"start-audio-candidate")&&a.state.activeUntil===now+30000);
 let b=step(a.state,1000);check("duplicate",!has(b,"start-audio-candidate")&&b.state.activeUntil===a.state.activeUntil);
 let c=step(b.state,2000,[target],true);check("stop",has(c,"stop-audio-candidate")&&!c.state.activeUntil);check("retained banner",Object.values(c.state.events)[0].stage==="danger");
 let d=step(c.state,3000);check("stopped duplicate",!has(d,"start-audio-candidate"));
 let e=step(d.state,4000,[{...target,level:8.2,observedAt:now+3000}]);check("rise re-alert",has(e,"start-audio-candidate"));
 let f=step(e.state,5000,[{...target,level:8.3,observedAt:now+4000}]);check("no extension",f.state.activeUntil===e.state.activeUntil&&!has(f,"start-audio-candidate"));
 let g=step(f.state,34000,[{...target,level:8.3,observedAt:now+4000}]);check("timeout",has(g,"stop-audio-candidate")&&!g.state.activeUntil);
 let h=step(null,0,[{...target,stage:"warning",level:6}]);check("warning silent",has(h,"warning-candidate")&&!has(h,"start-audio-candidate"));
 let i=step(h.state,2000,[{...target,observedAt:now+1000}]);check("escalation",has(i,"start-audio-candidate"));
 let j=advance(i.state,{now:now+3000,selection:{state:"unverified",targets:[]}});check("unavailable",!j.state.activeUntil&&Object.values(j.state.events)[0].stage==="danger");
 let k=step(i.state,3000,[]);check("missing not clear",!k.state.activeUntil&&!has(k,"all-clear")&&Object.values(k.state.events)[0].stage==="danger");
 let l=step(i.state,3000,[{...target,stage:"warning",level:6,observedAt:now+2000}]);check("lower warning not clear",Object.values(l.state.events)[0].stage==="danger"&&!l.state.activeUntil);
 check("outside",!has(step(null,0,[{...target,distanceM:2001}]),"start-audio-candidate"));
 check("stale",!has(step(null,0,[{...target,observedAt:now-1200001}]),"start-audio-candidate"));
 check("future",!has(step(null,0,[{...target,observedAt:now+1}]),"start-audio-candidate"));
 check("new segment",has(step(c.state,3000,[{...target,segmentId:"synthetic-2",observedAt:now+2000}]),"start-audio-candidate"));
 check("clock",has(step(a.state,-1),"stop-audio-candidate"));
 return tests;
}
console.log(runTests(advance).length+' synthetic lifecycle cases passed');
const r=simulateCycle(null,{health:{ok:true,version:'0.6.2',age_ms:1000},rows:[],segments:[],location:null});assert.equal(r.selection.state,'unverified');assert.equal(r.actions.length,0);console.log('Integration fail-closed case passed');
