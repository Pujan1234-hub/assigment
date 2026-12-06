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
function updateUI(){
  ensureUI();
  const el=document.getElementById('fsMapSimpleCounts');
  if(!el)return;
  const s=window.__fsRiverRealtimeState||{};
  const g=window.__fsGaugeRenderState||{};
  const total=Number(window.__fsNativeStationFeed?.stations?.length||g.catalog||s.catalogWithCoordinates||s.catalogCount||0);
  const latest=Number(g.latest||s.latestCount||s.currentCount||0);
  const noLatest=Number(g.noLatest||s.withoutObservationCount||Math.max(0,total-latest));
  const current=Number(window.__fsCurrentOfficialRisk?.current??g.current??s.currentCount??0);const ok=s.connected===true;const native=window.__fsNativeStationFeed;const source=native?.source==='bipad'?'BIPAD':native?.source==='dhm'?'DHM':null;
  const display=Number(native?.stations?.filter(o=>window.FloodSafeRiverRealtime?.rawHasObservation?.(o)&&window.FloodSafeRiverRealtime?.isCurrentTime?.(window.FloodSafeRiverRealtime.measureTime(o))).length??0);const reported=native?.stations?.filter(o=>o._portalReportedStatus&&o._portalReportedStatus!=='unknown').length??0;const count=document.getElementById('stationCount');if(count&&native?.stations?.length&&count.textContent!==String(total))count.textContent=String(total);
  const summary=isEn()
    ?`${total} official stations • ${display} readings ≤30 min • ${current} ≤10 min • ${source|| (ok?'official feed':'reconnecting')}`
    :`${total} official स्टेशन • ${display} मापन ≤३० मिनेट • ${current} ≤१० मिनेट • ${source|| (ok?'आधिकारिक स्रोत':'पुनः जडान हुँदैछ')}`;
  const detail=native?.source==='bipad'?(isEn()?` • ${reported} last reported statuses`:` • ${reported} पछिल्लो रिपोर्ट`):'';if(el.textContent!==summary+detail)el.textContent=summary+detail;
}
function boot(){
  ensureUI();updateUI();
  ['fstrustedriverupdate','fsriverupdate','fsriverheartbeat','fsgaugesrendered','fs281mapready','fslanguage'].forEach(n=>window.addEventListener(n,updateUI));
  setInterval(updateUI,10000);
}
window.FloodSafeMapCoreV4={sync:()=>rt()?.refresh?.(),refresh:updateUI};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
