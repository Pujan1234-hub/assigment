// FloodSafe station-only recovery Worker. Source: verified production commit 13692b3246ee902cfc73e2c73864b8028975359d.
// Existing DHM/BIPAD verification and thresholds unchanged.
// No credentials required. Deploy to a test workers.dev URL before switching DNS.
const modules = Object.create(null);
function load(name, init) {
  const module = {exports:{}};
  init(module, module.exports, (id) => {
    if (!Object.prototype.hasOwnProperty.call(modules,id)) throw new Error("Unknown module "+id);
    return modules[id];
  });
  modules[name] = module.exports;
  return module.exports;
}
const dhm = load('./floodsafe-dhm-stations', (module,exports,require)=>{
'use strict';
// Official DHM telemetry using the same public Socket.IO polling feed as hydrology.gov.np.
// No BIPAD mirror, generated gauge value, or invented timestamp is used.
const ENGINE='https://hydrology.gov.np/gss/socket.io/?EIO=3&transport=polling';
const num=x=>x===null||x===undefined||x===''||!Number.isFinite(Number(x))?null:Number(x);
const validGPS=(lat,lon)=>Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=26.1&&lat<=30.8&&lon>=79.8&&lon<=88.5;
function recent(time){
 if(!time)return null;
 const timestamp=Date.parse(String(time));
 if(!Number.isFinite(timestamp)||Date.now()-timestamp>2*3600000||timestamp>Date.now()+300000)return null;
 return new Date(timestamp).toISOString();
}
function readPacket(body,event){
 let position=0;
 while(position<body.length){
  const p=body.slice(position).match(/^(\d+):/);
  if(!p)break;
  const count=Number(p[1]);const start=position+p[0].length;
  if(!Number.isFinite(count)||count<1||count>1400000)break;
  const packet=body.slice(start,start+count);
  if(packet.startsWith('42[')){
   try{
    const message=JSON.parse(packet.slice(2));
    if(Array.isArray(message)&&message[0]===event&&Array.isArray(message[1]))return message[1];
   }catch{}
  }
  position=start+count;
 }
 throw Error('Expected DHM event packet not returned');
}
async function socketEvent(event){
 const controller=new AbortController(),tm=setTimeout(()=>controller.abort(),15000);
 try{
  const opened=await fetch(ENGINE+'&t='+Date.now(),{signal:controller.signal,cache:'no-store'});
  if(!opened.ok)throw Error('DHM handshake unavailable');
  const open=await opened.text();
  const sid=open.match(/"sid":"([A-Za-z0-9_-]+)"/)?.[1];
  if(!sid)throw Error('DHM socket session unavailable');
  const url=ENGINE+'&sid='+encodeURIComponent(sid);
  const payload='42'+JSON.stringify(['client_request',event]);
  const posted=await fetch(url+'&t='+Date.now(),{method:'POST',signal:controller.signal,cache:'no-store',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:payload.length+':'+payload});
  if(!posted.ok)throw Error('DHM request rejected');
  await posted.text();
  const received=await fetch(url+'&t='+Date.now(),{signal:controller.signal,cache:'no-store'});
  if(!received.ok)throw Error('DHM observation stream unavailable');
  const response=await received.text();
  if(response.length>1500000)throw Error('Unexpected DHM response size');
  return readPacket(response,event);
 }finally{clearTimeout(tm)}
}
function item(source,kind){
 if(!source||typeof source!=='object')return null;
 const name=String(source.name||'').trim(),lat=num(source.latitude),lon=num(source.longitude);
 if(!name||name.length>120||!validGPS(lat,lon))return null;
 const level=kind==='river'?source.waterLevel:source.latest_observation;
 const observedAt=recent(level?.datetime);
 if(!observedAt)return null;
 const val=kind==='river'?num(level?.value):
  num((source.averages||[]).find(x=>Number(x?.interval)===1)?.value);
 if(val===null||val<0||val>(kind==='river'?200:1500))return null;
 const totals={};
 if(kind==='rain'){
  for(const h of [1,3,6,12,24]){
   const v=num((source.averages||[]).find(x=>Number(x?.interval)===h)?.value);
   if(v!==null&&v>=0&&v<=1500)totals[h]=v;
  }
 }
 return {
  kind,id:String(source.id??''),seriesId:String(source.series_id??''),
  stationIndex:String(source.stationIndex??''),name,
  lat,lon,district:String(source.district||'').trim().slice(0,80),
  basin:String(source.basin||'').trim().slice(0,80),
  value:val,unit:kind==='river'?'m':'mm',
  observedAt,warning:num(source.warning_level),danger:num(source.danger_level),
  status:String(source.status||'').slice(0,75),
  trend:String(source.steady||'').slice(0,24),
  rainfallHours:kind==='rain'?totals:undefined,
  source:'DHM telemetry',sourceUrl:kind==='river'?'https://hydrology.gov.np/#/river_watch':'https://hydrology.gov.np/#/rainfall_watch'
 };
}
module.exports=async function(req,res){
 if(req.method!=='GET')return res.status(405).json({error:'GET only'});
 const kind=String(req.query.kind||'river');
 if(kind!=='river'&&kind!=='rain')return res.status(400).json({error:'Unknown kind'});
 res.setHeader('Cache-Control','public, s-maxage=65, stale-while-revalidate=20');
 res.setHeader('X-Content-Type-Options','nosniff');
 try{
  const rows=await socketEvent(kind==='river'?'river_test':'rainfall_watch');
  const filtered=rows.map(x=>item(x,kind)).filter(Boolean);
  const unique=new Map();
  for(const row of filtered){
   const key=row.id||row.name.toLowerCase(),old=unique.get(key);
   if(!old||old.observedAt<row.observedAt)unique.set(key,row)
  }
  const items=[...unique.values()].sort((a,b)=>b.observedAt.localeCompare(a.observedAt));
  res.status(200).json({kind,source:'Nepal DHM · official telemetry',status:items.length?'live':'unverified',
   checkedAt:new Date().toISOString(),items,verifiedCount:items.length,
   scannedStations:rows.length,observationFreshnessMinutes:120,
   note:'Recent station-specific original observations only. Absent or old gauge readings remain unverified.'});
 }catch(e){
  res.status(200).json({kind,source:'Nepal DHM · official telemetry',status:'unavailable',
   checkedAt:new Date().toISOString(),items:[],verifiedCount:0,
   error:'DHM telemetry temporarily unavailable; existing historic station positions remain visible but no stale values are classified as current.'});
 }
};
/* Shared server-side reader for the Advanced River explorer.
   The public endpoint and explorer use identical DHM timestamps and values. */
module.exports.readVerified=async function(kind){
 if(kind!=='river'&&kind!=='rain')throw Error('Unknown DHM source kind');
 const rows=await socketEvent(kind==='river'?'river_test':'rainfall_watch');
 return rows.map(x=>item(x,kind)).filter(Boolean);
};

});
modules['../api/floodsafe-dhm-stations']=dhm;
const preview=load('../lib/floodsafe-live-preview',(module,exports,require)=>{
'use strict';
const RAW='https://raw.githubusercontent.com/Pujan1234-hub/assigment/main/data/floodsafe-core.json';
const DISTRICTS='https://raw.githubusercontent.com/Pujan1234-hub/assigment/main/floodsafe-nepal/v24/nepal-districts.geojson';
const PORTAL='https://bipadportal.gov.np';
const FLOOD='https://flood-api.open-meteo.com/v1/flood';
const n=v=>(v===undefined||v===null||v===''||!Number.isFinite(Number(v)))?null:Number(v);
const nepal=(a,b)=>a!==null&&b!==null&&a>=26.1&&a<=30.8&&b>=79.8&&b<=88.5;
const field=(obj,keys)=>{for(const o of [obj,obj?.properties,obj?.fields,obj?.station,obj?.riverStation,obj?.river_station])if(o&&typeof o==='object')for(const k of keys){const v=o[k];if(v!==undefined&&v!==null&&String(v).trim()!=='')return v;}return null;};
const str=(o,k)=>String(field(o,k)??'').trim();
const lower=s=>String(s||'').toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g,' ').trim();
async function getJSON(url,timeout,max){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
 try{
  const r=await fetch(url,{signal:controller.signal,cache:'no-store',headers:{Accept:'application/json'}});
  if(!r.ok||Number(r.headers.get('content-length')||0)>max)throw Error('upstream unavailable');
  const text=await r.text();if(text.length>max)throw Error('oversized source');
  return JSON.parse(text);
 }finally{clearTimeout(timer)}
}
function coordinates(row){
 const pos=field(row,['_stationCoordinate','coordinates'])||row?.geometry?.coordinates||row?.point?.coordinates;
 if(Array.isArray(pos)&&pos.length>=2){
  let a=n(pos[0]),b=n(pos[1]);if(a!==null&&b!==null){
   const lat=a>=70?b:a,lon=a>=70?a:b;if(nepal(lat,lon))return[lat,lon];
  }
 }
 const lat=n(field(row,['lat','latitude','stationLatitude','station_latitude'])),lon=n(field(row,['lon','lng','longitude','stationLongitude','station_longitude']));
 return nepal(lat,lon)?[lat,lon]:null;
}
function parseTime(input){
 if(input===undefined||input===null||input==='')return null;
 if(typeof input==='number')return input<1e11?input*1000:input;
 if(/^\d{10,13}$/.test(String(input).trim())){const v=Number(String(input).trim());return v<1e11?v*1000:v;}
 const s=String(input).trim();
 const m=s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
 if(m&&!/(?:[zZ]|[+-]\d\d:?\d\d)$/.test(s))return Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+(m[6]||0))-345*60000;
 const t=Date.parse(s);return Number.isFinite(t)?t:null;
}
function metadata(r){
 const c=coordinates(r);if(!c)return null;
 const name=str(r,['stationName','station_name','name','title']);if(!name||name.length>140)return null;
 const idx=str(r,['stationIndex','station_index','stationSeriesId','station_series_id','id']);
 return {id:idx||lower(name)+'-'+c[0].toFixed(3),name,lat:c[0],lon:c[1],basin:str(r,['basinName','basin_name','basin']),district:str(r,['districtName','district_name','district']),warning:n(field(r,['warningLevel','warning_level','_lastWarningLevel'])),danger:n(field(r,['dangerLevel','danger_level','_lastDangerLevel'])),observed:null,level:null,measurementSource:null,status:'unverified'};
}
function lists(raw){
 if(Array.isArray(raw))return raw;
 for(const candidate of [raw?.results,raw?.data?.results,raw?.data,raw?.river_stations])if(Array.isArray(candidate))return candidate;
 return [];
}

