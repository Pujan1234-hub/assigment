(()=>{'use strict';
if(window.__fsMapCoreV8)return;window.__fsMapCoreV8=true;
const isEn=()=>((window.FloodSafe?.state?.lang||localStorage.getItem('fs-flood-lang')||'ne')==='en');
const rt=()=>window.FloodSafeRiverRealtime;
function ensureUI(){
  const host=document.querySelector('.mapCanvas');
  if(!host)return null;
  let box=document.getElementById('fsMapSimpleStatus');
  if(!box){
    box=document.createElement('div');
    box.id='fsMapSimpleStatus';
    box.innerHTML='<div class="fs-live-title">🌊 आधिकारिक नदी स्टेशन</div><div id="fsMapSimpleCounts">नदीको तथ्याङ्क जाँच हुँदैछ…</div><div class="fs-live-legend"><span>🔵 ताजा सामान्य</span><span>🟡 सतर्क</span><span>🟠 चेतावनी</span><span>🔴 खतरा</span><span>⚪ ताजा छैन</span></div>';
    host.before(box);
  }else{
    const title=box.querySelector('.fs-live-title');
    if(title)title.textContent=isEn()?'🌊 Official river stations':'🌊 आधिकारिक नदी स्टेशन';
    let legend=box.querySelector('.fs-live-legend');
    if(legend)legend.innerHTML=isEn()?'<span>🔵 fresh normal</span><span>🟡 watch</span><span>🟠 warning</span><span>🔴 danger</span><span>⚪ no fresh reading</span>':'<span>🔵 ताजा सामान्य</span><span>🟡 सतर्क</span><span>🟠 चेतावनी</span><span>🔴 खतरा</span><span>⚪ ताजा मापन छैन</span>';
  }
  return box;
}
// Only the map presentation retains last reported status during a brief reconnect.
const REPORTED_CACHE_MS=120000;
function activeFeed(){const f=window.__fsNativeStationFeed;return f&&['bipad','dhm'].includes(f.source)&&window.__fsRiverRealtimeState?.connected===true?f:null}
function cachedFeed(){const f=window.__fsNativeStationDisplay;return f&&['bipad','dhm'].includes(f.source)?f:null}
function displayRows(){
 const active=activeFeed(), saved=cachedFeed(), other=window.__fsNativeStationFeed;
 const input=active?.stations||saved?.stations||other?.stations||window.FloodSafe?.state?.allRiverStations||[];
 const cached=!active&&!!(saved||other);
 const unique=new Map();
 for(const o of input){const c=rt()?.coords?.(o);if(!c)continue;const key=rt()?.ids?.(o)?.[0]||rt()?.name?.(o)+'|'+c.join(',');if(!unique.has(key))unique.set(key,cached?{...o,_displayCached:true}:o);}
 return [...unique.values()];
}
function reportedStatus(o){
 const active=activeFeed(), saved=cachedFeed();
 const report=active?.source==='bipad'&&!o?._displayCached || !active&&saved?.source==='bipad'&&Number.isFinite(saved.receivedAt)&&Date.now()-saved.receivedAt>=0&&Date.now()-saved.receivedAt<=REPORTED_CACHE_MS;
 const v=o?._portalReportedStatus;
 return report&&['normal','watch','warning','danger'].includes(v)?v:'unknown';
}
function updateUI(){
 ensureUI();
 const active=activeFeed(), saved=cachedFeed(), state=window.__fsRiverRealtimeState||{}, runtime=rt();
 const rows=displayRows(), total=rows.length, now=Date.now();
 const verified=!!runtime&&(!!active||(!saved&&!window.__fsNativeStationFeed&&state.connected===true));
 const display=verified?rows.filter(o=>runtime.rawHasObservation(o)&&runtime.isCurrentTime(runtime.measureTime(o))).length:0;
 const current=verified?rows.filter(o=>runtime.rawHasObservation(o)&&now-Date.parse(runtime.measureTime(o))<=600000&&Date.parse(runtime.measureTime(o))<=now+300000).length:0;
 const source=(active||saved)?.source==='bipad'?'BIPAD':(active||saved)?.source==='dhm'?'DHM':'BIPAD/DHM';
 const watch=(active||saved)?.source==='bipad'&&(Number.isInteger((active||saved)?.watchCount))&&(active||saved).watchCount>=0?(active||saved).watchCount:null;
 const cachedReported=!active&&saved?.source==='bipad'&&Number.isFinite(saved.receivedAt)&&Date.now()-saved.receivedAt>=0&&Date.now()-saved.receivedAt<=REPORTED_CACHE_MS;const counts=(active||(cachedReported?saved:null))?.reportedCounts||{normal:0,watch:0,warning:0,danger:0};
 const primary=(verified||cachedReported)&&watch!==null?(isEn()?'Source: BIPAD · Monitored stations: ':'स्रोत: BIPAD · निगरानी केन्द्र: ')+watch:source+' · '+(isEn()?'Official stations: ':'आधिकारिक स्टेशन: ')+total;
 const reported=(verified||cachedReported)&&watch!==null?'\n🔴 '+counts.danger+' 🟠 '+counts.warning+' 🟡 '+counts.watch+' 🔵 '+counts.normal+' · '+(cachedReported?(isEn()?'Last saved status — not live':'अन्तिम उपलब्ध अवस्था — हालको होइन'):(isEn()?'Last reported status (not necessarily current)':'पछिल्लो रिपोर्ट (हालको नहुन सक्छ)')):'';
 const secondary='\n'+(isEn()?'Mapped stations: '+total+'\nRecent readings (30 min): '+display+' · Fresh readings (10 min): '+current:'नक्सामा स्टेशन: '+total+'\n३० मिनेटभित्रको मापन: '+display+' · १० मिनेटभित्रको ताजा मापन: '+current);
 const offline=verified?'':'\n'+(isEn()?'Live source unavailable — saved station list':'प्रत्यक्ष तथ्याङ्क उपलब्ध छैन — पछिल्लो स्टेशन सूची');
 for(const [id,value] of [['stationCount',watch??(total||'—')],['fsMapSimpleCounts',primary+reported+secondary+offline],['feedFresh',primary+reported+secondary+offline],['stationLabel',watch===null?(isEn()?'Official stations':'आधिकारिक स्टेशन'):(isEn()?'Watch stations':'निगरानी स्टेशन')]]){const el=document.getElementById(id);if(el&&el.textContent!==String(value))el.textContent=String(value);if(el&&(id==='feedFresh'||id==='fsMapSimpleCounts'))el.style.whiteSpace='pre-line';}

}
function boot(){
  ensureUI();updateUI();
  ['fstrustedriverupdate','fsriverupdate','fsriverheartbeat','fsgaugesrendered','fs281mapready','fslanguage'].forEach(n=>window.addEventListener(n,updateUI));
  setInterval(updateUI,10000);
}
window.FloodSafeMapCoreV4={sync:()=>rt()?.refresh?.(),refresh:updateUI,displayRows,reportedStatus};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
