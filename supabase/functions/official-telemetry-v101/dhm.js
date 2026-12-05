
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

export async function readVerified(kind){
 if(kind!=='river'&&kind!=='rain')throw Error('Unknown DHM source kind');
 const rows=await socketEvent(kind==='river'?'river_test':'rainfall_watch');
 return rows.map(x=>item(x,kind)).filter(Boolean);
}
