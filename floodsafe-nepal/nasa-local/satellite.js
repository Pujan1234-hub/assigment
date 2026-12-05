(()=>{
'use strict';
const $=id=>document.getElementById(id);
const bounds=[[25.72,79.35],[31.12,88.95]];
const EXPOSURE_URL='https://gis.earthdata.nasa.gov/portal/rest/services/Landslides/LHASA_Exposure/MapServer/export';
const nepal=[[26.25,80],[30.46,88.4]];
const todayOffset=n=>new Date(Date.now()-n*86400000).toISOString().slice(0,10);
let map,regionLayers,mask,group,kind='rain',rainDate='',rainLayer,landslideLayer,chosen=null;
const byName=new Map();
const towns=new Map();
let selectedTown=null;
function badge(id,msg,ok){const el=$(id);el.textContent=msg;el.className='status'+(ok?' ok':' bad')}
function create(){
 if(!window.L){$('satMap').textContent='Map library unavailable. Check your internet connection and tap Reload, or open NASA Worldview.';badge('satHealthRain','Imagery unavailable',false);badge('satHealthLand','Imagery unavailable',false);return false;}
 map=L.map('satMap',{maxBounds:bounds,maxBoundsViscosity:1,minZoom:6,zoomSnap:.25});
 map.fitBounds(nepal,{padding:[6,6]});
 L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',{maxZoom:15,attribution:'Tiles © Esri'}).addTo(map);
 for(const [name,z]of [['nasaPane',390],['clipPane',420],['districtPane',440]]){
  map.createPane(name);map.getPane(name).style.zIndex=z;
 }
 map.getPane('clipPane').style.pointerEvents='none';
 $('satMap').querySelector('.satMapLoading')?.remove();
 for(let days=1;days<=12;days++){
  const option=document.createElement('option');option.value=todayOffset(days);option.textContent=option.value;$('satDate').appendChild(option);
 }
 rainDate=$('satDate').value;
 drawNASA();return true;
}
const Land=window.L?L.TileLayer.extend({getTileUrl:function(coords){
 const z=coords.z,s=this.getTileSize(),nw=map.unproject([coords.x*s.x,coords.y*s.y],z),se=map.unproject([(coords.x+1)*s.x,(coords.y+1)*s.y],z);
 const a=L.CRS.EPSG3857.project(nw),b=L.CRS.EPSG3857.project(se);
 return EXPOSURE_URL+'?'+new URLSearchParams({
  bbox:[a.x,b.y,b.x,a.y].map(x=>x.toFixed(2)).join(','),
  bboxSR:'3857',imageSR:'3857',size:'256,256',format:'png32',transparent:'true',
  layers:'show:0',f:'image'
 });
}}):null;
function drawNASA(){
 if(rainLayer)map.removeLayer(rainLayer);
 if(landslideLayer)map.removeLayer(landslideLayer);
 rainLayer=L.tileLayer.wms('https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi',{
  pane:'nasaPane',layers:'IMERG_Precipitation_Rate',version:'1.1.1',format:'image/png',transparent:true,
  time:rainDate,opacity:.88,maxZoom:15,bounds:bounds,
  attribution:'NASA GPM · Earthdata GIBS'
 });
 landslideLayer=new Land('',{pane:'nasaPane',opacity:.86,maxZoom:15,bounds:bounds,attribution:'NASA LHASA exposure'});
 const layer=kind==='rain'?rainLayer:landslideLayer;
 const activeKind=kind, healthId=activeKind==='rain'?'satHealthRain':'satHealthLand';
 let errors=0,loaded=0;
 badge(healthId,'Checking image tiles',false);
 layer.on('tileload',()=>{loaded++;if(activeKind===kind)badge(healthId,activeKind==='rain'?'NASA tiles loaded · rainfall visibility unverified':'NASA tiles loaded · severity unverified',true)});
 layer.on('tileerror',()=>{errors++;if(activeKind===kind&&errors>=4)badge(healthId,loaded?'Some image tiles unavailable':'Image layer unavailable',false)});
 layer.addTo(map);updateHelp();
}
function updateHelp(){
 $('satMapSource').textContent=kind==='rain'?'NASA GPM satellite rainfall':'NASA LHASA exposure map';
 $('satDateRow').hidden=kind!=='rain';$('satKey').hidden=kind!=='rain';$('satLandslideKey').hidden=true; // No validated hazard-category rendering in the pink LHASA footprint.
 $('satGuideTitle').textContent=kind==='rain'?'Satellite rainfall':'Landslide exposure';
 $('satGuideText').textContent=kind==='rain'
 ?'Colors show satellite-estimated rainfall intensity. A clear map can mean missing imagery or no visible rain; try another date.'
 :'This NASA LHASA source draws pink exposure polygons with a single map style. Pink does not indicate a verified district hazard severity, rainfall amount, or landslide probability.';
 if(!chosen)$('satSelectedMeta').textContent=kind==='rain'?'NASA rainfall date: '+rainDate+' (UTC)':'NASA LHASA exposure source · hazard level and publication date unverified';
 const notice=$('satDataNotice');
 if(notice){notice.textContent=kind==='rain'?'Rainfall: colored patches show NASA satellite estimates; a blank map does not confirm zero rain.':
   'Landslide: pink areas are NASA LHASA exposure polygons, not a verified local severity grade. Grey masked space is outside Nepal.';}
}
function switchLayer(next){
 if(kind===next)return;kind=next;
 for(const [id,layer]of [['satRain','rain'],['satLandslide','landslide']]){
  const active=layer===kind;$(id).classList.toggle('selected',active);$(id).setAttribute('aria-pressed',String(active));
 }
 drawNASA();if(chosen)selectDistrict(chosen.feature.properties.nameEn,false,selectedTown);
}
function rings(points){return points.map(p=>[p[1],p[0]])}
function setup(data){
 const holes=[];
 for(const f of data.features){
  const g=f.geometry;
  if(g?.type==='Polygon')holes.push(rings(g.coordinates[0]));
  else if(g?.type==='MultiPolygon')for(const p of g.coordinates)holes.push(rings(p[0]));
 }
 const outer=[[24.8,78.8],[31.8,78.8],[31.8,89.7],[24.8,89.7]];
 mask=L.polygon([outer,...holes],{pane:'clipPane',fillRule:'evenodd',fillColor:'#eff3f2',fillOpacity:1,stroke:false,interactive:false}).addTo(map);
 regionLayers=L.geoJSON(data,{pane:'districtPane',style:()=>({color:'#208eae',weight:.9,fillOpacity:.02,fillColor:'#1c90a9'}),onEachFeature:(f,layer)=>{
  const name=String(f.properties?.nameEn||'');
  byName.set(name.toLowerCase(),layer);
  layer.bindTooltip(name,{sticky:true,className:'satDistrictTooltip'});
  layer.on('click',()=>selectDistrict(name));
  layer.on('mouseover',()=>{if(chosen!==layer)layer.setStyle({weight:2,fillOpacity:.10})});
  layer.on('mouseout',()=>{if(chosen!==layer)regionLayers.resetStyle(layer)});
 }}).addTo(map);
 const names=[...byName.keys()].map(k=>byName.get(k).feature.properties.nameEn).sort((a,b)=>a.localeCompare(b));
 const sel=$('satDistrict');
 for(const name of names){const o=document.createElement('option');o.value=name;o.textContent=name;sel.appendChild(o)}
 $('satSelectedTitle').textContent='Nepal · '+names.length+' districts';
}
function suggestions(q){
 const list=$('satSuggestions'),term=String(q||'').toLowerCase();
 const cities=term?[...towns.values()].filter(t=>(t.name+' '+t.district).toLowerCase().includes(term)).slice(0,10):[];
 const districts=[...byName.keys()].filter(k=>!term||k.includes(term)).slice(0,10);
 list.replaceChildren();
 for(const town of cities){
  const btn=document.createElement('button');btn.type='button';btn.className='satSuggestion';
  btn.textContent='📍 '+town.name+' · '+town.district+' (town)';
  btn.addEventListener('click',()=>selectTown(town));list.appendChild(btn);
 }
 for(const key of districts){
  const name=byName.get(key).feature.properties.nameEn;
  const btn=document.createElement('button');btn.type='button';btn.className='satSuggestion';
  btn.textContent='📍 '+name+' (district)';
  btn.addEventListener('click',()=>selectDistrict(name));list.appendChild(btn);
 }
 list.hidden=!list.children.length;
}
function selectTown(town){
 if(!town||!byName.has(String(town.district).toLowerCase()))return;
 selectDistrict(town.district,true,town);
}
function selectDistrict(name,zoom=true,town=null){
 const layer=byName.get(String(name).toLowerCase());if(!layer)return;
 if(chosen)regionLayers.resetStyle(chosen);
 selectedTown=town;
 chosen=layer;layer.setStyle({weight:3,color:'#bd8c4a',fillColor:'#d1a45a',fillOpacity:.18});layer.bringToFront();
 $('satDistrict').value=name;$('satDistrictSearch').value=town?town.name:name;$('satSuggestions').hidden=true;
 if(zoom){
  if(town)map.setView([town.lat,town.lon],10);
  else map.fitBounds(layer.getBounds(),{padding:[30,30],maxZoom:10});
 }
 $('satSelectedTitle').textContent=town?town.name+' · '+name:name+' District';
 $('satSelectedDetails').textContent=town
  ?'This town is in '+name+' district. The satellite map shows the district; forecast values use the town coordinates.'
  :'Explore NASA imagery for this district. These colors are not measured river levels or official alerts.';
 $('satSelectedMeta').textContent=kind==='rain'?'Rainfall image date requested: '+rainDate:'Landslide exposure layer · district hazard score unavailable';
 if(zoom)fetchDistrictForecast(town?town.name:name,layer,town);
}
// District details use existing forecast-model feeds, never infer rainfall or a
// landslide score from satellite imagery colours or its unclassified polygon.
let districtForecastRequest=0,districtForecastAbort=null;
const districtForecastPoints=new Map();
function detailText(id,text){const el=$(id);if(el)el.textContent=text;}
function detailValue(x,digits=1){return x===null||x===undefined||!Number.isFinite(Number(x))?'—':Number(x).toFixed(digits);}
function clearDistrictForecast(){
 districtForecastRequest++;
 if(districtForecastAbort){districtForecastAbort.abort();districtForecastAbort=null;}
 $('satForecastGrid').hidden=true;
 detailText('satForecastTitle','Choose a district for forecast details');
 detailText('satForecastExplainer','Select a district to view forecast-model values for its representative point, not district-wide measurements.');
 detailText('satForecastStatus','Select a district to see real forecast values.');
 detailText('satForecastToday','—');detailText('satForecast48','—');detailText('satForecast7','—');detailText('satForecastFlow','—');
}
async function fetchDistrictForecast(name,layer,town=null){
 const request=++districtForecastRequest;
 if(districtForecastAbort)districtForecastAbort.abort();
 const controller=new AbortController();districtForecastAbort=controller;
 $('satForecastGrid').hidden=true;
 detailText('satForecastTitle',name+' · model forecast details');
 detailText('satForecastExplainer',town?'Model forecast for the selected town point, not the whole district.':'Model forecast for one point in the district, not the whole district.');
 detailText('satForecastStatus','Checking independent weather and river-flow forecasts…');
 const saved=districtForecastPoints.get(name.toLowerCase());
 const center=layer.getBounds().getCenter();
 const lat=town?town.lat:saved?saved[0]:center.lat,lon=town?town.lon:saved?saved[1]:center.lng;
 const timer=setTimeout(()=>controller.abort(),18000);
 try{
  const base='latitude='+encodeURIComponent(lat.toFixed(5))+'&longitude='+encodeURIComponent(lon.toFixed(5))+'&forecast_days=7';
  const [weather,flow]=await Promise.allSettled([
    fetch('https://api.open-meteo.com/v1/forecast?'+base+'&daily=precipitation_sum&timezone=Asia%2FKathmandu',{signal:controller.signal,cache:'no-store'}).then(r=>{if(!r.ok)throw Error('weather unavailable');return r.json()}),
    fetch('https://flood-api.open-meteo.com/v1/flood?'+base+'&daily=river_discharge&models=seamless_v4',{signal:controller.signal,cache:'no-store'}).then(r=>{if(!r.ok)throw Error('river model unavailable');return r.json()})
  ]);
  const valid=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
  const rawRain=weather.status==='fulfilled'?weather.value.daily?.precipitation_sum:null;
  const rawFlow=flow.status==='fulfilled'?flow.value.daily?.river_discharge:null;
  const rainfall=Array.isArray(rawRain)&&rawRain.length>=7&&rawRain.slice(0,7).every(valid)?rawRain.slice(0,7):null;
  const series=Array.isArray(rawFlow)&&rawFlow.length>=7&&rawFlow.slice(0,7).every(valid)?rawFlow.slice(0,7):null;
  const flowGrid=flow.status==='fulfilled'?flow.value:null;
  const km=flowGrid&&Number.isFinite(flowGrid.latitude)&&Number.isFinite(flowGrid.longitude)?111.1*Math.hypot(flowGrid.latitude-lat,(flowGrid.longitude-lon)*Math.cos(lat*Math.PI/180)):null;
  const d={checkedAt:new Date().toISOString(),
    rain:rainfall?{available:true,daily:rainfall.map(rainMm=>({rainMm})),next48Hours:rainfall[0]+rainfall[1]}:null,
    model:series?{available:true,peak:Math.max(...series),modelPoint:{distanceKm:km}}:null};
  if(request!==districtForecastRequest)return;
  const rain=d.rain?.available?d.rain:null,mod=d.model?.available?d.model:null;
  if(!rain&&!mod){detailText('satForecastStatus','Forecast source temporarily unavailable for this district. No numerical value can be confirmed.');return;}
  const daily=Array.isArray(rain?.daily)?rain.daily.filter(row=>Number.isFinite(Number(row?.rainMm))&&Number(row.rainMm)>=0):[];
  const total7=daily.length?daily.slice(0,7).reduce((sum,row)=>sum+Number(row.rainMm),0):null;
  detailText('satForecastToday',detailValue(daily[0]?.rainMm)+(daily.length?' mm':''));
  detailText('satForecast48',detailValue(rain?.next48Hours)+(rain?' mm':''));
  detailText('satForecast7',detailValue(total7)+(total7!==null?' mm':''));
  const gridKm=mod?.modelPoint?.distanceKm;
  const gridLocal=Boolean(mod&&typeof gridKm==='number'&&Number.isFinite(gridKm)&&gridKm<=9);
  detailText('satForecastFlow',gridLocal?detailValue(mod.peak)+' m³/s':'—');
  $('satForecastGrid').hidden=false;
  let checked='';try{checked=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kathmandu',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(d.checkedAt))+' NPT';}catch{}
  detailText('satForecastStatus',(rain&&mod?'Forecast models updated': 'Partial forecast data')+(checked?' · checked '+checked:'')+'.');
  const grid=mod?.modelPoint?.distanceKm;
  detailText('satForecastSource','Sources: '+(rain?'Open-Meteo weather forecast':'rainfall unavailable')+'; '+(mod?'Copernicus GloFAS model':'river flow unavailable')+'. Forecast point: '+lat.toFixed(3)+'°N, '+lon.toFixed(3)+'°E.'+(typeof grid==='number'&&Number.isFinite(grid)?' River grid distance '+grid.toFixed(1)+' km.':'')+(mod&&!gridLocal?' River-grid value hidden because the point is too far away or unverified.':'')+' Model estimates, not official warnings or gauge readings.');

 }catch(error){
  if(request===districtForecastRequest && error?.name!=='AbortError')detailText('satForecastStatus','Unable to retrieve fresh model forecasts. No values shown; retry by selecting this district again.');
 }finally{clearTimeout(timer);if(districtForecastAbort===controller)districtForecastAbort=null;}
}

function reset(){
 clearDistrictForecast();
 if(chosen){regionLayers.resetStyle(chosen);chosen=null}
 selectedTown=null;
 $('satDistrict').value='';$('satDistrictSearch').value='';$('satSuggestions').hidden=true;
 for(const o of $('satDistrict').options)o.hidden=false;
 map.fitBounds(nepal,{padding:[5,5]});
 $('satSelectedTitle').textContent='Nepal · 77 districts';
 $('satSelectedDetails').textContent='Tap a district boundary or choose a district above to explore its satellite imagery.';
 updateHelp();
}
function health(){
 $('satDateNote').textContent='Date requested from NASA GIBS (UTC). Tile load alone does not prove rainfall is visible.';
 // Do not depend on the unavailable PJBUILTS health endpoint. Image-layer
 // events report transport availability only; they never certify a hazard.
}
function listeners(){
 $('satRain').addEventListener('click',()=>switchLayer('rain'));
 $('satLandslide').addEventListener('click',()=>switchLayer('landslide'));
 $('satDate').addEventListener('change',e=>{rainDate=e.target.value;if(kind==='rain')drawNASA();if(chosen)selectDistrict(chosen.feature.properties.nameEn,false,selectedTown)});
 $('satDistrict').addEventListener('change',e=>e.target.value?selectDistrict(e.target.value):reset());
 $('satReset').addEventListener('click',reset);
 $('satDistrictSearch').addEventListener('input',e=>suggestions(e.target.value.trim()));
 $('satDistrictSearch').addEventListener('focus',e=>suggestions(e.target.value.trim()));
 document.addEventListener('click',e=>{if(!e.target.closest('.satDistrictControls')&&!e.target.closest('#satSuggestions'))$('satSuggestions').hidden=true});
 $('satDistrictSearch').addEventListener('keydown',e=>{
  if(e.key==='Enter'){
   const q=e.target.value.trim().toLowerCase();
   const city=q?[...towns.values()].find(t=>t.name.toLowerCase().includes(q)):null;
   const target=[...byName.keys()].find(k=>k.includes(q)&&q);
   if(city)selectTown(city);else if(target)selectDistrict(byName.get(target).feature.properties.nameEn);
  }
 });
}
async function boot(){
 if(!create())return;listeners();
 try{
  const r=await fetch('./nepal-districts.geojson',{cache:'force-cache'});
  if(!r.ok)throw Error('boundaries unavailable');
  const j=await r.json();
  if(j.features?.length!==77)throw Error('district inventory incomplete');
  setup(j);
  fetch('./nepal-locations.json?v=20261028-dharan1',{cache:'force-cache'}).then(res=>res.ok?res.json():null).then(loc=>{
    for(const p of loc?.districts||[])if(Number.isFinite(p.lat)&&Number.isFinite(p.lon))districtForecastPoints.set(p.name.toLowerCase(),[p.lat,p.lon]);
    for(const p of loc?.cities||[])if(Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&byName.has(String(p.district).toLowerCase()))towns.set(p.name.toLowerCase(),p);
   }).catch(()=>{});
 }catch{$('satSelectedTitle').textContent='District boundaries unavailable';$('satSelectedDetails').textContent='Reload the map to restore Nepal district boundaries.'}
 health();
}
boot();
})();