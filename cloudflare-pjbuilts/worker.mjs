// Only public web content. Do not send API/admin requests to GitHub Pages.
const pages='https://pujan1234-hub.github.io/assigment';
const publicPath=p=>/^\/(?:assets\/portfolio\/|floodsafe-nepal\/|team-tracker\/|fixcheck\/|marketplace\/)[A-Za-z0-9_./-]*$/.test(p)&&!p.split('/').some(s=>s.startsWith('.')||s==='..')&&!/\.(?:apk|aab|zip|env|sql|pem|key|jks|keystore)$/i.test(p);
export default {async fetch(req,env){
 const u=new URL(req.url);const p=u.pathname;
 const isProduction=u.hostname==='pjbuilts.com';
 if(p==='/api'||p.startsWith('/api/')||p.startsWith('/pj-ai-admin')||!['GET','HEAD'].includes(req.method))return isProduction?fetch(req):Response.json({error:'Backend not included in website recovery'},{status:503});
 if(p==='/'||p==='/index.html'||p==='/pjbuilts-home-apkdoctor.html'){u.pathname='/index.html';return env.ASSETS.fetch(new Request(u,req));}
 if(p==='/favicon.ico'){u.pathname='/favicon.svg';return env.ASSETS.fetch(new Request(u,req));}
 if(/^\/(?:floodsafe-nepal|team-tracker|fixcheck|marketplace)$/.test(p)){u.pathname+='/';return Response.redirect(u.href,302);}
 if(p==='/build-version.txt'||p==='/data/portfolio-status.json'||publicPath(p)){
   const target=new URL(pages+p);target.search=u.search;
   const upstream=await fetch(target,{method:req.method,redirect:'manual'});
   if(upstream.status>=300&&upstream.status<400){
     const loc=upstream.headers.get('Location');if(loc){const v=new URL(loc,target);if(v.origin===new URL(pages).origin&&v.pathname.startsWith('/assigment/')){u.pathname=v.pathname.slice('/assigment'.length);u.search=v.search;return Response.redirect(u.href,302)}}
     return new Response('Public page temporarily unavailable',{status:503});
   }
   const h=new Headers(upstream.headers);h.delete('set-cookie');h.set('X-Content-Type-Options','nosniff');
   return new Response(upstream.body,{status:upstream.status,headers:h});
 }
 return isProduction?fetch(req):new Response('Page not available in website recovery',{status:404});
}};
