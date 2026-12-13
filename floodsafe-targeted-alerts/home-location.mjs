/* Pure private-device location policy. No storage, network or dispatch. */
export function validHome(home,now){
 const num=Number.isFinite;
 return !!home&&home.schema===1&&home.enabled===true&&home.consent==="home-flood-alerts"&&num(now)&&num(home.lat)&&Math.abs(home.lat)<=90&&num(home.lon)&&Math.abs(home.lon)<=180&&num(home.accuracyM)&&home.accuracyM>=0&&home.accuracyM<=100&&num(home.confirmedAt)&&home.confirmedAt<=now&&now-home.confirmedAt<=90*86400000;
}
export function makeHome({location,consent,now,insideNepal}){
 if(consent!==true||!location||location.kind!=="gps"||!Number.isFinite(location.observedAt)||location.observedAt>now||now-location.observedAt>120000)throw Error("Explicit consent and fresh GPS required");
 const home={schema:1,enabled:true,consent:"home-flood-alerts",lat:location.lat,lon:location.lon,accuracyM:location.accuracyM,confirmedAt:now};
 if(!validHome(home,now)||typeof insideNepal!=="function"||insideNepal(home.lat,home.lon,home.accuracyM)!==true)throw Error("Home location not verified within Nepal");
 return home;
}
export function combineSelections(current,home){
 const targets=new Map();
 for(const [mode,s] of [["current",current],["home",home]]){
  for(const t of s?.targets??[]){
   const k=JSON.stringify([t.stationId,t.segmentId]),old=targets.get(k);
   if(!old){targets.set(k,{...t,matchedLocations:[mode]});continue}
   if(old.stage!==t.stage||old.observedAt!==t.observedAt||old.level!==t.level)return {state:"unverified",reason:"conflicting-location-results",targets:[],allClear:false};
   old.distanceM=Math.min(old.distanceM,t.distanceM);old.matchedLocations.push(mode);
  }
 }
 return {state:targets.size?"targeted-candidates":"incomplete-coverage",targets:[...targets.values()],allClear:false};
}