const MAX_AGE=30*60000, FUTURE=5*60000;
const validTime=(t,now)=>Number.isFinite(t)&&now-t<=MAX_AGE&&t-now<=FUTURE;
const key=s=>lower(s.name)+'|'+s.lat.toFixed(4)+'|'+s.lon.toFixed(4);
function exactUnique(rows){const unique=new Map();for(const r of rows){const k=key(r),old=unique.get(k);if(!old||Date.parse(r.observed||r.observedAt||0)>Date.parse(old.observed||old.observedAt||0))unique.set(k,r)}return [...unique.values()];}
async function pages(path,read=getJSON){
 let url=PORTAL+'/api/v1/'+path,out=[],seen=new Set(),total=null;
 for(let page=0;url&&page<12;page++){
  if(seen.has(url))throw Error('BIPAD pagination repeated');seen.add(url);
  const j=await read(url,8000,3500000),part=lists(j);
  // BIPAD uses signed int64 max as an unknown-count sentinel and may
  // provide a next URL even for the final page. Never treat it as a count.
  if(total===null&&Number.isSafeInteger(j?.count)&&j.count>=0&&j.count<=100000)total=j.count;
  if(!part.length){if(total!==null&&out.length<total)throw Error('BIPAD incomplete');return out;}
  out.push(...part);
  if(!j?.next||j.next==='null'){if(total!==null&&out.length<total)throw Error('BIPAD incomplete');return out;}
  const u=new URL(j.next,url);if(u.origin!==PORTAL||!u.pathname.startsWith('/api/v1/'))throw Error('Unexpected BIPAD pagination');url=u.href;
 }
 throw Error('BIPAD pagination incomplete');
}
function observedRiver(r,now){
 const m=metadata(r);if(!m)return null;
 const t=parseTime(field(r,['waterLevelOn','water_level_on','measuredOn','measured_on','measurementTime','measurement_time','observationTime','observation_time','observedAt','observed_at','timestamp','_measurementTime']));
 const level=n(field(r,['waterLevel','water_level','_lastWaterLevel']));
 if(!validTime(t,now)||level===null||level<0||level>200)return null;
 const raw=field(r,['status','status_name','alertStatus','alert_status']);
 const reported=typeof raw==='string'?raw:'';
 return {...m,level,observed:new Date(t).toISOString(),status:'observed',measurementSource:'BIPAD official realtime',reportedStatus:reported};
}
function observedRain(r,now){
 const m=metadata(r);if(!m)return null;
 const t=parseTime(field(r,['rainfallOn','rainfall_on','measuredOn','measured_on','measurementTime','measurement_time','observationTime','observation_time','observedAt','observed_at','timestamp','datetime','dateTime']));
 if(!validTime(t,now))return null;
 const hours={};let warning=false,danger=false;
 const av=field(r,['averages']);if(Array.isArray(av))for(const x of av){const h=n(x?.interval),v=n(x?.value);if([1,3,6,12,24].includes(h)&&v!==null&&v>=0&&v<=1500){hours[h]=v;warning=warning||x?.status?.warning===true;danger=danger||x?.status?.danger===true;}}
 const v=hours[1]??n(field(r,['rainfall1Hr','rainfall1hr','rainfall_1hr']));
 if(v===null||v<0||v>1500)return null;hours[1]=v;
 return {...m,kind:'rain',value:v,unit:'mm',observedAt:new Date(t).toISOString(),rainfallHours:hours,status:danger?'danger':warning?'warning':'observed',source:'BIPAD official realtime',sourceUrl:PORTAL+'/realtime/'};
}
async function select(kind,{read=getJSON,dhmRead=require('../api/floodsafe-dhm-stations').readVerified,now=Date.now()}={}){
 const path=kind==='river'?'river-stations/?limit=500':'rain-stations/?limit=500';
 let primary=[],inventory=[],watchCount=null,watchStations=[],active='none',bipadStatus='unavailable',dhmStatus='not_needed';
 try{
  const watch=await pages(kind+'-stations/?latest=true&limit=-1',read);
  watchCount=watch.length;
  watchStations=watch.map(r=>{const m=metadata(r);if(!m)return null;const t=parseTime(field(r,kind==='river'?['waterLevelOn','water_level_on','measuredOn']:['measuredOn','rainfallOn','rainfall_on']));const value=kind==='river'?n(field(r,['waterLevel','water_level'])):n((field(r,['averages'])||[]).find?.(x=>Number(x?.interval)===1)?.value);return {...m,lastReportedValue:value,lastReportedAt:Number.isFinite(t)?new Date(t).toISOString():null,reportedStatus:String(field(r,['status'])||''),fresh:!!(kind==='river'?observedRiver(r,now):observedRain(r,now))}}).filter(Boolean);
  primary=exactUnique(watch.map(r=>kind==='river'?observedRiver(r,now):observedRain(r,now)).filter(Boolean));
  inventory=exactUnique(watch.map(metadata).filter(Boolean));
  try{const raw=await pages(path,read);inventory=exactUnique([...raw.map(metadata).filter(Boolean),...inventory]);}catch{}
  bipadStatus=primary.length?'active':'no_verified_observations';
 }catch{}
 if(primary.length)active='bipad';
 else{
  try{
   const raw=await dhmRead(kind);
   primary=exactUnique(raw.filter(r=>nepal(n(r.lat),n(r.lon))&&r.name&&validTime(Date.parse(r.observedAt),now)&&n(r.value)!==null&&r.value>=0&&r.value<=(kind==='river'?200:1500)).map(r=>kind==='river'?{id:String(r.seriesId||r.id||key(r)),name:r.name,lat:r.lat,lon:r.lon,district:r.district||'',basin:r.basin||'',warning:r.warning??null,danger:r.danger??null,level:r.value,observed:r.observedAt,status:'observed',measurementSource:'DHM official telemetry',reportedStatus:r.status||''}:{...r,source:'DHM official telemetry',kind:'rain',unit:'mm'}));
   dhmStatus=primary.length?'active':'no_verified_observations';if(primary.length)active='dhm';
  }catch{dhmStatus='unavailable';}
 }
 const source=active==='bipad'?'BIPAD primary verified realtime':active==='dhm'?'DHM fallback verified telemetry':'Official observations unavailable';
 const common={source,activeObservationSource:active,bipadStatus,dhmStatus,watchCount,watchStations,watchCountSource:watchCount===null?null:'BIPAD latest=true',checkedAt:new Date(now).toISOString(),observedCount:primary.length,measurementVerified:primary.length>0,sourceUpdated:primary.map(r=>r.observed||r.observedAt).filter(Boolean).sort().at(-1)||null,observationFreshnessMinutes:30};
 if(kind==='rain')return {...common,kind:'rain',status:primary.length?'live':'unavailable',items:primary,verifiedCount:primary.length,scannedStations:inventory.length};
 // Primary catalogue is actual BIPAD positions, not an old 283-row snapshot.
 // A catalogue-only station is retained as unknown, never a current measurement.
 if(active!=='bipad'){
  // Maintain visible BIPAD positions when available; if completely offline use
  // original station inventory as metadata only, not for live measurements.
  if(!inventory.length)try{inventory=exactUnique(lists(await read(RAW,9000,3500000)).map(metadata).filter(Boolean))}catch{}
 }
 const combined=new Map(inventory.map(x=>[key(x),x]));
 for(const x of primary)combined.set(key(x),x);
 const stations=[...combined.values()].sort((a,b)=>a.name.localeCompare(b.name));
 return {...common,kind:'stations',status:stations.length?'catalog_available':'unavailable',count:stations.length,catalogueCount:stations.length,bipadJoined:active==='bipad'?primary.length:0,dhmJoined:active==='dhm'?primary.length:0,stations};
}
module.exports=async(req,res)=>{
 if(req.method!=='GET')return res.status(405).json({error:'GET only'});
 const k=String(req.query.kind||'river');if(!['river','rain','stations'].includes(k))return res.status(400).json({error:'Unknown kind'});
 res.setHeader('Cache-Control','public, s-maxage=20, must-revalidate');res.setHeader('X-Content-Type-Options','nosniff');
 return res.status(200).json(await select(k==='rain'?'rain':'river'));
};
module.exports.select=select;

});
const details=load('./floodsafe-station-details',(module,exports,require)=>{
'use strict';
const RAW='https://raw.githubusercontent.com/Pujan1234-hub/assigment/main/data/floodsafe-core.json';
const DISTRICTS='https://raw.githubusercontent.com/Pujan1234-hub/assigment/main/floodsafe-nepal/v24/nepal-districts.geojson';
const BIPAD='https://bipadportal.gov.np/api/v1/river-stations/?latest=true&limit=2000';
const FLOOD='https://flood-api.open-meteo.com/v1/flood';
const n=v=>(v===undefined||v===null||v===''||!Number.isFinite(Number(v)))?null:Number(v);
const nepal=(a,b)=>a!==null&&b!==null&&a>=26.1&&a<=30.8&&b>=79.8&&b<=88.5;
const field=(obj,keys)=>{for(const o of [obj,obj?.properties,obj?.fields,obj?.station,obj?.riverStation,obj?.river_station])if(o&&typeof o==='object')for(const k of keys){const v=o[k];if(v!==undefined&&v!==null&&String(v).trim()!=='')return v;}return null;};
const str=(o,k)=>String(field(o,k)??'').trim();
const lower=s=>String(s||'').toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g,' ').trim();
async function getJSON(url,timeout,max){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
 try{
  const r=await fetch(url,{signal:controller.signal,cache:'no-store',headers:{Accept:'application/json'}});
  if(!r.ok||Number(r.headers.get('content-length')||0)>max)throw Error('upstream unavailable');
  const text=await r.text();if(text.length>max)throw Error('oversized source');
  return JSON.parse(text);
 }finally{clearTimeout(timer)}
}
function coordinates(row){
 const pos=field(row,['_stationCoordinate','coordinates'])||row?.geometry?.coordinates||row?.point?.coordinates;
 if(Array.isArray(pos)&&pos.length>=2){
  let a=n(pos[0]),b=n(pos[1]);if(a!==null&&b!==null){
   const lat=a>=70?b:a,lon=a>=70?a:b;if(nepal(lat,lon))return[lat,lon];
  }
 }
 const lat=n(field(row,['lat','latitude','stationLatitude','station_latitude'])),lon=n(field(row,['lon','lng','longitude','stationLongitude','station_longitude']));
 return nepal(lat,lon)?[lat,lon]:null;
}
function parseTime(input){
 if(input===undefined||input===null||input==='')return null;
 if(typeof input==='number')return input<1e11?input*1000:input;
 if(/^\d{10,13}$/.test(String(input).trim())){const v=Number(String(input).trim());return v<1e11?v*1000:v;}
 const s=String(input).trim();
 const m=s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
 if(m&&!/(?:[zZ]|[+-]\d\d:?\d\d)$/.test(s))return Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+(m[6]||0))-345*60000;
 const t=Date.parse(s);return Number.isFinite(t)?t:null;
}
function metadata(r){
 const c=coordinates(r);if(!c)return null;
 const name=str(r,['stationName','station_name','name','title']);if(!name||name.length>140)return null;
 const idx=str(r,['stationIndex','station_index','stationSeriesId','station_series_id','id']);
 return {id:idx||lower(name)+'-'+c[0].toFixed(3),name,lat:c[0],lon:c[1],basin:str(r,['basinName','basin_name','basin']),district:str(r,['districtName','district_name','district']),warning:n(field(r,['warningLevel','warning_level','_lastWarningLevel'])),danger:n(field(r,['dangerLevel','danger_level','_lastDangerLevel'])),observed:null,level:null,measurementSource:null,status:'unverified'};
}
function lists(raw){
 if(Array.isArray(raw))return raw;
 for(const candidate of [raw?.results,raw?.data?.results,raw?.data,raw?.river_stations])if(Array.isArray(candidate))return candidate;
 return [];
}
function joinFresh(stations,raw){
 const latest=new Map(),nameMap=new Map();
 for(const r of lists(raw)){
  const c=coordinates(r);
  const id=str(r,['stationIndex','station_index','stationSeriesId','station_series_id','id']);
  const name=str(r,['stationName','station_name','name','title']);
  const t=parseTime(field(r,['waterLevelOn','water_level_on','measuredOn','measured_on','measurementTime','measurement_time','observationTime','observation_time','observedAt','observed_at','timestamp','_measurementTime']));
  const level=n(field(r,['waterLevel','water_level','_lastWaterLevel']));
  if(t===null||Date.now()-t>2*3600000||Date.now()-t<(-5*60000)||level===null||level<(-100)||level>10000)continue;
  const entry={level,observed:new Date(t).toISOString(),name,coords:c};
  if(id)latest.set(id,entry);
  if(name&&c)nameMap.set(lower(name)+'|'+c[0].toFixed(2)+'|'+c[1].toFixed(2),entry);
 }
 for(const s of stations){
  const byId=latest.get(s.id);
  const consistent=byId&&(lower(byId.name)===lower(s.name)||byId.coords&&Math.abs(byId.coords[0]-s.lat)<0.006&&Math.abs(byId.coords[1]-s.lon)<0.006);
  const e=(consistent?byId:null)||nameMap.get(lower(s.name)+'|'+s.lat.toFixed(2)+'|'+s.lon.toFixed(2));
  if(!e)continue;
  // Only a uniquely matched timestamped original station observation is trusted.
  s.level=e.level;s.observed=e.observed;s.measurementSource='BIPAD/DHM original observation';s.status='observed';
 }
}
function pointInRing(lon,lat,ring){let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>lat)!==(b[1]>lat)&&lon<(b[0]-a[0])*(lat-a[1])/((b[1]-a[1])||1e-12)+a[0])inside=!inside;}return inside;}
function lookupDistrict(lat,lon,geo){
 for(const f of geo?.features||[]){
  const g=f.geometry;if(!g)continue;
  const polygons=g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[];
  if(polygons.some(r=>r.length&&pointInRing(lon,lat,r[0])&&!r.slice(1).some(h=>pointInRing(lon,lat,h))))
    return String(f.properties?.nameEn||'').trim();
 }
 return '';
}

