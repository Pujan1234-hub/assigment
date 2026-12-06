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
    box.innerHTML='<div class="fs-live-title">🌊 आधिकारिक नदी स्टेशन</div><div id="fsMapSimpleCounts">Official river data जोडिँदैछ…</div><div class="fs-live-legend"><span>🔵 ताजा सामान्य</span><span>🟡 सतर्क</span><span>🟠 चेतावनी</span><span>🔴 खतरा</span><span>⚪ ताजा छैन</span></div>';
    host.before(box);
  }else{
    const title=box.querySelector('.fs-live-title');
    if(title)title.textContent=isEn()?'🌊 Official river stations':'🌊 BIPAD नदी Official Live Feed';
    let legend=box.querySelector('.fs-live-legend');
    if(legend)legend.innerHTML=isEn()?'<span>🔵 fresh normal</span><span>🟡 watch</span><span>🟠 warning</span><span>🔴 danger</span><span>⚪ no fresh reading</span>':'<span>🔵 latest सामान्य</span><span>🟡 सतर्क</span><span>🟠 चेतावनी</span><span>🔴 खतरा</span><span>⚪ latest छैन</span>';
  }
  return box;
}
function displayRows(){
 const active=window.__fsNativeStationFeed, saved=window.__fsNativeStationDisplay;
 const input=active?.stations||saved?.stations||window.FloodSafe?.state?.allRiverStations||[];
 const unique=new Map();
 for(const o of input){const c=rt()?.coords?.(o);if(!c)continue;const key=rt()?.ids?.(o)?.[0]||rt()?.name?.(o)+'|'+c.join(',');if(!unique.has(key))unique.set(key,active||!saved?o:{...o,_displayCached:true});}
 return [...unique.values()];
}
function updateUI(){
 ensureUI();
 const active=window.__fsNativeStationFeed, saved=window.__fsNativeStationDisplay, state=window.__fsRiverRealtimeState||{}, runtime=rt();
 const rows=displayRows(), total=rows.length, now=Date.now();
 const verified=!!runtime&&(!saved||!!active)&&state.connected===true&&active?.source!=='none';
 const display=verified?rows.filter(o=>runtime.rawHasObservation(o)&&runtime.isCurrentTime(runtime.measureTime(o))).length:0;
 const current=verified?rows.filter(o=>runtime.rawHasObservation(o)&&now-Date.parse(runtime.measureTime(o))<=600000&&Date.parse(runtime.measureTime(o))<=now+300000).length:0;
 const source=(active||saved)?.source==='bipad'?'BIPAD':(active||saved)?.source==='dhm'?'DHM':'BIPAD/DHM';
 const watch=(active||saved)?.source==='bipad'&&(Number.isInteger((active||saved)?.watchCount))&&(active||saved).watchCount>=0?(active||saved).watchCount:null;
 const counts=active?.reportedCounts||{normal:0,watch:0,warning:0,danger:0};
 const primary=verified&&watch!==null?(isEn()?'Source: BIPAD · River Watch: ':'स्रोत: BIPAD · निगरानी स्टेशन: ')+watch:source+' · '+(isEn()?'Official stations: ':'आधिकारिक स्टेशन: ')+total;
 const reported=verified&&watch!==null?'\n🔴 '+counts.danger+' 🟠 '+counts.warning+' 🟡 '+counts.watch+' 🔵 '+counts.normal+' · '+(isEn()?'Last reported status':'पछिल्लो स्थिति'):'';
 const secondary='\n'+(isEn()?'Stations on map: '+total+' · Readings within 30 min: '+display+' · Within 10 min: '+current:'नक्सामा स्टेशन: '+total+' · ३० मिनेटभित्र मापन: '+display+' · १० मिनेटभित्र: '+current);
 const offline=verified?'':'\n'+(isEn()?'Source unavailable / cached catalogue':'स्रोत उपलब्ध छैन / सुरक्षित सूची');
 for(const [id,value] of [['stationCount',watch??(total||'—')],['fsMapSimpleCounts',primary+reported+secondary+offline],['feedFresh',primary+reported+secondary+offline],['stationLabel',watch===null?(isEn()?'Official stations':'आधिकारिक स्टेशन'):(isEn()?'Watch stations':'निगरानी स्टेशन')]]){const el=document.getElementById(id);if(el&&el.textContent!==String(value))el.textContent=String(value);if(el&&(id==='feedFresh'||id==='fsMapSimpleCounts'))el.style.whiteSpace='pre-line';}

}
function boot(){
  ensureUI();updateUI();
  ['fstrustedriverupdate','fsriverupdate','fsriverheartbeat','fsgaugesrendered','fs281mapready','fslanguage'].forEach(n=>window.addEventListener(n,updateUI));
  setInterval(updateUI,10000);
}
window.FloodSafeMapCoreV4={sync:()=>rt()?.refresh?.(),refresh:updateUI,displayRows};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
