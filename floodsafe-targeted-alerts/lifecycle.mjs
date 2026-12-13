/* Shadow-only; no dispatch or audio playback. */
export function advance(previous,input){
 const now=input.now;if(!Number.isFinite(now)||now<0)throw Error("Invalid clock");
 const old=previous||{lastAt:0,activeUntil:0,events:{}};
 const state=JSON.parse(JSON.stringify(old)),actions=[];
 const stop=reason=>{if(state.activeUntil){state.activeUntil=0;actions.push({type:"stop-audio-candidate",reason})}};
 if(now<old.lastAt){stop("clock-regressed");return {state,actions}}
 state.lastAt=now;
 if(state.activeUntil&&now>=state.activeUntil)stop("30-second-limit");
 if(input.stop===true){stop("manual-stop");return {state,actions}}
 if(!input.selection||input.selection.state==="unverified"){stop("verification-unavailable");for(const e of Object.values(state.events))e.verification="unavailable";return {state,actions}}
 const list=Array.isArray(input.selection.targets)?input.selection.targets:[],accepted=new Set();let demand=false,currentDanger=false;
 for(const t of list){
  if(!/^[1-9]\d*$/.test(String(t.stationId))||typeof t.segmentId!=="string"||!t.segmentId||t.segmentId.length>128||!["danger","warning"].includes(t.stage)||!Number.isFinite(t.level)||!Number.isFinite(t.distanceM)||t.distanceM<0||t.distanceM>2000||!Number.isFinite(t.observedAt)||t.observedAt>now||now-t.observedAt>1200000)continue;
  const key=JSON.stringify([String(t.stationId),t.segmentId]);if(accepted.has(key))continue;
  let e=state.events[key];if(e&&t.observedAt<e.observedAt)continue;
  accepted.add(key);if(t.stage==="danger")currentDanger=true;
  if(e&&t.observedAt===e.observedAt){if(e.stage!=="ended")e.verification="current";continue}
  const freshEpisode=!e||e.stage==='ended',signal=freshEpisode||(t.stage==="danger"&&(!e.dangerSeen||t.level>e.peakDangerLevel));
  if(freshEpisode)e={stationId:String(t.stationId),segmentId:t.segmentId,dangerSeen:false,peakDangerLevel:null};
  e.observedAt=t.observedAt;e.level=t.level;e.verification="current";
  if(t.stage==="danger"){
   e.stage="danger";e.dangerSeen=true;e.peakDangerLevel=e.peakDangerLevel===null?t.level:Math.max(e.peakDangerLevel,t.level);
   if(signal){actions.push({type:"danger-candidate",stationId:e.stationId,segmentId:e.segmentId});demand=true}
  }else{
   e.stage=e.dangerSeen?"danger":"warning";
   if(freshEpisode)actions.push({type:"warning-candidate",stationId:e.stationId,segmentId:e.segmentId});
  }
  state.events[key]=e;
 }
 for(const [k,e] of Object.entries(state.events))if(!accepted.has(k))e.verification="unavailable";
 if(!currentDanger)stop("no-current-danger-target");
 if(demand&&!state.activeUntil){state.activeUntil=now+30000;actions.push({type:"start-audio-candidate",durationMs:30000,deadline:state.activeUntil})}
 // No All Clear is generated from missing, downgraded or stale readings.
 return {state,actions};
}
