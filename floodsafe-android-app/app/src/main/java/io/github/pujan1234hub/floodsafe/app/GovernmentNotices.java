package io.github.pujan1234hub.floodsafe.app;

import org.json.JSONArray;
import org.json.JSONObject;
import java.net.HttpURLConnection;
import java.net.URL;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.HashSet;
import java.util.Locale;

/** 
 * Source-backed government advisory relay. Distinct from DHM gauge Warning/Danger.
 * Never treat an old bulletin as current or invent a forecast from the headline.
 */
final class GovernmentNotices {
 static final String ENDPOINT="https://pjbuilts.com/api/floodsafe-official-weather";
 static final String DIRECT_DHM="https://www.dhm.gov.np/";
 private GovernmentNotices(){}
 static JSONObject fetch() throws Exception {
  Exception failure=null;
  try{
   JSONObject j=get(ENDPOINT);
   String status=j.optString("status");
   if("notices_available".equals(status)||"no_notices".equals(status)||"no_verified_active_bulletin".equals(status)){
    if(j.optJSONArray("items")!=null)return j;
   }
  }catch(Exception e){failure=e;}
  // Same independent source-linked government relay as the existing endpoint.
  // Bypass a failed website deployment without creating or guessing an advisory.
  for(String url:new String[]{"https://nirajbhusal.github.io/gati-alerts/data/alerts.json",
    "https://raw.githubusercontent.com/nirajbhusal/gati-alerts/main/data/alerts.json"}){
   try{return parseRelay(get(url),System.currentTimeMillis());}catch(Exception e){failure=e;}
  }
  throw new IllegalStateException("Government notices unavailable",failure);
 }
 private static JSONObject get(String endpoint)throws Exception{
  HttpURLConnection c=(HttpURLConnection)new URL(endpoint).openConnection();
  c.setConnectTimeout(8000);c.setReadTimeout(10000);c.setUseCaches(false);
  c.setInstanceFollowRedirects(false);
  c.setRequestProperty("Accept","application/json");
  try{
   if(c.getResponseCode()!=200)throw new IllegalStateException("Notice HTTP "+c.getResponseCode());
   StringBuilder b=new StringBuilder();
   try(BufferedReader r=new BufferedReader(new InputStreamReader(c.getInputStream(),StandardCharsets.UTF_8))){
    String line;while((line=r.readLine())!=null){b.append(line);if(b.length()>2000000)throw new IllegalStateException("Oversized official bulletin");}
   }
   return new JSONObject(b.toString());
  }finally{c.disconnect();}
 }
 private static JSONObject object(JSONObject o,String k){
  JSONObject v=o==null?null:o.optJSONObject(k);return v==null?new JSONObject():v;
 }
 private static String first(String... values){for(String v:values)if(v!=null&&!v.trim().isEmpty())return v.trim();return "";}
 static JSONObject parseRelay(JSONObject root,long now)throws Exception{
  JSONArray alerts=root.optJSONArray("alerts");
  if(alerts==null)throw new IllegalArgumentException("Relay schema missing");
  JSONArray out=new JSONArray();HashSet<String> seen=new HashSet<>();
  for(int i=0;i<alerts.length();i++){
   JSONObject a=alerts.optJSONObject(i);if(a==null)continue;
   if(!"Official".equals(a.optString("trust"))||a.optBoolean("expired")||
      !a.optString("supersededBy","").isEmpty()||"Cancel".equals(a.optString("msgType")))continue;
   String sender=a.optString("sender").toLowerCase(Locale.ROOT),hazard=a.optString("hazard");
   if(!("weather".equals(hazard)||"flood".equals(hazard)))continue;
   if(!("dhm.gov.np".equals(sender)||"hydrology.gov.np".equals(sender)||"ndrrma.gov.np".equals(sender)))continue;
   JSONObject info=object(a,"info"),ne=object(info,"ne"),en=object(info,"en"),np=object(ne,"params"),ep=object(en,"params");
   String id=a.optString("identifier"),start=first(ne.optString("onset"),en.optString("onset"),ne.optString("effective"),en.optString("effective")),
     end=first(ne.optString("expires"),en.optString("expires"),a.optString("expires")),
     issued=first(np.optString("gati:sourceTime"),a.optString("sent")),
     source=first(np.optString("gati:sourceUrl"),ep.optString("gati:sourceUrl"),ne.optString("web"),en.optString("web"));
   String titleNe=first(ne.optString("headline"),en.optString("headline")),titleEn=first(en.optString("headline"),titleNe);
   if(id.isEmpty()||titleNe.isEmpty())continue;
   JSONObject n=new JSONObject().put("id",id).put("agency","ndrrma.gov.np".equals(sender)?"NDRRMA":"DHM")
    .put("eventType",hazard).put("severity",a.optString("severity","Unknown"))
    .put("titleNe",titleNe).put("titleEn",titleEn).put("summaryNe",ne.optString("description"))
    .put("summaryEn",first(en.optString("description"),ne.optString("description")))
    .put("issuedAt",issued).put("validFrom",start).put("validUntil",end).put("sourceUrl",source)
    .put("status","in_effect").put("relay","Gati independent relay");
   if(valid(n,now)&&seen.add(id))out.put(n);
  }
  return new JSONObject().put("status",out.length()>0?"notices_available":"no_verified_active_bulletin")
    .put("items",out).put("relayChecked",true);
 }
 static long time(String iso){
  try{return Instant.parse(iso).toEpochMilli();}catch(Exception ignored){}
  try{return OffsetDateTime.parse(iso).toInstant().toEpochMilli();}catch(Exception ignored){return 0;}
 }
 static boolean valid(JSONObject item,long now) {
  if(item==null)return false;
  String issuer=item.optString("agency");
  if(!("DHM".equals(issuer)||"NDRRMA".equals(issuer)))return false;
  String stage=item.optString("status");
  if(!"in_effect".equals(stage))return false;
  long start=time(item.optString("validFrom")),end=time(item.optString("validUntil"));
  long issued=time(item.optString("issuedAt"));
  String url=item.optString("sourceUrl");
  return start>0&&end>start&&issued>0&&issued<=now+5*60000L
      &&start<=now&&now<end
      &&now-issued<=12L*86400000L&&officialSource(url,issuer);
 }
 static boolean officialSource(String url,String issuer){
  try{
   java.net.URI u=new java.net.URI(url);
   if(!"https".equalsIgnoreCase(u.getScheme())||u.getUserInfo()!=null)return false;
   String h=u.getHost();if(h==null)return false;h=h.toLowerCase(Locale.ROOT);
   if("DHM".equals(issuer)&&(h.equals("dhm.gov.np")||h.equals("www.dhm.gov.np")||h.equals("hydrology.gov.np")||h.equals("www.hydrology.gov.np")))return true;
   if("NDRRMA".equals(issuer)&&(h.equals("ndrrma.gov.np")||h.equals("www.ndrrma.gov.np")||h.equals("bipad.gov.np")||h.equals("bipadportal.gov.np")))return true;
   if(h.equals("x.com")||h.equals("twitter.com")){
    String p=u.getPath().toLowerCase(Locale.ROOT);
    return "DHM".equals(issuer)?p.matches("/(nmd_weather|dhm_floodews)/status/[0-9]+/?"):p.matches("/ndrrma_nepal/status/[0-9]+/?");
   }
  }catch(Exception ignored){}
  return false;
 }
 static JSONArray active(JSONObject root,long now){
  JSONArray raw=root.optJSONArray("items"),valid=new JSONArray();if(raw==null)return valid;
  for(int i=0;i<raw.length();i++){JSONObject o=raw.optJSONObject(i);if(valid(o,now))valid.put(o);}
  return valid;
 }
 static String summary(JSONObject o,boolean english){
  return o.optString(english?"summaryEn":"summaryNe", "");
 }
 static String title(JSONObject o,boolean english){
  return o.optString(english?"titleEn":"titleNe", "");
 }
 static String period(JSONObject o,boolean english){
  return (english?"Starts: ":"सुरु: ")+o.optString("validFrom","—")
      +"\n"+(english?"Ends: ":"समाप्त: ")+o.optString("validUntil","—");
 }
}