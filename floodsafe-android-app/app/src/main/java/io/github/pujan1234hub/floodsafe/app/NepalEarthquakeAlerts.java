package io.github.pujan1234hub.floodsafe.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.os.Build;
import android.provider.Settings;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.Map;
import org.json.JSONObject;

/** Unified client-side filter for authenticated FCM and USGS fallback.
 * No GPS exception, no earthquake prediction or guaranteed warning time.
 */
final class NepalEarthquakeAlerts {
    private static final long MAX_AGE = 2 * 60 * 60_000L;
    private static final String PREFS = "floodsafe_quake_v101_seen";
    private static NepalRiverBoundary boundary;
    private NepalEarthquakeAlerts() {}

    static synchronized void fromPush(Context context, Map<String,String> data) {
        try {
            if (!"true".equals(data.get("catalogue_only"))) return;
            accept(context, data.get("source"), data.get("source_id"), data.get("event_id"),
                    Long.parseLong(data.get("occurred_at")), number(data.get("lat")),
                    number(data.get("lon")), number(data.get("magnitude")),
                    number(data.get("depth_km")), number(data.get("mmi")), data.get("epicentre"));
        } catch (RuntimeException ignored) {}
    }
    static double number(String s) {
        try { return Double.parseDouble(s); } catch (Exception e) { return Double.NaN; }
    }
    static boolean duplicate(String source, String sourceId, String canonical, long at,
                             double lat, double lon, double mag, JSONObject other) {
        if (canonical != null && !canonical.isEmpty() && canonical.equals(other.optString("canonical"))) return true;
        if (source.equals(other.optString("source"))) return sourceId.equals(other.optString("sourceId"));
        return Math.abs(at-other.optLong("at")) <= 45_000L
                && EarthquakeAlertWorker.distance(lat,lon,other.optDouble("lat"),other.optDouble("lon")) <= 35d
                && Math.abs(mag-other.optDouble("mag")) <= 0.7d;
    }
    static synchronized void accept(Context context, String source, String sourceId,
                                    String canonical, long at, double lat, double lon,
                                    double mag, double depth, double mmi, String place) {
        Context app=context.getApplicationContext();
        if (!("USGS".equals(source)||"EMSC".equals(source)||"NEMRC".equals(source))
                || sourceId==null||sourceId.isEmpty()||sourceId.length()>256
                || !Double.isFinite(lat)||!Double.isFinite(lon)||!Double.isFinite(mag)
                || mag<0||mag>10) return;
        long now=System.currentTimeMillis();
        if(at<=0||at>now||now-at>MAX_AGE) return;
        if(Build.VERSION.SDK_INT>=33&&app.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return;
        NotificationManager nm=app.getSystemService(NotificationManager.class);
        if(nm==null||!nm.areNotificationsEnabled())return;
        if(!app.getSharedPreferences(RainAlertWorker.PREFS,Context.MODE_PRIVATE).getBoolean("enabled",false))return;
        try{
            if(boundary==null){
                try(InputStream in=app.getAssets().open("floodsafe-nepal/v24/nepal-districts.geojson")){
                    ByteArrayOutputStream out=new ByteArrayOutputStream();
                    byte[] b=new byte[8192];int n;
                    while((n=in.read(b))!=-1){if(out.size()+n>15_000_000)throw new IllegalStateException("Boundary too large");out.write(b,0,n);}
                    boundary=new NepalRiverBoundary(new String(out.toByteArray(),StandardCharsets.UTF_8));
                }
            }
            if(!boundary.contains(lon,lat))return;
            SharedPreferences seen=app.getSharedPreferences(PREFS,Context.MODE_PRIVATE);
            String key=source+":"+sourceId;
            if(seen.contains(key))return;
            // Retain existing USGS seen IDs when upgrading to avoid replaying old events.
            if("USGS".equals(source)&&app.getSharedPreferences("floodsafe_earthquake_seen_v1",Context.MODE_PRIVATE).contains(sourceId))return;
            boolean repeated=false;
            SharedPreferences.Editor edit=seen.edit();
            for(Map.Entry<String,?> entry:seen.getAll().entrySet()){
                if(!(entry.getValue() instanceof String))continue;
                try{
                    JSONObject old=new JSONObject((String)entry.getValue());
                    if(now-old.optLong("at")>3L*86400000L){edit.remove(entry.getKey());continue;}
                    if(duplicate(source,sourceId,canonical,at,lat,lon,mag,old))repeated=true;
                }catch(Exception ignored){}
            }
            JSONObject record=new JSONObject().put("source",source).put("sourceId",sourceId)
                    .put("canonical",canonical==null?"":canonical).put("at",at)
                    .put("lat",lat).put("lon",lon).put("mag",mag);
            if(!edit.putString(key,record.toString()).commit())return;
            if(repeated)return;
            boolean english=app.getSharedPreferences("floodsafe-native-full",Context.MODE_PRIVATE).getBoolean("lang_en",false);
            String district=boundary.districtAt(lon,lat);
            String where=(place==null||place.trim().isEmpty())?(district.isEmpty()?"Nepal":district+", Nepal"):place.substring(0,Math.min(place.length(),160));
            String time=Instant.ofEpochMilli(at).atZone(ZoneId.of("Asia/Kathmandu"))
                    .format(DateTimeFormatter.ofPattern("dd MMM yyyy HH:mm:ss",Locale.ENGLISH))+" NPT";
            String depthText=Double.isFinite(depth)?String.format(Locale.US,"%.1f km",depth):(english?"Unavailable":"उपलब्ध छैन");
            String body=String.format(Locale.US,"M %.1f • %s • %.3f, %.3f",mag,where,lat,lon)
                    +"\n"+(english?"Depth: ":"गहिराइ: ")+depthText+" • "+time+" • "+source
                    +(Double.isFinite(mmi)?String.format(Locale.US," • MMI %.1f",mmi):"")
                    +"\n"+(english?"If shaking: Drop, Cover and Hold On. This is a recorded earthquake, not a prediction.":"कम्पन भएमा: घुँडा टेकेर बस्नुहोस्, ओत लाग्नुहोस् र समातिरहनुहोस्। यो रेकर्ड भएको भूकम्प हो, पूर्वानुमान होइन।");
            String title=english?"Earthquake recorded in Nepal":"नेपालमा भूकम्प रेकर्ड भएको छ";
            int request=0x42000000|(key.hashCode()&0x00ffffff);
            Intent open=new Intent(app,NativeFullActivity.class).putExtra(NativeFullActivity.EXTRA_OPEN_HOME,true)
                    .putExtra("floodsafe_quake_details",body)
                    .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent pi=PendingIntent.getActivity(app,request,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
            boolean strong=(Double.isFinite(mmi)&&mmi>=6)||mag>=6;
            String channel=strong?"floodsafe_quake_strong_v1":"floodsafe_quake_general_v1";
            NotificationChannel ch=new NotificationChannel(channel,strong?"Significant recorded earthquakes":"Recorded earthquakes",strong?NotificationManager.IMPORTANCE_HIGH:NotificationManager.IMPORTANCE_DEFAULT);
            ch.setSound(strong?Settings.System.DEFAULT_NOTIFICATION_URI:
                    android.net.Uri.parse("android.resource://"+app.getPackageName()+"/"+R.raw.floodsafe_soft_chime),
                    new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            ch.enableVibration(strong);nm.createNotificationChannel(ch);
            Notification notice=new Notification.Builder(app,channel).setSmallIcon(R.drawable.ic_floodsafe)
                    .setContentTitle(title).setContentText(body).setStyle(new Notification.BigTextStyle().bigText(body))
                    .setContentIntent(pi).setAutoCancel(true).build();
            nm.notify(request,notice);
        }catch(Exception ignored){}
    }
}
