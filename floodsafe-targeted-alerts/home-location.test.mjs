import {validHome,makeHome,combineSelections} from './home-location.mjs';
function tests(){
 const now=1797152400000,gps={kind:"gps",lat:27.7,lon:85.3,accuracyM:20,observedAt:now-1000},insideNepal=()=>true,base={location:gps,consent:true,now,insideNepal},home=makeHome(base);let n=0;
 const check=(v)=>{if(!v)throw Error("test failed "+n);n++};const rejects=x=>{try{makeHome(x);return false}catch{return true}};
 check(validHome(home,now));check(rejects({...base,consent:false}));check(rejects({...base,insideNepal:()=>false}));check(rejects({...base,insideNepal:undefined}));check(rejects({...base,location:{...gps,kind:"manual"}}));check(rejects({...base,location:{...gps,observedAt:now-120001}}));check(rejects({...base,location:{...gps,accuracyM:101}}));check(!validHome({...home,enabled:false},now));check(!validHome(home,now+91*86400000));check(!validHome({...home,confirmedAt:now+1},now));check(!validHome(null,now));
 const t={stationId:"1",segmentId:"test",stage:"danger",observedAt:now,level:8,distanceM:500};const a={targets:[t]},b={targets:[{...t,distanceM:800}]};let z=combineSelections(a,b);check(z.targets.length===1&&z.targets[0].matchedLocations.length===2&&z.targets[0].distanceM===500);check(combineSelections({targets:[]},b).targets[0].matchedLocations[0]==="home");check(combineSelections(null,null).allClear===false);check(combineSelections(a,{targets:[{...t,stage:"warning"}]}).state==="unverified");return n;
}
console.log(tests()+' home policy tests passed');
