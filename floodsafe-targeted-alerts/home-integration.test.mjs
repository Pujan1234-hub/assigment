import assert from 'node:assert/strict';
import {makeHome} from './home-location.mjs';
import {simulateCycle} from './shadow-integration.mjs';
const now=1797152400000,iso=t=>new Date(t).toISOString(),insideNepal=(lat,lon)=>lat>26&&lat<31&&lon>80&&lon<89;
const gps={kind:'gps',lat:27.705,lon:85.3,accuracyM:15,observedAt:now-1000};const home=makeHome({location:gps,consent:true,now,insideNepal});
const row={stationSeriesId:101,point:{type:'Point',coordinates:[85.3,27.7]},waterLevelOn:iso(now-60000),waterLevel:8,warningLevel:5,dangerLevel:7,status:'DANGER',observationVerified:true,observationFreshness:'FRESH',riskVerified:true};
const segment={stationId:'101',segmentId:'synthetic-only',scope:'official-affected-segment',reviewStatus:'approved',reviewedAt:iso(now-86400000),expiresAt:iso(now+86400000),evidenceUrl:'https://dhm.gov.np/',points:[[85.29,27.7],[85.31,27.7]]};
const base={now,health:{ok:true,version:'0.6.2',age_ms:1000},rows:[row],segments:[segment],insideNepal,home};
const away={...gps,lat:28.2,lon:84};
let x=simulateCycle(null,{...base,location:away});assert.equal(x.selection.targets.length,1);assert.deepEqual(x.selection.targets[0].matchedLocations,['home']);assert.equal(x.actions.filter(a=>a.type==='start-audio-candidate').length,1);
x=simulateCycle(null,{...base,location:gps});assert.equal(x.selection.targets.length,1);assert.equal(x.actions.filter(a=>a.type==='start-audio-candidate').length,1);
for(const changes of [{segments:[]},{home:{...home,enabled:false}},{home:null},{home:{...home,confirmedAt:now-91*86400000}},{insideNepal:()=>false}]){x=simulateCycle(null,{...base,location:away,...changes});assert.equal(x.selection.targets.length,0);assert.equal(x.actions.length,0)}
console.log('7 synthetic home integration scenarios passed; no dispatch');
