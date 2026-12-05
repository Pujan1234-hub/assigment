import {readVerified} from './dhm.js';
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
export async function select(kind,{read=getJSON,dhmRead=readVerified,now=Date.now()}={}){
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
