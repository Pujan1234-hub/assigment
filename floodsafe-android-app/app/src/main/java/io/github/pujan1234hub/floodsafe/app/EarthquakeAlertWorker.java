package io.github.pujan1234hub.floodsafe.app;
import android.Manifest;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.SystemClock;
import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import org.json.JSONObject;
import org.json.JSONArray;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.Map;

/** Post-event catalogue notifications, not an earthquake early-warning or prediction system. */
public final class EarthquakeAlertWorker extends Worker {
    private static final String FEED="https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson";
    private static final long MAX_AGE=2L*60L*60L*1000L;
    private static long lastAttempt=-1L;
    public EarthquakeAlertWorker(@NonNull Context c,@NonNull WorkerParameters p){super(c,p);}
    @NonNull @Override public Result doWork(){try{poll(getApplicationContext());return Result.success();}catch(Exception e){return Result.retry();}}
    static synchronized void poll(Context app)throws Exception{
        SharedPreferences monitoring=app.getSharedPreferences(RainAlertWorker.PREFS,Context.MODE_PRIVATE);
        if(!monitoring.getBoolean("enabled",false))return;
        if(Build.VERSION.SDK_INT>=33&&app.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return;
        NotificationManager nm=app.getSystemService(NotificationManager.class);
        if(nm==null||!nm.areNotificationsEnabled())return;
        long elapsed=SystemClock.elapsedRealtime();
        if(lastAttempt>=0&&elapsed-lastAttempt<60_000L)return;lastAttempt=elapsed;
        JSONObject catalog=fetch();JSONArray events=catalog.optJSONArray("features");if(events==null)throw new IllegalStateException("Earthquake feed unavailable");
        for(int i=0;i<events.length();i++){
            JSONObject event=events.optJSONObject(i);if(event==null)continue;
            JSONObject p=event.optJSONObject("properties"),g=event.optJSONObject("geometry");
            if(p==null||g==null||!"earthquake".equals(p.optString("type")))continue;
            JSONArray xy=g.optJSONArray("coordinates");if(xy==null||xy.length()<2)continue;
            NepalEarthquakeAlerts.accept(app,"USGS",event.optString("id"),"",p.optLong("time"),
                    xy.optDouble(1,Double.NaN),xy.optDouble(0,Double.NaN),p.optDouble("mag",Double.NaN),
                    xy.optDouble(2,Double.NaN),p.optDouble("mmi",Double.NaN),p.optString("place"));
        }
    }
    private static JSONObject fetch()throws Exception{HttpURLConnection c=(HttpURLConnection)new URL(FEED).openConnection();c.setConnectTimeout(10000);c.setReadTimeout(15000);c.setRequestProperty("Accept","application/geo+json, application/json");try{if(c.getResponseCode()!=200)throw new IllegalStateException("Earthquake feed unavailable");try(InputStream in=c.getInputStream()){return new JSONObject(read(in,4_000_000));}}finally{c.disconnect();}}
    private static String read(InputStream in,int max)throws Exception{ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] b=new byte[8192];int n;while((n=in.read(b))!=-1){if(out.size()+n>max)throw new IllegalStateException("Feed too large");out.write(b,0,n);}return new String(out.toByteArray(),StandardCharsets.UTF_8);}
    static double distance(double a,double o,double b,double p){double x=Math.toRadians(b-a),y=Math.toRadians(p-o),v=Math.sin(x/2)*Math.sin(x/2)+Math.cos(Math.toRadians(a))*Math.cos(Math.toRadians(b))*Math.sin(y/2)*Math.sin(y/2);return 6371d*2*Math.asin(Math.sqrt(Math.max(0d,Math.min(1d,v))));}
}
