const MAX_BODY=470000, MAX_IMAGE=320*1024;
const headers={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const json=(value,status=200,extra={})=>new Response(JSON.stringify(value),{status,headers:{...headers,...extra}});
const clean=(s,max)=>typeof s==="string"&&s.trim().length>0&&s.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(s)?s.trim():null;
const validId=s=>typeof s==="string"&&/^[a-f0-9-]{36}$/.test(s);
async function sha(value){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",typeof value==="string"?new TextEncoder().encode(value):value)),b=>b.toString(16).padStart(2,"0")).join("");}
async function body(req){
 const length=Number(req.headers.get("content-length"));
 if(length>MAX_BODY)throw new Error("too large");
 const reader=req.body?.getReader();if(!reader)throw new Error("missing body");
 const chunks=[];let size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_BODY){await reader.cancel();throw new Error("too large");}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
}
function decodeImage(s){
 if(typeof s!=="string"||s.length>Math.ceil(MAX_IMAGE/3)*4||!s.length||s.length%4!==0)throw new Error("invalid photo");
 let bytes=Uint8Array.from(atob(s),v=>v.charCodeAt(0));
 if(bytes.length<128||bytes.length>MAX_IMAGE||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217)throw new Error("invalid JPEG");
 // Accept only a single baseline/progressive JPEG with no EXIF, GPS, comments or arbitrary APP segments before scan.
 let i=2,dimensions=false;
 while(i<bytes.length-2){
  if(bytes[i++]!==255)throw new Error("bad JPEG");
  while(bytes[i]===255)i++;
  const marker=bytes[i++];if(marker===0xda){if(!dimensions)throw new Error("no dimensions");return bytes;}
  if(marker===0xd9||i+1>=bytes.length)throw new Error("bad marker");
  const length=(bytes[i]<<8)|bytes[i+1];if(length<2||i+length>bytes.length)throw new Error("bad segment");
  if(marker===0xfe||(marker>=0xe1&&marker<=0xef))throw new Error("metadata not allowed");
  if(marker===0xe0&&(length!==16||String.fromCharCode(...bytes.subarray(i+2,i+7))!=="JFIF\u0000"))throw new Error("bad JFIF");
  if(marker===0xc0||marker===0xc2){if(length<8)throw new Error("bad dimensions");const h=(bytes[i+3]<<8)|bytes[i+4],w=(bytes[i+5]<<8)|bytes[i+6];if(w<1||h<1||w>1600||h>1600||w*h<100000)throw new Error("bad dimensions");dimensions=true;}
  i+=length;
 }
 throw new Error("missing scan");
}
async function authorized(req,env){
 const key=env.ADMIN_SECRET;
 if(typeof key!=="string"||key.length<32)return false;
 const token=req.headers.get("Authorization")||"";
 if(token.length>512)return false;
 const a=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),b=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("Bearer "+key)));
 let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];return diff===0;
}
export default {
 async fetch(req,env){
  const url=new URL(req.url),path=url.pathname,method=req.method;
  try{
   if(path==="/health"&&method==="GET"){await env.DB.prepare("SELECT 1 AS ok").first();return json({ok:true});}
   if(path==="/admin"&&method==="GET")return new Response(ADMIN,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'","Referrer-Policy":"no-referrer"}});
   if(path==="/api/photos"&&method==="GET"){
    const row=await env.DB.prepare("SELECT p.photographer,p.place,p.district,p.image_base64 FROM publication a JOIN photos p ON p.id=a.photo_id WHERE a.slot=1").first();
    return json(row?{active:true,...row}:{active:false},200,{"Cache-Control":"public, max-age=300"});
   }
   if(path==="/api/photos"&&method==="POST"){
    if(!env.RATE_SECRET||env.RATE_SECRET.length<32)return json({error:"unavailable"},503);
    if(!req.headers.get("content-type")?.startsWith("application/json"))return json({error:"invalid content"},415);
    const ip=req.headers.get("CF-Connecting-IP");if(!ip)return json({error:"unavailable"},503);
    const day=new Date().toISOString().slice(0,10),ipHash=await sha(env.RATE_SECRET+":"+day+":"+ip);
    const count=await env.DB.prepare("SELECT count(*) AS n FROM photos WHERE ip_hash=?").bind(ipHash).first();
    if(count.n>=3)return json({error:"daily upload limit"},429);
    let p,bytes;try{p=await body(req);bytes=decodeImage(p.image_base64);}catch{return json({error:"invalid photo"},400);}
    const name=clean(p.photographer,80),place=clean(p.place,100),district=clean(p.district,80);
    if(!name||!place||!district||p.consent!==true||p.mime!=="image/jpeg")return json({error:"invalid details"},400);
    const id=crypto.randomUUID(),digest=await sha(bytes);
    const result=await env.DB.prepare("INSERT OR IGNORE INTO photos(id,photographer,place,district,image_base64,digest,created_at,ip_hash) SELECT ?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM photos)<200 AND (SELECT count(*) FROM photos WHERE ip_hash=?)<3").bind(id,name,place,district,p.image_base64,digest,new Date().toISOString(),ipHash,ipHash).run();
    if(result.meta.changes!==1)return json({error:"duplicate or inbox full"},409);
    return json({accepted:true,submission_id:id},201);
   }
   if(path.startsWith("/api/admin/")){
    if(!await authorized(req,env))return json({error:"unauthorized"},401);
    if(path==="/api/admin/list"&&method==="GET"){
      const page=Math.max(0,Math.min(19,Number.parseInt(url.searchParams.get("page")||"0",10)||0));
      const rows=await env.DB.prepare("SELECT id,photographer,place,district,created_at FROM photos ORDER BY created_at DESC LIMIT 10 OFFSET ?").bind(page*10).all();
      const active=await env.DB.prepare("SELECT photo_id FROM publication WHERE slot=1").first();
      return json({photos:rows.results,active:active?.photo_id||null,page});
    }
    if(path==="/api/admin/image"&&method==="GET"){
      const id=url.searchParams.get("id");if(!validId(id))return json({error:"invalid id"},400);
      const row=await env.DB.prepare("SELECT image_base64 FROM photos WHERE id=?").bind(id).first();return row?json(row):json({error:"not found"},404);
    }
    if(path==="/api/admin/action"&&method==="POST"){
      let p;try{p=await body(req);}catch{return json({error:"invalid request"},400);}
      if(p.action==="restore"){await env.DB.prepare("UPDATE publication SET photo_id=NULL WHERE slot=1").run();return json({ok:true});}
      if(!validId(p.id))return json({error:"invalid id"},400);
      if(p.action==="publish"){
       const result=await env.DB.prepare("UPDATE publication SET photo_id=? WHERE slot=1 AND EXISTS(SELECT 1 FROM photos WHERE id=?)").bind(p.id,p.id).run();
       return result.meta.changes?json({ok:true}):json({error:"not found"},404);
      }
      if(p.action==="reject"){
       const result=await env.DB.prepare("DELETE FROM photos WHERE id=? AND NOT EXISTS(SELECT 1 FROM publication WHERE photo_id=?)").bind(p.id,p.id).run();
       return result.meta.changes?json({ok:true}):json({error:"restore or change active photo first"},409);
      }
      return json({error:"invalid action"},400);
    }
   }
   return json({error:"not found"},404);
  }catch{return json({error:"service temporarily unavailable"},503);}
 }
};
const ADMIN=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>FloodSafe Nepal — Photo Inbox</title><style>body{font:16px system-ui;background:#edf3f7;color:#123047;max-width:800px;margin:auto;padding:20px}section,article{background:white;border-radius:12px;padding:16px;margin:12px 0}button,input{font:inherit;padding:10px;margin:5px;max-width:95%}img{width:100%;max-height:320px;object-fit:contain;background:#e9eef1}button{cursor:pointer}#status{white-space:pre-wrap}</style><h1>Community photo inbox</h1><section><input type="password" id="key" placeholder="Admin secret" autocomplete="off"><button id="login">Open inbox</button><button id="logout">Lock</button><p id="status" role="status"></p></section><section><button id="refresh">Refresh</button><button id="restore">Restore original mountain</button><button id="prev">Previous</button><button id="next">Next</button></section><main id="inbox"></main><script>
let token="",page=0;const el=id=>document.getElementById(id),status=s=>el("status").textContent=s;
async function api(path,body){const res=await fetch("/api/admin/"+path,{method:body?"POST":"GET",headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined,cache:"no-store"});const data=await res.json();if(!res.ok)throw Error(data.error||"Request failed");return data;}
function button(label,fn){const b=document.createElement("button");b.textContent=label;b.onclick=()=>Promise.resolve(fn()).catch(e=>status(e.message));return b;}
async function action(action,id){if(!confirm(action==="publish"?"Publish this photo to all app users?":action==="reject"?"Permanently delete this submission?":"Restore original mountain?"))return;await api("action",{action,id});await load();}
async function load(){if(!token)throw Error("Enter admin secret");const data=await api("list?page="+page);el("inbox").replaceChildren();status("Page "+(page+1)+" · "+data.photos.length+" submissions"+(data.active?" · Active photo selected":" · Original mountain"));for(const p of data.photos){const a=document.createElement("article"),h=document.createElement("h2"),d=document.createElement("p"),image=document.createElement("img");h.textContent=p.photographer;d.textContent=p.place+", "+p.district+" · "+p.created_at+(p.id===data.active?" · LIVE":"");image.alt="Submitted landscape";a.append(h,d,image);a.append(button("View photo",async()=>{const r=await api("image?id="+encodeURIComponent(p.id));image.src="data:image/jpeg;base64,"+r.image_base64;}),button("Publish",()=>action("publish",p.id)),button("Reject / delete",()=>action("reject",p.id)));el("inbox").append(a);}}
el("login").onclick=()=>{token=el("key").value;el("key").value="";page=0;load().catch(e=>{token="";status(e.message);});};el("logout").onclick=()=>{token="";el("inbox").replaceChildren();status("Locked");};el("refresh").onclick=()=>load().catch(e=>status(e.message));el("restore").onclick=()=>action("restore").catch(e=>status(e.message));el("prev").onclick=()=>{page=Math.max(0,page-1);load().catch(e=>status(e.message));};el("next").onclick=()=>{page=Math.min(19,page+1);load().catch(e=>status(e.message));};
</script></html>`;
