package io.github.pujan1234hub.floodsafe.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.media.AudioAttributes;
import android.net.Uri;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.Map;

/** Displays verified push messages while the app is closed, with local river filtering. */
public final class FloodSafeMessagingService extends FirebaseMessagingService {
    private static final String CHANNEL_ID = "official_nepal_alerts_v3";
    private static final String SERVICE_CHANNEL_ID = "floodsafe_service_notices_v1";
    private static final double DEFAULT_RIVER_RADIUS_KM = 2d;
    private static final String PUSH_PREFS = "floodsafe_push_guard";
    private static final long MAX_RIVER_AGE_MS = 10L * 60L * 1000L;
    private static final long FUTURE_TOLERANCE_MS = 5L * 60L * 1000L;
    private static final long WARNING_REPEAT_MS = 90L * 60L * 1000L;
    private static final long DANGER_REPEAT_MS = 30L * 60L * 1000L;
    private static final double MATERIAL_RISE_METRES = 0.20d;
    private double acceptedRiverDistanceKm = Double.NaN;
    private boolean acceptedByRiverGeometry;

    @Override public void onMessageReceived(RemoteMessage message) {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        Map<String,String> data=message.getData();
        if("earthquake_v101".equals(data.get("kind"))){NepalEarthquakeAlerts.fromPush(this,data);return;}
        boolean riverAlert="river_alert".equals(data.get("kind")); boolean serviceNotice="app_notice".equals(data.get("kind")); acceptedRiverDistanceKm=Double.NaN; acceptedByRiverGeometry=false; if(riverAlert&&!acceptNearbyRiver(data))return;
        if(riverAlert && "danger".equals(safe(data.get("stage")))) {
            // Never play from an unverified or delayed push payload. Recheck official data.
            try {
                SharedPreferences monitor=getSharedPreferences(RainAlertWorker.PREFS,Context.MODE_PRIVATE);
                double lat=Double.longBitsToDouble(monitor.getLong("lat",Double.doubleToRawLongBits(Double.NaN)));
                double lon=Double.longBitsToDouble(monitor.getLong("lon",Double.doubleToRawLongBits(Double.NaN)));
                EmergencyDangerAlerts.observeFeed(this,OfficialStationFeeds.rivers(),lat,lon);
            } catch(Exception ignored) { }
            return;
        }
        String title="FloodSafe Nepal alert",body="Open FloodSafe Nepal for current official information.";
        if(message.getNotification()!=null){if(message.getNotification().getTitle()!=null)title=message.getNotification().getTitle();if(message.getNotification().getBody()!=null)body=message.getNotification().getBody();}
        if(data.containsKey("title"))title=data.get("title");if(data.containsKey("body"))body=data.get("body");
        if(riverAlert&&Double.isFinite(acceptedRiverDistanceKm)){String stage=safe(data.get("stage")),river=safe(data.get("river_name")),level=safe(data.get("water_level"));title="danger".equals(stage)?"🚨 नजिकको नदी खतरा चेतावनी":"⚠️ नजिकको नदी चेतावनी";body=(river.isEmpty()?"Official river station":river)+" • "+String.format(Locale.US,"%.1f km",acceptedRiverDistanceKm)+(acceptedByRiverGeometry?" नदी किनारबाट":"")+(level.isEmpty()?"":" • "+level+" m")+" • BIPAD/DHM official";}
        NotificationManager manager=getSystemService(NotificationManager.class);if(manager==null)return;
        boolean dangerAlarm=false; // danger handled above by the shared dispatcher
        String alertChannel=FloodSafeSounds.channel(this,dangerAlarm,riverAlert);
        Intent launch=new Intent(this, NativeFullActivity.class).putExtra(NativeFullActivity.EXTRA_OPEN_HOME,true).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);PendingIntent open=PendingIntent.getActivity(this,0,launch,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);android.app.Notification.Builder builder=Build.VERSION.SDK_INT>=26?new android.app.Notification.Builder(this,alertChannel):new android.app.Notification.Builder(this);android.app.Notification notification=builder.setSmallIcon(R.drawable.ic_floodsafe).setContentTitle(title).setContentText(body).setStyle(new android.app.Notification.BigTextStyle().bigText(body)).setAutoCancel(true).setContentIntent(open).build();manager.notify((int)(System.currentTimeMillis()&0x7fffffff),notification);
    }

    // A pushed stage may lag behind the official portal. Only play the
    // emergency tone when the same station still reports recent DANGER.
    private boolean confirmCurrentDanger(Map<String,String> data){
        try{
            org.json.JSONObject feed=OfficialStationFeeds.rivers();
            String source=feed.optString("activeObservationSource");
            if(!"bipad".equals(source)&&!"dhm".equals(source))return false;
            org.json.JSONArray rows=feed.optJSONArray("results");
            String station=safe(data.get("station_id"));
            long now=System.currentTimeMillis();
            if(rows==null||station.isEmpty())return false;
            for(int i=0;i<rows.length();i++){
                org.json.JSONObject row=rows.optJSONObject(i);
                if(row==null||!station.equals(row.optString("stationSeriesId")))continue;
                long at=parseTime(row.optString("waterLevelOn"));
                return at>0&&now-at<=MAX_RIVER_AGE_MS&&at-now<=FUTURE_TOLERANCE_MS&&Double.isFinite(row.optDouble("waterLevel",Double.NaN))&&"danger".equals(OfficialStationFeeds.officialStage(row.optString("_officialStatus")));
            }
        }catch(Exception ignored){}
        return false;
    }
    private boolean acceptNearbyRiver(Map<String,String> data){
        double stationLat=number(data.get("lat")),stationLon=number(data.get("lon"));if(!Double.isFinite(stationLat)||!Double.isFinite(stationLon)||!insideNepal(stationLat,stationLon))return false;
        SharedPreferences monitor=getSharedPreferences(RainAlertWorker.PREFS,Context.MODE_PRIVATE);if(!monitor.getBoolean("enabled",false)||!monitor.getBoolean("follow_device",false))return false;
        double homeLat=Double.longBitsToDouble(monitor.getLong("lat",Double.doubleToRawLongBits(Double.NaN))),homeLon=Double.longBitsToDouble(monitor.getLong("lon",Double.doubleToRawLongBits(Double.NaN)));if(!Double.isFinite(homeLat)||!Double.isFinite(homeLon)||!insideNepal(homeLat,homeLon))return false;
        long locationTime=monitor.getLong("location_time",0L);if(!MonitoringLocationPolicy.freshNepalDeviceLocation(locationTime,System.currentTimeMillis(),homeLat,homeLon))return false;
        String riverName=first(data,"river_name","river","station_name","name");
        double stationDistance=haversineKm(homeLat,homeLon,stationLat,stationLon),riverDistance=NativeRiverRiskDistance.associatedDistanceKm(this,homeLat,homeLon,stationLat,stationLon,riverName);acceptedByRiverGeometry=Double.isFinite(riverDistance);double distance=riverDistance;if(!Double.isFinite(distance)||distance>DEFAULT_RIVER_RADIUS_KM)return false;
        String stage=safe(data.get("stage"));if(!("warning".equals(stage)||"danger".equals(stage)))return false;
        String observed=first(data,"measurement_time","measured_at","observed_at","observation_time","water_level_on","timestamp");long measuredAt=parseTime(observed),now=System.currentTimeMillis();if(measuredAt<=0L||now-measuredAt>MAX_RIVER_AGE_MS||measuredAt-now>FUTURE_TOLERANCE_MS)return false;
        String stationId=safe(data.get("station_id"));if(stationId.isEmpty())return false;
        if("danger".equals(stage)){acceptedRiverDistanceKm=distance;return true;} // central observation-time dedupe
        double currentLevel=number(data.get("water_level"));SharedPreferences guard=getSharedPreferences(PUSH_PREFS,Context.MODE_PRIVATE);String key="river_"+Integer.toHexString(stationId.hashCode()),previousStage=guard.getString(key+"_stage","");double previousLevel=Double.longBitsToDouble(guard.getLong(key+"_level",Double.doubleToRawLongBits(Double.NaN)));long previousAt=guard.getLong(key+"_at",0L);boolean stageChanged=!stage.equals(previousStage),escalated="danger".equals(stage)&&!"danger".equals(previousStage),materiallyRisen=Double.isFinite(currentLevel)&&Double.isFinite(previousLevel)&&currentLevel>=previousLevel+MATERIAL_RISE_METRES;long repeatAfter="danger".equals(stage)?DANGER_REPEAT_MS:WARNING_REPEAT_MS;boolean cooldownExpired=previousAt<=0L||now-previousAt>=repeatAfter;if(!stageChanged&&!materiallyRisen&&!cooldownExpired)return false;if(!escalated&&"warning".equals(stage)&&"danger".equals(previousStage)&&!materiallyRisen&&!cooldownExpired)return false;SharedPreferences.Editor edit=guard.edit().putString(key+"_stage",stage).putLong(key+"_at",now);if(Double.isFinite(currentLevel))edit.putLong(key+"_level",Double.doubleToRawLongBits(currentLevel));edit.apply();acceptedRiverDistanceKm=distance;return true;
    }

    private static String first(Map<String,String> data,String... keys){for(String key:keys){String value=safe(data.get(key));if(!value.isEmpty())return value;}return "";}
    private static long parseTime(String value){if(value==null||value.trim().isEmpty())return -1L;String s=value.trim();try{long n=Long.parseLong(s);return n<10_000_000_000L?n*1000L:n;}catch(Exception ignored){}try{return Instant.parse(s).toEpochMilli();}catch(Exception ignored){}try{return OffsetDateTime.parse(s).toInstant().toEpochMilli();}catch(Exception ignored){}try{return ZonedDateTime.parse(s).toInstant().toEpochMilli();}catch(Exception ignored){}try{return LocalDateTime.parse(s.replace(' ','T'),DateTimeFormatter.ISO_LOCAL_DATE_TIME).atZone(ZoneId.of("Asia/Kathmandu")).toInstant().toEpochMilli();}catch(Exception ignored){return -1L;}}
    private static boolean insideNepal(double lat,double lon){return Double.isFinite(lat)&&Double.isFinite(lon)&&lat>=26.2d&&lat<=30.5d&&lon>=80d&&lon<=88.35d;}
    private static String safe(String value){return value==null?"":value.trim();}private static double number(String value){try{return Double.parseDouble(value==null?"":value.trim());}catch(Exception ignored){return Double.NaN;}}
    private static double haversineKm(double lat1,double lon1,double lat2,double lon2){double r=6371d,dLat=Math.toRadians(lat2-lat1),dLon=Math.toRadians(lon2-lon1);double a=Math.sin(dLat/2d)*Math.sin(dLat/2d)+Math.cos(Math.toRadians(lat1))*Math.cos(Math.toRadians(lat2))*Math.sin(dLon/2d)*Math.sin(dLon/2d);return 2d*r*Math.asin(Math.sqrt(a));}
}
