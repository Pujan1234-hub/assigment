import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "https://esm.sh/@supabase/supabase-js@2";
import {select} from "./selector.js";
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
const headers={"content-type":"application/json","cache-control":"public, max-age=15","access-control-allow-origin":"*","x-content-type-options":"nosniff"};
const pending=new Map<string,Promise<any>>();
async function refresh(kind:string){
 const result=await select(kind);
 const {error}=await db.from("floodsafe_official_telemetry_cache").upsert({kind,payload:result,checked_at:new Date().toISOString()},{onConflict:"kind"});
 if(error)throw Error("Telemetry cache write unavailable");
 return result;
}
Deno.serve(async(req)=>{
 if(req.method!=="GET")return new Response(JSON.stringify({error:"GET only"}),{status:405,headers});
 const k=new URL(req.url).searchParams.get("kind");
 if(k!=="stations"&&k!=="river"&&k!=="rain")return new Response(JSON.stringify({error:"Unknown kind"}),{status:400,headers});
 const kind=k==="rain"?"rain":"river";
 try{
  const {data,error}=await db.from("floodsafe_official_telemetry_cache").select("payload,checked_at").eq("kind",kind).maybeSingle();
  if(error)throw Error("Telemetry cache unavailable");
  if(data?.payload?.checkedAt&&Date.now()-Date.parse(data.checked_at)<60000)return new Response(JSON.stringify(data.payload),{headers});
  if(!pending.has(kind))pending.set(kind,refresh(kind).finally(()=>pending.delete(kind)));
  return new Response(JSON.stringify(await pending.get(kind)),{headers});
 }catch{
  return new Response(JSON.stringify({status:"unavailable",activeObservationSource:"none",stations:[],items:[],measurementVerified:false}),{status:503,headers});
 }
});
