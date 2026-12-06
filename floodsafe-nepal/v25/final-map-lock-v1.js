(()=>{'use strict';
if(window.__fsFinalMapLockV6)return;window.__fsFinalMapLockV6=true;
const BOUNDS=[[80.04,26.30],[88.23,30.48]],RIVER_BLUE='#168BFF';
let boundsApplied=false,styleQueued=false,allQueued=false,boundMap=null;
const txt=(el,s)=>{if(el&&el.textContent!==s)el.textContent=s};
function loadCleanup(){if(document.getElementById('fsNepalRiverCleanupScript'))return;const s=document.createElement('script');s.id='fsNepalRiverCleanupScript';s.src='./nepal-river-cleanup-v1.js?v=1';s.defer=true;document.head.appendChild(s)}
function counts(){const s=window.__fsGaugeRenderState||{},r=window.__fsRiverRealtimeState||{};const total=Number(s.catalog||r.catalogCount||0),latest=Number(s.latest||r.latestCount||r.currentCount||0),noLatest=Number(s.noLatest??r.withoutObservationCount??Math.max(0,total-latest));return{total,latest,noLatest}}
function normalizeLegacyOverlay(){const {total,latest,noLatest}=counts();if(!total)return;const summary=`${total} official stations • ${latest} latest readings • ${noLatest} no latest`;txt(document.getElementById('feedFresh'),summary);txt(document.getElementById('nationalRiverFresh'),`77 districts • ${summary}`);txt(document.getElementById('stationCount'),String(total));const hint=document.getElementById('mapHint');if(hint&&!/नदी\/खोला|rivers\/streams/i.test(hint.textContent||''))txt(hint,`🇳🇵 77 districts • ${summary}`)}
function installDetailStyle(){if(document.getElementById('fsFinalMapDetailStyle'))return;const s=document.createElement('style');s.id='fsFinalMapDetailStyle';s.textContent='.maplibregl-popup-content{border-radius:18px!important;padding:14px 15px!important;box-shadow:0 18px 48px rgba(15,23,42,.28)!important;border:1px solid rgba(15,23,42,.12)!important;max-height:min(62vh,520px);overflow:auto}.maplibregl-popup-close-button{width:34px;height:34px;font-size:22px;border-radius:10px}.maplibregl-popup-tip{filter:drop-shadow(0 2px 2px rgba(15,23,42,.10))}#fsMapSidePanel{box-shadow:0 20px 54px rgba(15,23,42,.34)!important;border-color:rgba(37,99,235,.18)!important}';document.head.appendChild(s)}
function enforceBlue(map){return !!map} // Preserve actual river status styling.
function enforceBounds(map){if(!map)return false;try{if(!boundsApplied){boundsApplied=true;map.setMaxBounds(null);map.setMinZoom(2.5);map.resize();map.fitBounds([[79.8,26.1],[88.5,30.8]],{padding:20,pitch:0,bearing:0,duration:0})}return true}catch{return false}}
function bindMapEvents(map){if(boundMap===map)return;boundMap=map;try{map.on('style.load',queueMap)}catch{}}
function applyMap(){styleQueued=false;const map=window.FloodSafeMap?.map;if(!map)return false;bindMapEvents(map);enforceBounds(map);enforceBlue(map);return true}
function queueMap(){if(styleQueued)return;styleQueued=true;requestAnimationFrame(applyMap)}
function applyAll(){allQueued=false;normalizeLegacyOverlay();queueMap()}
function queueAll(){if(allQueued)return;allQueued=true;setTimeout(applyAll,100)}
function kick(){const st=window.__fsRiverRealtimeState||{};window.dispatchEvent(new CustomEvent('fstrustedriverupdate',{detail:st}));window.FloodSafeMap?.refreshGauges?.();setTimeout(queueAll,120)}
function boot(){loadCleanup();installDetailStyle();kick();queueAll();for(const ev of['fsmapready','fs281mapready','fsriverupdate','fstrustedriverupdate','fsriverlinestatus','fslanguage'])window.addEventListener(ev,queueAll);window.addEventListener('focus',queueAll);document.addEventListener('visibilitychange',()=>{if(!document.hidden)queueAll()})}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(boot,450),{once:true});else setTimeout(boot,450);window.addEventListener('load',()=>setTimeout(kick,1000));window.FloodSafeFinalMapLock={BOUNDS,RIVER_BLUE,apply:queueAll};
})();