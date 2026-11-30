/* PJ AI widget for pjbuilts.com. No private credentials or API keys in browser code. */
(function(){
"use strict";
if(window.__PJAI_WIDGET_READY__)return;
window.__PJAI_WIDGET_READY__=true;
var endpoint="https://xmtsitpxkoauvcicbxpf.supabase.co/functions/v1/pj-ai-website";
function start(){
if(!document.body||document.getElementById("pjai-launcher"))return;
var button=document.createElement("button");
button.id="pjai-launcher";button.type="button";button.className="pjai-await-intro";button.setAttribute("aria-expanded","false");button.setAttribute("aria-controls","pjai-panel");
button.setAttribute("aria-label","Open PJ AI chat");
button.innerHTML='<span class="pjai-emblem" aria-hidden="true"><span class="pjai-crest">PJ</span><span class="pjai-spark">✦</span></span><span>Chat with PJ AI</span><span class="pjai-presence" aria-hidden="true"></span>';
var panel=document.createElement("div");panel.id="pjai-panel";panel.hidden=true;
panel.setAttribute("role","dialog");panel.setAttribute("aria-label","PJ AI assistant");
panel.innerHTML='<div class="pjai-head"><span class="pjai-emblem pjai-emblem-large" aria-hidden="true"><span class="pjai-crest">PJ</span><span class="pjai-spark">✦</span></span><div class="pjai-brand"><strong>PJ AI <span class="pjai-ai-badge">ASSISTANT</span></strong><small>By PJBUILTS · Here to help</small></div><button class="pjai-iconbutton" type="button" id="pjai-close" aria-label="Close PJ AI">×</button></div>'+
'<div class="pjai-actions"><span>NEPALI / ENGLISH / ROMAN NEPALI</span><button class="pjai-clear" id="pjai-clear" type="button">New chat</button></div>'+
'<div id="pjai-messages" class="pjai-messages" role="log" aria-live="polite" aria-relevant="additions"></div>'+
'<form class="pjai-inputrow" id="pjai-form"><textarea id="pjai-input" maxlength="1200" rows="1" placeholder="Type a message to PJ AI…" aria-label="Message PJ AI" required></textarea>'+
'<button id="pjai-send" type="submit" class="pjai-send" aria-label="Send message">➤</button></form>'+
'<div class="pjai-footnote">AI can make mistakes. <b>Chats are stored</b> for service review. Avoid sensitive information.</div>';
document.body.appendChild(button);document.body.appendChild(panel);
// Do not show the launcher during PJBUILTS's animated opening sequence.
// The intro controller broadcasts this event on finish AND on Skip Intro.
// If this page has no intro, show the launcher normally.
function showAfterIntro(){
 if(!button.isConnected)return;
 button.classList.remove("pjai-await-intro");
 button.setAttribute("aria-hidden","false");
}
if(window.__pjbuiltsIntroFinished||!document.getElementById("pjbuilts-original-intro"))showAfterIntro();
else document.addEventListener("pjbuilts:intro-complete",showAfterIntro,{once:true});
var log=panel.querySelector("#pjai-messages"),form=panel.querySelector("#pjai-form"),input=panel.querySelector("#pjai-input");
var submit=panel.querySelector("#pjai-send"),close=panel.querySelector("#pjai-close"),clear=panel.querySelector("#pjai-clear");
var busy=false;var sessionKey="pjai_website_session_v1";
// Android Chrome/Brave often keep fixed-height widgets behind the soft keyboard.
// visualViewport gives the actual unobscured area, even when 100dvh does not.
var visual=window.visualViewport||null;
var fullHeight=Math.max(window.innerHeight,visual?visual.height:0);
var frame=0;
function fitKeyboard(){
 frame=0;
 if(panel.hidden)return;
 if(!visual||!window.matchMedia("(max-width:720px)").matches){
   panel.classList.remove("pjai-keyboard-open");
   panel.style.removeProperty("top");panel.style.removeProperty("bottom");
   panel.style.removeProperty("height");panel.style.removeProperty("max-height");return;
 }
 var space=visual.height;
 var keyboardVisible=(fullHeight-space)>125;
 if(keyboardVisible){
   panel.classList.add("pjai-keyboard-open");
   panel.style.top=Math.max(5,Math.round(visual.offsetTop+7))+"px";
   panel.style.bottom="auto";
   panel.style.height=Math.max(170,Math.floor(space-14))+"px";
   panel.style.maxHeight="none";
 }else{
   panel.classList.remove("pjai-keyboard-open");
   panel.style.removeProperty("top");panel.style.removeProperty("bottom");
   panel.style.removeProperty("height");panel.style.removeProperty("max-height");
   if(document.activeElement!==input)fullHeight=Math.max(window.innerHeight,space);
 }
 if(keyboardVisible)log.scrollTop=log.scrollHeight;
}
function reflow(){if(frame)cancelAnimationFrame(frame);frame=requestAnimationFrame(fitKeyboard);}
if(visual){
 visual.addEventListener("resize",reflow,{passive:true});
 visual.addEventListener("scroll",reflow,{passive:true});
}
window.addEventListener("resize",reflow,{passive:true});
input.addEventListener("focus",function(){reflow();setTimeout(reflow,80);setTimeout(reflow,290);});
input.addEventListener("blur",function(){reflow();setTimeout(reflow,90);setTimeout(reflow,340);});
function newSession(){return crypto.randomUUID();}
function getSession(){
 try{var s=sessionStorage.getItem(sessionKey);
 if(!s||!(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i).test(s)){
 s=newSession();sessionStorage.setItem(sessionKey,s)}return s;}
 catch(_){if(!window.__PJAI_TEMP_SESSION__)window.__PJAI_TEMP_SESSION__=newSession();return window.__PJAI_TEMP_SESSION__;}
}
var session=getSession();
function line(kind,value){
 var el=document.createElement("div");el.className="pjai-bubble "+kind;
 el.textContent=value;log.appendChild(el);log.scrollTop=log.scrollHeight;return el;
}
function welcome(){line("ai","Namaste! 👋 Ma PJ AI ho. PJBUILTS le timilai madat garna banayeko friendly AI. K cha khabar?");}
welcome();
function open(){
 if(button.classList.contains("pjai-await-intro"))return;
 fullHeight=Math.max(window.innerHeight,visual?visual.height:0);
 panel.hidden=false;button.classList.add("pjai-open");button.setAttribute("aria-expanded","true");
 reflow(); // Do NOT auto-focus: keyboard only opens when the visitor taps the text field.
}
function shut(){
 if(document.activeElement===input)input.blur();
 panel.hidden=true;button.classList.remove("pjai-open");button.setAttribute("aria-expanded","false");
 panel.classList.remove("pjai-keyboard-open");
 panel.style.removeProperty("top");panel.style.removeProperty("bottom");
 panel.style.removeProperty("height");panel.style.removeProperty("max-height");
 button.focus({preventScroll:true});
}
button.addEventListener("click",function(){panel.hidden?open():shut()});
close.addEventListener("click",shut);
document.addEventListener("keydown",function(e){if(e.key==="Escape"&&!panel.hidden)shut();});
clear.addEventListener("click",function(){
 if(busy)return;
 try{sessionStorage.removeItem(sessionKey)}catch(_){}
 window.__PJAI_TEMP_SESSION__=undefined;session=newSession();
 try{sessionStorage.setItem(sessionKey,session)}catch(_){window.__PJAI_TEMP_SESSION__=session;}
 if(document.activeElement===input)input.blur();log.textContent="";welcome();input.value="";reflow();
});
function setBusy(v){busy=v;input.disabled=v;submit.disabled=v;clear.disabled=v;submit.textContent=v?"…":"➤";}
form.addEventListener("submit",async function(e){
 e.preventDefault();if(busy)return;
 var message=input.value.trim();if(message.length<2||message.length>1200)return;
 input.value="";
input.blur(); // Dismiss Android soft keyboard on Send; never reopen it for the AI reply.
reflow();
line("visitor",message);var waiting=line("system","PJ AI is typing…");setBusy(true);
 var controller=new AbortController();var timer=setTimeout(function(){controller.abort()},40000);
 try{
 var response=await fetch(endpoint,{method:"POST",mode:"cors",
   headers:{"content-type":"application/json"},
   body:JSON.stringify({sessionId:session,message:message}),
   signal:controller.signal,cache:"no-store"});
 var value=await response.json().catch(function(){return {}});
 waiting.remove();
 if(!response.ok){line("system",value.error||"PJ AI is unavailable right now. Please try again.");return;}
 var answer=typeof value.answer==="string"?value.answer.trim():"";
 if(!answer){line("system","PJ AI could not reply. Please try again.");return;}
 line("ai",answer);
 }catch(err){waiting.remove();line("system",err&&err.name==="AbortError"?"Connection timed out. Try again.":"Connection failed. Please try again.");}
 finally{clearTimeout(timer);setBusy(false);reflow(); /* Input remains unfocused until user taps it again. */}
});
input.addEventListener("keydown",function(e){
 if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();if(form.requestSubmit)form.requestSubmit();else submit.click();}
});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();
