import {createHash} from 'node:crypto';
import {inspect} from './bipad-active-alerts.mjs';
import {evaluateSavedHome} from './targeting.mjs';
// Private in-memory server planner. No API, storage, push sender or public dispatch.
export function planCore(input,{inspect,hash,evaluateSavedHome}){
 const now=input.now,none=reason=>({mode:"shadow-only",dispatchEnabled:false,allClear:false,reason,candidates:[]});
 const fresh=(t,max)=>Number.isFinite(t)&&t<=now&&now-t<=max;
 const stamp=t=>typeof t==="string"&&/(?:Z|[+-]\d\d:\d\d)$/.test(t)?Date.parse(t):NaN;
 const key=s=>typeof s==="string"&&/^[a-zA-Z0-9_-]{1,128}$/.test(s);
 if(!Number.isFinite(now)||!fresh(input.officialFetchedAt,120000)||!fresh(input.feedReceivedAt,120000))return none("source-stale");
 if(!Array.isArray(input.recipients)||input.recipients.length>10000||!Array.isArray(input.approvedSegments)||input.approvedSegments.length>10000||typeof input.insideNepal!=="function")return none("invalid-private-input");
 const eventSet=inspect(input.officialPayload,now);
 if(eventSet.complete!==true)return none("official-source-incomplete");
 if(!eventSet.candidates.length)return none("no-active-official-review-candidates");
 const events=new Map(eventSet.candidates.map(e=>[e.id,e]));
 const segments=input.approvedSegments.filter(s=>{
  const event=events.get(s?.officialAlertId),reviewed=stamp(s?.reviewedAt),expiry=stamp(s?.expiresAt);
  return !!event&&s.reviewStatus==="approved"&&s.scope==="official-affected-segment"&&key(s.segmentId)&&s.officialStartedOn===event.startedOn&&s.officialExpireOn===event.expireOn&&s.officialPolygonSha256===hash(event.polygon)&&Number.isFinite(reviewed)&&reviewed>=stamp(event.startedOn)&&reviewed<=now&&Number.isFinite(expiry)&&expiry>now&&expiry<=stamp(event.expireOn);
 });
 if(!segments.length)return none("no-event-specific-approved-reaches");
 const byId=new Map(),bySubscription=new Map();
 for(const r of input.recipients){if(key(r?.recipientId))byId.set(r.recipientId,(byId.get(r.recipientId)||0)+1);if(typeof r?.subscriptionFingerprint==="string"&&/^[a-f0-9]{64}$/.test(r.subscriptionFingerprint))bySubscription.set(r.subscriptionFingerprint,(bySubscription.get(r.subscriptionFingerprint)||0)+1)}
 const candidates=[];
 for(const r of input.recipients){
  if(!key(r?.recipientId)||byId.get(r.recipientId)!==1||bySubscription.get(r.subscriptionFingerprint)!==1||r.backgroundOptIn!=="server-home-web-push-v1"||!fresh(r.backgroundConsentAt,90*86400000)||r.revoked!==false||r?.home?.confirmedAt>r.backgroundConsentAt)continue;
  const selection=evaluateSavedHome({now,health:input.health,rows:input.rows,segments,home:r.home,insideNepal:input.insideNepal});
  if(selection.state!=="targeted-candidates")continue;
  for(const t of selection.targets){const segment=segments.find(s=>String(s.stationId)===t.stationId&&s.segmentId===t.segmentId);if(!segment)continue;
   candidates.push({recipientId:r.recipientId,eventId:segment.officialAlertId,stationId:t.stationId,segmentId:t.segmentId,stage:t.stage,observedAt:t.observedAt,level:t.level});
  }
 }
 return {mode:"shadow-only",dispatchEnabled:false,allClear:false,reason:candidates.length?"review-candidates-only":"no-eligible-recipient",candidates};
}
export function polygonFingerprint(polygon){return createHash('sha256').update(JSON.stringify(polygon)).digest('hex')}
export function planRecipients(input){return planCore(input,{inspect,hash:polygonFingerprint,evaluateSavedHome})}
