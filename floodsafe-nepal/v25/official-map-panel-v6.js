(()=>{'use strict';
if(window.__fsOfficialMapPanelV6)return;window.__fsOfficialMapPanelV6=true;window.__fsMapSidePanelV5=true;
const CURRENT_MS=10*60*1000,esc=s=>String(s??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const lang=()=>window.FloodSafe?.state?.lang||'ne',tr=(ne,en)=>lang()==='en'?en:ne,num=v=>{if(v===null||v===undefined||v===''||typeof v==='boolean')return null;const n=Number(v);return Number.isFinite(n)?n:null};
const age=t=>{const x=+new Date(t||0);if(!x)return Infinity;return Math.max(0,Date.now()-x)},ageText=t=>{const a=age(t);if(!Number.isFinite(a))return'—';const m=Math.floor(a/60000);if(m<1)return tr('अहिले','now');if(m<60)return `${m}m`;const h=Math.floor(m/60);if(h<48)return `${h}h`;return `${Math.floor(h/24)}d`};
const fmt=(v,u='')=>{const n=num(v);return n===null?'—':`${n.toFixed(3).replace(/0+$/,'').replace(/\.$/,'')}${u}`};
const time=t=>{if(!t)return'—';try{return new Intl.DateTimeFormat(lang()==='en'?'en-GB':'ne-NP',{timeZone:'Asia/Kathmandu',year:'numeric',month:'short',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date(t))+' NPT'}catch{return String(t)}};
function thresholdConflict(g){const w=num(g?.warning),d=num(g?.danger);return w!==null&&d!==null&&d<=w}
function status(g){if(!g||thresholdConflict(g))return'unknown';if(age(g.time)>CURRENT_MS||Date.parse(g.time)>Date.now()+300000)return'unknown';const l=num(g.level),w=num(g.warning),d=num(g.danger),r=String(g.status||g.rawStatus||'').toLowerCase();if(l!==null&&d!==null&&d>0&&l>=d||/danger|red/.test(r))return'danger';if(l!==null&&w!==null&&w>0&&l>=w||/warning|orange/.test(r))return'warning';if(/watch|alert|yellow|rising/.test(r))return'watch';return l!==null?'normal':'unknown'}
const color=s=>({danger:'#ef2b2d',warning:'#f97316',watch:'#eab308',normal:'#168BFF',unknown:'#64748b'}[s]||'#64748b');

function ensure(){let p=document.getElementById('fsNativeStationSheet');if(p)return p;
 const style=document.createElement('style');style.textContent=`
 #fsNativeStationSheet{position:fixed;inset:auto 0 0!important;margin:0 auto!important;width:min(100%,650px);max-width:100%;max-height:min(78dvh,650px);overflow:auto;overscroll-behavior:contain;box-sizing:border-box;background:#fffaf1;color:#1c3148;border:1px solid #e2caa5;border-radius:25px 25px 0 0;padding:12px 18px max(23px,env(safe-area-inset-bottom));font-family:system-ui,sans-serif;box-shadow:0 -12px 48px #0003;scrollbar-width:none;text-align:left}
 #fsNativeStationSheet::backdrop{background:rgba(0,0,0,.53)}
 #fsNativeStationSheet .grab{height:5px;width:44px;background:#d0c2ae;border-radius:6px;margin:0 auto 18px}
 #fsNativeStationSheet h2{font-size:22px;line-height:1.25;margin:6px 0 14px;color:#1c3148;overflow-wrap:anywhere}
 #fsNativeStationSheet .eyebrow{font-size:12px;font-weight:700;color:#b07e36}
 #fsNativeStationSheet .sheetBadge{display:inline-block;font-size:13px;font-weight:700;border:1px solid currentColor;background:#fff;border-radius:14px;padding:8px 13px;margin-bottom:12px}
 #fsNativeStationSheet .metric{padding:14px 15px 13px;border:1px solid #dae2eb;border-radius:19px;background:#fff;margin-bottom:14px}
 #fsNativeStationSheet .smallLabel{font-size:11px;font-weight:700;color:#5f6f7e}
 #fsNativeStationSheet .reading{font-size:31px;font-weight:750;line-height:1.2;margin:4px 0 9px}
 #fsNativeStationSheet .obs,#fsNativeStationSheet .note{font-size:12px;line-height:1.55;color:#5f6f7e}
 #fsNativeStationSheet .note{font-weight:650;margin-top:8px}
 #fsNativeStationSheet .thresholds{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-bottom:12px}
 #fsNativeStationSheet .threshold{background:#fff;border:1px solid;border-radius:15px;padding:11px;min-width:0}
 #fsNativeStationSheet .threshold b{display:block;font-size:19px;margin-top:5px;color:#1c3148}
 #fsNativeStationSheet .threshold span{font-size:10px;font-weight:750}
 #fsNativeStationSheet .details{border:1px solid #d0e6f1;background:#f5fbff;border-radius:18px;padding:13px 14px;font-size:13px;line-height:1.5;margin:12px 0 14px;overflow-wrap:anywhere}
 #fsNativeStationSheet .source{font-size:11px;color:#5f6f7e;line-height:1.5;margin:12px 0}
 #fsNativeStationSheet .sheetClose{width:100%;height:52px;border:1px solid #295d7f;border-radius:17px;background:#295d7f;color:white;font-size:15px;font-weight:750}
 `;document.head.appendChild(style);
 p=document.createElement('dialog');p.id='fsNativeStationSheet';p.setAttribute('aria-labelledby','fsNativeSheetTitle');document.body.appendChild(p);
 p.addEventListener('click',e=>{if(e.target===p){const b=p.getBoundingClientRect();if(e.clientY<b.top||e.clientX<b.left||e.clientX>b.right)p.close()}});return p;
}
const row=(a,b)=>`<div class="fsxRow"><b>${esc(a)}</b><span>${esc(b??'—')}</span></div>`;
function rainHtml(r){if(!r)return `<div class="fsxBox"><b>🌧️ ${tr('नजिकको official rainfall station भेटिएन','No nearby official rainfall station')}</b></div>`;const fresh=r.isCurrent===true||age(r.time)<=CURRENT_MS;return `<div class="fsxBox"><b>🌧️ ${tr('नजिकको official rainfall/AWS station','Nearest official rainfall/AWS station')}</b>${row(tr('Station','Station'),r.name)}${row('Station ID',r.stationId||'—')}${row(tr('दूरी','Distance'),fmt(r.distanceKm,' km'))}${row('1h rainfall',fmt(r.rainfall1h,' mm'))}${row('Official status',fresh?String(r.officialRiskStatus||r.riskStatus||'normal').toUpperCase():tr('STALE — alertमा प्रयोग हुँदैन','STALE — excluded from alerts'))}${row(tr('मापन समय','Observation time'),`${time(r.time)} • ${ageText(r.time)}`)}${r.district?row(tr('जिल्ला','District'),r.district):''}${r.basin?row('Basin',r.basin):''}</div>`}
function riverName(f){const p=f?.properties||{};return String((lang()==='en'?(p.name_en||p.name_raw||p.name):(p.name_ne||p.name_raw||p.name_en||p.name))||tr('नाम नभएको खोला','Unnamed waterway'))}
function waterway(f){const p=f?.properties||{},g=f?.geometry,pts=[];if(g?.type==='LineString')pts.push(...(g.coordinates||[]));if(g?.type==='MultiLineString')for(const l of g.coordinates||[])pts.push(...l);return{name:p.name,name_raw:p.name_raw,name_ne:p.name_ne,name_en:p.name_en,pts}}

function stationFromFeature(f){
 const p=f?.properties||{},q={stationId:p.station_id||p.live_station_id||p.stationSeriesId||'',id:p.bipad_id||'',name:p.name||p.live_station||p.station_name||''},rt=window.FloodSafeRiverRealtime;if(!rt)return null;
 const wanted=[q.stationId,q.id].filter(Boolean).map(String),rows=window.FloodSafeMapCoreV4?.displayRows?.()||[];
 let o=rows.find(x=>wanted.length&&rt.ids(x).some(id=>wanted.includes(String(id))));
 if(!o&&rows.length&&!wanted.length)o=rows.find(x=>rt.name(x)===q.name);
 if(!o&&!rows.length)o=rt.findStation?.(q);if(!o)return null;
 const c=rt.coords(o)||[],active=window.__fsNativeStationFeed,connected=window.__fsRiverRealtimeState?.connected===true&&o._displayCached!==true&&!(window.__fsNativeStationDisplay&&!active);
 const currentTime=rt.measureTime(o),currentLevel=rt.level(o),fresh=connected&&Number.isFinite(currentLevel)&&!!currentTime&&Date.parse(currentTime)<=Date.now()+300000&&age(currentTime)<=30*60000;
 const candidates=[{time:o._portalReportedAt,level:num(o._portalReportedLevel)},{time:o._detailTime,level:num(o._detailLevel)},{time:currentTime,level:num(currentLevel)}].filter(x=>x.level!==null&&Number.isFinite(Date.parse(x.time))&&Date.parse(x.time)<=Date.now()+300000).sort((a,b)=>Date.parse(b.time)-Date.parse(a.time));const historicTime=candidates[0]?.time,historicLevel=candidates[0]?.level??null,validHistory=historicLevel!==null&&!!historicTime&&Number.isFinite(Date.parse(historicTime))&&Date.parse(historicTime)<=Date.now()+300000;
 const useHistory=!fresh&&validHistory&&(!currentTime||Date.parse(historicTime)>Date.parse(currentTime)||currentLevel===null);
 return{name:rt.name(o),stationId:(rt.ids(o)||[])[0]||'',lat:c[1],lon:c[0],time:useHistory?historicTime:currentTime,level:useHistory?historicLevel:currentLevel,warning:rt.warning(o)??num(o._detailWarning),danger:rt.danger(o)??num(o._detailDanger),discharge:rt.discharge?.(o)??num(o._detailDischarge),district:o.districtName||o.district,basin:o.basinName||o.basin,status:fresh?rt.stage(o):'unknown',reportedStatus:connected&&active?.source==='bipad'?o._portalReportedStatus:null,fresh,source:active?.source==='dhm'?'DHM':'BIPAD / DHM'};
}
function show(title,g,lat,lon,riverSegment=false){
 const p=ensure();if(!p)return;
 const connected=window.__fsRiverRealtimeState?.connected===true&&!(window.__fsNativeStationDisplay&&!window.__fsNativeStationFeed);
 const level=num(g?.level),t=g?.time,verifiedTime=!!t&&Number.isFinite(Date.parse(t))&&Date.parse(t)<=Date.now()+300000;
 const fresh=connected&&g?.fresh!==false&&level!==null&&verifiedTime&&age(t)<=30*60000;
 const historical=!fresh&&level!==null&&verifiedTime;
 let warn=num(g?.warning),danger=num(g?.danger);if(!(warn>0))warn=null;if(!(danger>0))danger=null;const conflict=warn!==null&&danger!==null&&danger<=warn;if(conflict){warn=null;danger=null;}
 const valid=['normal','watch','warning','danger'],reported=!riverSegment&&connected&&valid.includes(g?.reportedStatus)?g.reportedStatus:null;
 let stage=conflict?'unknown':reported||(fresh&&valid.includes(g?.status)?g.status:'unknown');
 const accent={danger:'#e1354c',warning:'#ec7623',watch:'#e1ab20',normal:'#2e8cda',unknown:'#7d90a0'}[stage];
 const label={danger:tr('खतरा','DANGER'),warning:tr('चेतावनी','WARNING'),watch:tr('निगरानी','WATCH / ALERT'),normal:tr('सामान्य','NORMAL'),unknown:tr('पुरानो / अपुष्ट','OLD / UNVERIFIED')}[stage];
 const value=v=>v===null?'—':v.toFixed(2)+' m';
 const detail=riverSegment?tr('यो नदी खण्डको विवरण नजिकको स्टेशनबाट आएको सन्दर्भ हो, सबै बिन्दुको मापन होइन।','This river segment uses a nearby gauge as context, not a measurement at every point.')+(g?.name?' '+g.name:''):tr('DHM/BIPAD स्टेशनको उपलब्ध मापन। अर्को स्टेशन हेर्न नक्साको बिन्दु थिच्नुहोस्।','Reported source status. Check observation time; an old reading is not a current safety assessment.');
 let comparison='';if(!riverSegment&&fresh&&(warn!==null||danger!==null)){const over=danger!==null&&level>=danger,target=over?danger:(warn??danger),which=over||warn===null?tr('खतरा','danger'):tr('चेतावनी','warning');comparison='<div class="note">'+esc(tr('📏 संख्यात्मक तुलना: ','📏 Numerical comparison: ')+Math.abs(target-level).toFixed(2)+' m '+(level>=target?tr('माथि · ','above '):tr('तल · ','below '))+which+(over&&stage!=='danger'?tr(' · आधिकारिक स्थितिसँग फरक; स्रोत जाँच्नुहोस्',' · differs from reported status; check the source'):''))+'</div>';}
 p.innerHTML=`<div class="grab"></div><div class="eyebrow">${riverSegment?tr('🗺️ नदी खण्ड','🗺️ RIVER SEGMENT'):tr('🇳🇵 आधिकारिक नदी स्टेशन','🇳🇵 OFFICIAL RIVER GAUGE')}</div><h2 id="fsNativeSheetTitle">${esc(title)}</h2><div class="sheetBadge" style="color:${accent}">● ${esc(label)}${!fresh&&reported?tr(' · पछिल्लो स्थिति',' · last reported'):''}</div><div class="metric"><div class="smallLabel">${historical?tr('अन्तिम प्रमाणित पानीको सतह · हालको होइन','LAST VERIFIED WATER LEVEL · NOT LIVE'):tr('पानीको सतह · DHM/BIPAD','WATER LEVEL · DHM/BIPAD')}</div><div class="reading">${fresh||historical?value(level):tr('— ताजा मापन छैन','— Not current')}</div><div class="obs">${historical?tr('⏱ अन्तिम मापन: ','⏱ Last observed: '):tr('⏱ मापन: ','⏱ Observed: ')}${esc(time(t))}</div>${historical?'<div class="note">'+tr('⚪ पुरानो वा स्रोत उपलब्ध नभएको मापन · हालको होइन।','⚪ Old reading or source unavailable · Not live.')+'</div>':''}</div>${g?`<div class="thresholds"><div class="threshold" style="border-color:#de873d;color:#de873d"><span>${tr('🟠 चेतावनी तह','🟠 WARNING LEVEL')}</span><b>${value(warn)}</b></div><div class="threshold" style="border-color:#d54853;color:#d54853"><span>${tr('🔴 खतरा तह','🔴 DANGER LEVEL')}</span><b>${value(danger)}</b></div></div>${conflict?'<div class="obs">'+tr('आधिकारिक सीमाहरू विरोधाभासी छन्।','Official thresholds conflict.')+'</div>':warn===null||danger===null?'<div class="obs">'+tr('नदिइएको सीमा उपलब्ध छैन।','Missing threshold not supplied by source.')+'</div>':''}${comparison}`:''}<div class="details">${g?.stationId?`<div>${esc(tr('स्टेशन नं.','Station ID'))}: ${esc(g.stationId)}</div>`:''}${g?.district?`<div>${esc(tr('जिल्ला','District'))}: ${esc(g.district)}</div>`:''}${g?.basin?`<div>${esc(tr('जलाधार','Basin'))}: ${esc(g.basin)}</div>`:''}${num(g?.discharge)!==null?`<div>${esc(tr('बहाव','Discharge'))}: ${esc(fmt(g.discharge,' m³/s'))}</div>`:''}<div>${esc(detail)}</div></div><div class="source">${tr('स्रोत: DHM / BIPAD · समय र आधिकारिक चेतावनी सीमा जाँच्नुहोस्।','Source: DHM / BIPAD · Check observation time and official warning thresholds.')}</div><button type="button" class="sheetClose">${tr('नक्सामा फर्कनुहोस्','Back to map')}</button>`;
 p.querySelector('.sheetClose').onclick=()=>p.close();if(!p.open)p.showModal();p.scrollTop=0;
}
function bind(){const map=window.FloodSafeMap?.map;if(!map||map.__fsOfficialPanelV6)return !!map;map.__fsOfficialPanelV6=true;map.on('click',e=>{try{const layers=['gauges-live-281','gauges','hydro-complete-hit','river-hit'].filter(x=>map.getLayer(x));const fs=layers.length?map.queryRenderedFeatures(e.point,{layers}):[];if(!fs.length)return;const isGauge=x=>['gauges-live-281','gauges'].includes(x.layer?.id);const f=fs.find(isGauge)||fs[0];e.preventDefault?.();let g=stationFromFeature(f);if(!g&&!isGauge(f))g=window.FloodSafeGauge?.forWaterway?.(waterway(f),e.lngLat.lat,e.lngLat.lng)||window.FloodSafeGauge?.forWaterwayCatalog?.(waterway(f),e.lngLat.lat,e.lngLat.lng)||null;window.FloodSafeRiverDetail?.close?.();document.querySelectorAll('.maplibregl-popup').forEach(x=>x.remove());show(isGauge(f)?(g?.name||riverName(f)):riverName(f),g,e.lngLat.lat,e.lngLat.lng,!isGauge(f))}catch(err){console.warn('official map panel',err)}});return true}
window.FloodSafeMapPanel={show,riverName};let n=0,t=setInterval(()=>{if(bind()||++n>200)clearInterval(t)},150);for(const ev of['fsmapready','fs281mapready'])window.addEventListener(ev,()=>setTimeout(bind,0));
})();