async function stations(){
 try{
  // DHM is the primary observation feed. BIPAD is an outage fallback only.
  // Fetching BIPAD on every request while DHM is healthy both delays and
  // unnecessarily depends on the offline portal.
  const [snap,geo,dhm]=await Promise.allSettled([
    getJSON(RAW,10500,2600000),
    getJSON(DISTRICTS,6500,450000),
    require('./floodsafe-dhm-stations').readVerified('river')
  ]);
  if(snap.status!=='fulfilled')throw Error('catalog unavailable');
  const all=lists(snap.value).map(metadata).filter(Boolean);
  const unique=new Map();
  for(const row of all){const k=lower(row.name)+'|'+row.lat.toFixed(4)+'|'+row.lon.toFixed(4);if(!unique.has(k))unique.set(k,row)}
  const arr=[...unique.values()].sort((a,b)=>a.name.localeCompare(b.name));
  for(const s of arr){const district=geo.status==='fulfilled'?lookupDistrict(s.lat,s.lon,geo.value):'';s.district=district||(!/^\d+$/.test(s.district)?s.district:'');}
  // Match the same fresh DHM telemetry used by the original river map.
  // Series ID is preferred; coordinates + exact station name are a fallback.
  let dhmJoined=0;
  if(dhm.status==='fulfilled'){
   const gauges=dhm.value,used=new Set();
   for(const gauge of arr){
    if(gauge.status==='observed')continue;
    const possible=gauges.filter(r=>{
     const series=String(r.seriesId||'');
     if(series&&series===gauge.id)return true;
     const exact=lower(r.name)===lower(gauge.name);
     const meters=111000*Math.hypot(r.lat-gauge.lat,Math.cos(gauge.lat*Math.PI/180)*(r.lon-gauge.lon));
     return exact&&meters<=350;
    });
    if(possible.length!==1||used.has(possible[0]))continue;
    const row=possible[0];used.add(row);
    gauge.level=row.value;gauge.observed=row.observedAt;
    gauge.warning=row.warning??gauge.warning;gauge.danger=row.danger??gauge.danger;
    gauge.status='observed';gauge.measurementSource='DHM official telemetry';
    gauge.reportedStatus=row.status;dhmJoined++;
   }
  }
  // BIPAD is queried only when DHM has no usable current station readings.
  // Never let a BIPAD reading replace a verified DHM reading.
  let bipadJoined=0, backupStatus='not_needed';
  if(!dhmJoined){
    try {
      const fallback=await getJSON(BIPAD,6500,3500000);
      joinFresh(arr,fallback);
      bipadJoined=arr.filter(x=>x.status==='observed').length;
      backupStatus=bipadJoined?'active':'no_verified_observations';
    } catch {
      backupStatus='unavailable';
    }
  }
  const current=arr.filter(x=>x.status==='observed').length;
  const source=dhmJoined?'DHM primary verified telemetry':
    bipadJoined?'BIPAD fallback verified telemetry':'Official observations unavailable';
  return {
    kind:'stations',status:arr.length?'catalog_available':'unavailable',
    source,activeObservationSource:dhmJoined?'dhm':bipadJoined?'bipad':'none',
    dhmStatus:dhm.status==='fulfilled'?'available':'unavailable',
    bipadFallbackStatus:backupStatus,checkedAt:new Date().toISOString(),
    sourceUpdated:null,count:arr.length,observedCount:current,
    measurementVerified:!!current,dhmJoined,bipadJoined,
    note:'DHM is primary. BIPAD is used only when DHM observations cannot be verified. Offline or historical readings are never treated as live.',
    stations:arr
  };
 }catch(e){return {kind:'stations',status:'unavailable',checkedAt:new Date().toISOString(),count:0,observedCount:0,stations:[],note:'Station catalogue could not be loaded; no fake readings are displayed.'}}
}
async function model(lat,lon){
 const q=new URLSearchParams({latitude:String(lat),longitude:String(lon),daily:'river_discharge',forecast_days:'7',timezone:'GMT',models:'seamless_v4'});
 try{
  const d=await getJSON(FLOOD+'?'+q,9800,400000);
  const items=(d.daily?.time||[]).slice(0,7).map((date,i)=>({date:String(date),discharge:n(d.daily.river_discharge?.[i])})).filter(x=>/^\d{4}-\d\d-\d\d$/.test(x.date)&&x.discharge!==null&&x.discharge>=0);
  const point={lat:n(d.latitude),lon:n(d.longitude)};
  const km=point.lat!==null&&point.lon!==null?Math.round(111*Math.sqrt((lat-point.lat)**2+(Math.cos(lat*Math.PI/180)*(lon-point.lon))**2)):null;
  return {kind:'model',status:items.length?'available':'unavailable',source:'Copernicus GloFAS v4 via Open-Meteo',observed:false,officialWarning:false,unit:'m³/s',gridPoint:point,gridDistanceKm:km,updatedAt:new Date().toISOString(),items,note:'GloFAS is a MODEL on a ~5 km grid for the largest nearby river, not a measurement from this named station. It can select a different river and cannot replace warning/danger gauge levels.'};
 }catch(e){return {kind:'model',status:'unavailable',observed:false,officialWarning:false,items:[],source:'GloFAS v4',note:'No hydrological forecast available at this location. Do not infer safety.'}}
}
async function heroForecast(lat,lon){
 const base={latitude:lat.toFixed(4),longitude:lon.toFixed(4),forecast_days:'7',timezone:'auto'};
 const f=new URLSearchParams({...base,daily:'river_discharge',models:'seamless_v4'});
 const uk=lat>=49&&lat<=61&&lon>=-11&&lon<=3;
 const w=new URLSearchParams({...base,daily:'precipitation_sum,precipitation_probability_max'});
 const localWeather=uk?new URLSearchParams({...base,daily:'precipitation_sum,precipitation_probability_max',models:'ukmo_seamless'}):w;
 const [a,b,bFallback]=await Promise.allSettled([getJSON(FLOOD+'?'+f,9800,400000),
  getJSON('https://api.open-meteo.com/v1/forecast?'+localWeather,9800,400000),
  uk?getJSON('https://api.open-meteo.com/v1/forecast?'+w,9800,400000):Promise.resolve(null)]);
 let flow=null,rainfall=null,gridDistanceKm=null,rainSource='Open-Meteo weather forecast',rainDisagreement=false;
 if(a.status==='fulfilled'){
  const d=a.value,la=n(d.latitude),lo=n(d.longitude);
  if(la!==null&&lo!==null){
   gridDistanceKm=Math.sqrt(((la-lat)*111.1)**2+((lo-lon)*111.1*Math.cos(lat*Math.PI/180))**2);
   if(gridDistanceKm<=9)flow=(d.daily?.time||[]).slice(0,7).map((date,i)=>({date,value:n(d.daily?.river_discharge?.[i])})).filter(x=>/^\d{4}-\d\d-\d\d$/.test(x.date)&&x.value!==null&&x.value>=0);
  }
 }
 function dailyRain(d){
  if(!d||!Array.isArray(d.daily?.time))return null;
  const days=d.daily.time,mm=d.daily.precipitation_sum||[],prob=d.daily.precipitation_probability_max||[];
  const series=days.slice(0,7).map((date,i)=>({date:String(date),value:n(mm[i]),probability:n(prob[i])}))
   .filter(x=>/^\d{4}-\d\d-\d\d$/.test(x.date)&&x.value!==null&&x.value>=0)
   .map(x=>({...x,probability:x.probability===null?null:Math.min(100,Math.max(0,x.probability))}));
  return series.length>=5?series:null;
 }
 const primary=b.status==='fulfilled'?dailyRain(b.value):null;
 const fallback=bFallback.status==='fulfilled'?dailyRain(bFallback.value):null;
 if(primary){
  rainfall=[...primary];
  rainSource=uk?'UK Met Office (UKMO) forecast via Open-Meteo':'Open-Meteo weather forecast';
  // UKMO may stop at day 6. Retain the requested seven days with clearly
  // attributed Open-Meteo fallback days, never fabricate an unobserved value.
  if(uk&&fallback&&rainfall.length<7){
   const present=new Set(rainfall.map(x=>x.date));
   for(const x of fallback){if(!present.has(x.date)){rainfall.push({...x,source:'Open-Meteo multi-model'});present.add(x.date)}}
   rainfall.sort((a,b)=>a.date.localeCompare(b.date));
   rainfall=rainfall.slice(0,7);
   rainSource='UK Met Office (UKMO) + Open-Meteo fallback days';
  }
 }
 else if(fallback){rainfall=fallback;rainSource='Open-Meteo multi-model forecast'}
 if(primary&&fallback){
  const primaryTotal=primary.reduce((x,y)=>x+y.value,0),fallbackTotal=fallback.reduce((x,y)=>x+y.value,0);
  rainDisagreement=Math.abs(primaryTotal-fallbackTotal)>=3;
 }
 return {status:flow?.length||rainfall?.length?'available':'unavailable',selectedPoint:{lat,lon},
  flow,rainfall,gridDistanceKm,checkedAt:new Date().toISOString(),
  sources:{river:'Copernicus GloFAS model',rainfall:rainSource},rainDisagreement,
  note:'Forecasts only, and local models may differ: discharge m³/s, rain mm, gauge height m. A 0 mm prediction means zero predicted by the selected source, not a measured absence of rain. No verified named-station flow is implied.'};
}
module.exports=async(req,res)=>{
 if(String(req.query.preview||'')==='1')return require('../lib/floodsafe-live-preview')(req,res);
 if(req.method!=='GET')return res.status(405).json({error:'GET only'});
 const kind=String(req.query.kind||'');
 // Source updates must propagate promptly; do not serve a six-minute-old
 // emergency dashboard snapshot as though it were a current measurement.
 res.setHeader('Cache-Control',kind==='stations'?'public, s-maxage=20, must-revalidate':'public, s-maxage=360, stale-while-revalidate=180');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(kind==='stations')return res.status(200).json(await stations());
 if(kind==='hero'){
  const lat=n(req.query.lat),lon=n(req.query.lon);
  if(lat===null||lon===null||lat < -90||lat > 90||lon < -180||lon > 180)return res.status(400).json({error:'Invalid forecast coordinates'});
  return res.status(200).json(await heroForecast(lat,lon));
 }
 if(kind==='model'){
  const lat=n(req.query.lat),lon=n(req.query.lon);
  if(!nepal(lat,lon))return res.status(400).json({error:'Coordinates outside Nepal'});
  return res.status(200).json(await model(lat,lon));
 }
 return res.status(400).json({error:'Unknown query type'});
};
});

const routes = {
  '/api/floodsafe-dhm-stations': dhm,
  '/api/floodsafe-live-preview': preview,
  '/api/floodsafe-station-details': details
};
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const handler = routes[url.pathname];
    if (typeof handler !== 'function') return Response.json({error:'Unknown FloodSafe station endpoint'},{status:404});
    if (request.method !== 'GET') return Response.json({error:'GET only'},{status:405});
    const headers = new Headers({'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff'});
    let status = 200, result;
    const req = {method:request.method,query:Object.fromEntries(url.searchParams)};
    const res = {
      status(code){status=code;return this;},
      setHeader(key,value){headers.set(key,String(value));return this;},
      json(value){result=value;return this;}
    };
    try {
      await handler(req,res);
      if(result===undefined) throw new Error('No API result');
      // No stale-if-error cache for emergency measurements. Preserve original timestamps.
      headers.set('Cache-Control','no-store');
      return new Response(JSON.stringify(result),{status,headers});
    } catch {
      return Response.json({status:'unavailable',error:'Station service temporarily unavailable',checkedAt:new Date().toISOString()},{status:503,headers:{'Cache-Control':'no-store'}});
    }
  }
};
