/* Shadow only. No delivery. */
export function clearance(previous,{health,rows,notices,verifyOfficialNotice,now}){
 const state=JSON.parse(JSON.stringify(previous||{events:{},activeUntil:0,lastAt:0})),actions=[];
 const num=Number.isFinite,ts=v=>typeof v==="string"&&/(?:Z|[+-]\d\d:\d\d)$/.test(v)?Date.parse(v):NaN;
 if(!num(now)||now<state.lastAt||health?.ok!==true||health.version!=="0.6.2"||!num(health.age_ms)||health.age_ms<0||health.age_ms>120000||!Array.isArray(rows)||!Array.isArray(notices)||typeof verifyOfficialNotice!=="function")return {state,actions};
 for(const e of Object.values(state.events)){
  if(e.stage!=="danger"||!num(e.observedAt))continue;
  const matches=rows.filter(r=>String(r?.stationSeriesId)===e.stationId);
  if(matches.length!==1)continue;
  const r=matches[0],t=ts(r.waterLevelOn),level=r.waterLevel,w=r.warningLevel,d=r.dangerLevel;
  if(!num(t)||t<=e.observedAt||t>now||now-t>1200000||r.observationVerified!==true||r.riskVerified!==true||r.observationFreshness!=="FRESH"||r.riskConflict===true||r.potentialDanger===true||!num(level)||!num(w)||!num(d)||w>=d||level>=w||!["NORMAL","BELOW WARNING","BELOW WARNING LEVEL"].includes(String(r.status).trim().toUpperCase().replace(/_/g," ")))continue;
  const applicable=notices.filter(n=>n?.stationId===e.stationId&&n.segmentId===e.segmentId);
  if(applicable.length!==1)continue;
  const n=applicable[0],issued=ts(n.issuedAt),expires=ts(n.expiresAt);
  if(n.kind!=="official-end-of-danger"||typeof n.noticeId!=="string"||!n.noticeId||n.noticeId.length>128||!num(issued)||issued<=e.observedAt||issued>now||now-issued>1200000||!num(expires)||expires<=now||t<issued||typeof n.sourceUrl!=="string"||!/^https:\/\/(?:www\.)?(?:dhm\.gov\.np|bipadportal\.gov\.np)(?:\/|$)/i.test(n.sourceUrl))continue;
  // The adapter must authenticate exact event-specific content independently; no user-supplied flags.
  let verified=false;try{verified=verifyOfficialNotice(n)===true}catch{}
  if(!verified)continue;
  e.stage="ended";e.verification="official-clearance";e.observedAt=t;e.clearanceNoticeId=n.noticeId;e.endedAt=now;
  actions.push({type:"official-clearance-candidate",stationId:e.stationId,segmentId:e.segmentId,noticeId:n.noticeId,observedAt:t});
 }
 if(actions.length&&state.activeUntil&&!Object.values(state.events).some(e=>e.stage==="danger")){state.activeUntil=0;actions.push({type:"stop-audio-candidate",reason:"verified-end-of-danger"})}
 return {state,actions};
}
