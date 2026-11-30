(()=>{
  const VERSION_URL='./build-version.txt';
  const STATUS_URL='./data/portfolio-status.json';
  const SCAMLENS_HOME_PARTS=['./assets/portfolio/scamlens-home-01.txt','./assets/portfolio/scamlens-home-02.txt','./assets/portfolio/scamlens-home-03.txt'];
  const SCAMLENS_PROTECTION_PARTS=['./assets/portfolio/scamlens-protection-01.txt','./assets/portfolio/scamlens-protection-02.txt','./assets/portfolio/scamlens-protection-03.txt'];
  let current=null,reloading=false;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;

  function fixAboutCopy(){
    const about=document.querySelector('#about .about-card');
    if(!about)return;
    const paragraphs=[...about.querySelectorAll('p:not(.big)')];
    if(paragraphs[0])paragraphs[0].innerHTML="I'm <strong>Pujan Chapagain</strong>, an independent software developer from <strong>Jhapa, Nepal</strong>. I studied <strong>Computer Science at Hrit Academy</strong> and completed a <strong>Bachelor's degree in Computer Science</strong> at the <strong>University of Wolverhampton</strong>.";
    if(paragraphs[1])paragraphs[1].innerHTML="<strong>PJBUILTS</strong> is my personal developer brand and portfolio. I independently build, test and maintain web, Android, AI and real-time software products, including FloodSafe Nepal.";
  }

  function addPolish(){
    if(document.getElementById('portfolio-polish')) return;
    const style=document.createElement('style');
    style.id='portfolio-polish';
    style.textContent=`
      :focus-visible{outline:2px solid var(--cyan);outline-offset:4px;border-radius:8px}
      .project{transition:transform .35s cubic-bezier(.2,.7,.2,1),border-color .35s,box-shadow .35s}
      .project:hover{border-color:color-mix(in srgb,var(--accent) 32%,rgba(255,255,255,.10));box-shadow:0 34px 100px rgba(0,0,0,.30)}
      .project-copy>p{max-width:62ch}.project-sync{display:none!important}.project-detail-note{display:none!important}.nav.scrolled{box-shadow:0 12px 36px rgba(0,0,0,.18)}
      .floodsafe-android-test{margin-top:16px;padding:14px 15px;border:1px solid color-mix(in srgb,var(--accent) 28%,transparent);border-radius:15px;background:color-mix(in srgb,var(--accent) 7%,transparent);color:#667085;font-size:.78rem;line-height:1.5}
      .floodsafe-android-test strong{display:block;color:#162235;font-size:.82rem;margin-bottom:4px}.floodsafe-android-test .android-only{color:#087f5b;font-weight:900;text-transform:uppercase;letter-spacing:.055em;margin-right:5px}
      .floodsafe-android-test a{display:inline-flex;align-items:center;justify-content:center;margin-top:10px;padding:10px 14px;border-radius:12px;background:linear-gradient(135deg,#33dffb,#6e8cff);color:#071019;font-weight:900;text-decoration:none;transition:transform .2s,filter .2s}.floodsafe-android-test a:hover{transform:translateY(-2px);filter:brightness(1.04)}
      #scamlens .project-visual{overflow:hidden}
      .scamlens-stage{position:relative;width:100%;min-height:580px;display:flex;align-items:center;justify-content:center;gap:20px;padding:42px 30px;background:radial-gradient(circle at 50% 42%,rgba(27,154,145,.12),transparent 54%)}
      .scamlens-screen{width:min(235px,43%);overflow:hidden;border-radius:30px;border:1px solid rgba(18,35,57,.13);background:#fffaf2;box-shadow:0 24px 60px rgba(18,35,57,.16);transform:rotate(-2deg);transition:transform .25s ease}
      .scamlens-screen:nth-child(2){transform:translateY(30px) rotate(2deg)}
      .scamlens-screen:hover{transform:translateY(-6px) rotate(0)}.scamlens-screen:nth-child(2):hover{transform:translateY(20px) rotate(0)}
      .scamlens-screen img{display:block;width:100%;height:auto;background:#fffaf2}
      .scamlens-live{position:absolute;left:9%;bottom:10%;padding:10px 12px;border-radius:13px;background:rgba(17,34,56,.9);color:#fff;font-size:.7rem;font-weight:900;letter-spacing:.04em;box-shadow:0 12px 30px rgba(17,34,56,.2)}
      .scamlens-live b{display:block;color:#8de3d8;font-size:.78rem;margin-top:2px}
      @media(min-width:1051px){.project{content-visibility:auto;contain-intrinsic-size:580px}}
      @media(max-width:700px){.project-copy>p{line-height:1.62}.floodsafe-android-test{font-size:.74rem}.floodsafe-android-test a{width:100%}.scamlens-stage{min-height:460px;gap:12px;padding:30px 16px}.scamlens-screen{width:45%;border-radius:22px}.scamlens-screen:nth-child(2){transform:translateY(22px) rotate(2deg)}.scamlens-live{left:7%;bottom:7%;font-size:.62rem}}
      @media(prefers-reduced-motion:reduce){.project{transition:none!important}.scamlens-screen{transition:none!important}}
    `;
    document.head.appendChild(style);
    const heroLine=document.querySelector('h1 .thin');
    if(heroLine)heroLine.textContent='I build practical software for everyday needs — web, Android, AI and real-time products.';
    fixAboutCopy();
    document.querySelectorAll('.project-detail-note,.project-sync').forEach(el=>el.remove());
    document.querySelectorAll('a[href^="#"]').forEach(a=>a.addEventListener('click',()=>{const id=a.getAttribute('href');if(id&&id.length>1)history.replaceState(null,'',id)},{passive:true}));
    if(!reduced&&'IntersectionObserver'in window){const obs=new IntersectionObserver(entries=>entries.forEach(entry=>entry.target.style.willChange=entry.isIntersecting?'transform':'auto'),{rootMargin:'180px 0px'});document.querySelectorAll('.project').forEach(el=>obs.observe(el))}
  }

  function addFloodSafeAndroidTest(){
    const card=document.getElementById('floodsafe');
    if(!card||card.querySelector('.floodsafe-android-test'))return;
    const links=card.querySelector('.project-links');
    if(!links)return;
    const box=document.createElement('div');
    box.className='floodsafe-android-test';
    box.innerHTML='<strong><span class="android-only">Android only · Test build</span> FloodSafe Nepal native app</strong>Try the latest FloodSafe Nepal Android build on your device and help test the current version.<br><a href="https://github.com/Pujan1234-hub/assigment/releases/download/floodsafe-public-beta-2026-10-01/FloodSafe-Nepal-Android-Beta.apk" target="_blank" rel="noopener noreferrer" download>Download Android APK ↓</a>';
    links.insertAdjacentElement('afterend',box);
  }

  async function getText(url){try{const r=await fetch(url+(url.includes('?')?'&':'?')+'t='+Date.now(),{cache:'no-store'});if(!r.ok)return null;return(await r.text()).trim()}catch{return null}}

  async function assembleImage(parts){
    try{
      const data=await Promise.all(parts.map(p=>getText(p)));
      if(data.some(v=>!v))return null;
      return 'data:image/webp;base64,'+data.join('');
    }catch{return null}
  }

  async function hydrateScamLensImages(){
    const card=document.getElementById('scamlens');
    if(!card)return;
    const [home,protection]=await Promise.all([assembleImage(SCAMLENS_HOME_PARTS),assembleImage(SCAMLENS_PROTECTION_PARTS)]);
    if(home)card.querySelectorAll('[data-scamlens="home"]').forEach(img=>{if(img.src!==home)img.src=home});
    if(protection)card.querySelectorAll('[data-scamlens="protection"]').forEach(img=>{if(img.src!==protection)img.src=protection});
  }

  function addScamLensShowcase(){
    if(document.getElementById('scamlens')){hydrateScamLensImages();return}
    const anchor=document.getElementById('datemate-gallery');
    if(!anchor)return;
    anchor.insertAdjacentHTML('afterend',`<article class="project reveal on" id="scamlens" style="--accent:#17998f"><div class="project-copy"><div class="project-no">NEW · Android · Scam protection</div><h3>ScamLens</h3><div class="status"><i></i> Android beta</div><p>A privacy-focused Android safety app for checking suspicious messages, links, QR codes, screenshots and phone numbers, with call-protection tools for everyday scam awareness.</p><div class="features"><div class="feature"><b>01</b>Message risk scan</div><div class="feature"><b>02</b>QR & screenshot checks</div><div class="feature"><b>03</b>Phone verification</div><div class="feature"><b>04</b>Call & privacy protection</div></div><div class="project-links"><a href="#scamlens">Real Android screens</a></div></div><div class="project-visual"><div class="visual-grid"></div><div class="scamlens-stage"><div class="scamlens-screen"><img data-scamlens="home" alt="ScamLens Android message scanner and scam checking home screen" loading="lazy"></div><div class="scamlens-screen"><img data-scamlens="protection" alt="ScamLens Android Protection Centre and Call Protection screen" loading="lazy"></div><div class="scamlens-live">SCAMLENS · ANDROID<b>Scan · Verify · Protect</b></div></div></div></article>`);
    hydrateScamLensImages();
  }

  async function getStatus(){try{const r=await fetch(STATUS_URL+'?t='+Date.now(),{cache:'no-store'});if(!r.ok)return null;return await r.json()}catch{return null}}
  function prettyDate(value){if(!value)return'';const d=new Date(value);if(Number.isNaN(d.getTime()))return'';return new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric'}).format(d)}
  function upsertProjectSync(id,data){const card=document.getElementById(id);if(!card||!data)return;const status=card.querySelector('.status');if(id==='floodsafe'&&status&&data.version)status.innerHTML='<i></i> Android v'+data.version+' · field test';card.querySelector('.project-sync')?.remove()}
  async function refreshProjectStatus(){const data=await getStatus();if(!data||!data.projects)return;Object.entries(data.projects).forEach(([id,value])=>upsertProjectSync(id,value));document.querySelectorAll('.project-detail-note,.project-sync').forEach(el=>el.remove());addFloodSafeAndroidTest();addScamLensShowcase()}
  async function check(){if(reloading)return;const v=await getText(VERSION_URL);if(v){if(current===null)current=v;else if(v!==current){reloading=true;const clean=location.pathname;sessionStorage.setItem('portfolio-clean-url','1');location.replace(clean+'?build='+encodeURIComponent(v)+location.hash);return}}refreshProjectStatus()}
  if(sessionStorage.getItem('portfolio-clean-url')==='1'){sessionStorage.removeItem('portfolio-clean-url');history.replaceState(null,'',location.pathname+location.hash)}

  function load(src,id){if(document.getElementById(id))return;const el=document.createElement('script');el.id=id;el.src=src;el.defer=true;document.head.appendChild(el)}
  addPolish();
  addFloodSafeAndroidTest();
  addScamLensShowcase();
  load('./portfolio-scamlens-real.js?v=20261003-real-v1','pjbuilts-scamlens-real-v1');
  load('./portfolio-motion.js?v=20260920-portfolio','pjbuilts-light-theme');
  load('./portfolio-content-fix.js?v=20260920-details-v5','pjbuilts-content-fix');
  load('./portfolio-netsathi-detail.js?v=20260922-real-v4','pjbuilts-netsathi-detail-v2');
  load('./portfolio-netsathi-image-fix.js?v=20260922-real-v4','pjbuilts-netsathi-real-image-v1');
  load('./portfolio-netsathi-gallery-fix.js?v=20261001-gallery-v1','pjbuilts-netsathi-gallery-direct-fix-v1');
  load('./portfolio-compact-screens.js?v=20260922-compact-v1','pjbuilts-compact-screens-v1');
  load('./portfolio-mobile-fix.js?v=20260920-mobile-v1','pjbuilts-mobile-fix');
  load('./portfolio-contact.js?v=20260916-contact-v3','pjbuilts-contact-v3');
  setTimeout(()=>{const heroLine=document.querySelector('h1 .thin');if(heroLine)heroLine.textContent='I build practical software for everyday needs — web, Android, AI and real-time products.';fixAboutCopy();document.querySelectorAll('.project-detail-note,.project-sync').forEach(el=>el.remove());addFloodSafeAndroidTest();addScamLensShowcase()},1200);
  refreshProjectStatus();
  window.addEventListener('focus',check);document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});window.addEventListener('online',check);setInterval(check,60000);check();
})();
