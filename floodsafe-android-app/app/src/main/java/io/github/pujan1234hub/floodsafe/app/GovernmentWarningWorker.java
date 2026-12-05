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
import android.os.Build;
import android.net.Uri;
import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import org.json.JSONArray;
import org.json.JSONObject;

/** Only sends source-linked government bulletin updates, not fabricated gauge thresholds. */
public final class GovernmentWarningWorker extends Worker {
 public GovernmentWarningWorker(@NonNull Context c,@NonNull WorkerParameters p){super(c,p);}
 @NonNull @Override public Result doWork(){
  Context app=getApplicationContext();
  if(Build.VERSION.SDK_INT>=33&&app.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return Result.success();
  try{
   JSONObject j=GovernmentNotices.fetch();
   JSONArray a=GovernmentNotices.active(j,System.currentTimeMillis());
   SharedPreferences p=app.getSharedPreferences("fs-gov-notices",Context.MODE_PRIVATE);
   java.util.TreeSet<String> keys=new java.util.TreeSet<>();
   for(int i=0;i<a.length();i++){JSONObject n=a.optJSONObject(i);if(n!=null)keys.add(n.optString("id")+":"+n.optString("issuedAt"));}
   String now=android.text.TextUtils.join("|",keys);
   if(now.isEmpty()){
      NotificationManager notifications=(NotificationManager)app.getSystemService(Context.NOTIFICATION_SERVICE);
      if(notifications!=null)notifications.cancel(1402);
      p.edit().putString("latest","").apply();
      return Result.success();
   }
   if(now.equals(p.getString("latest","")))return Result.success();
   java.util.Set<String> delivered=new java.util.HashSet<>(p.getStringSet("delivered_v101",java.util.Collections.emptySet()));
   if(delivered.containsAll(keys)){p.edit().putString("latest",now).apply();return Result.success();}
   JSONObject first=null;long newest=Long.MIN_VALUE;
   for(int i=0;i<a.length();i++){JSONObject n=a.optJSONObject(i);if(n==null)continue;String key=n.optString("id")+":"+n.optString("issuedAt");long issued=GovernmentNotices.time(n.optString("issuedAt"));if(!delivered.contains(key)&&issued>newest){first=n;newest=issued;}}
   if(first==null)return Result.success();
   String link=first.optString("sourceUrl",GovernmentNotices.DIRECT_DHM);
   // Mark after notification only, not after a failed fetch.
   NotificationManager m=(NotificationManager)app.getSystemService(Context.NOTIFICATION_SERVICE);
   if(m==null)return Result.retry();
   if(!m.areNotificationsEnabled())return Result.success();
   final String channel=FloodSafeSounds.channel(app,false,false);
   PendingIntent open=PendingIntent.getActivity(app,1402,new Intent(app,NativeFullActivity.class).putExtra(NativeFullActivity.EXTRA_OPEN_HOME,true).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP),
    PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
   boolean english=app.getSharedPreferences("floodsafe-native-full",Context.MODE_PRIVATE).getBoolean("lang_en",false);
   String title=first.optString("agency")+" · "+(english?"Official government advisory":"सरकारी सूचना");
   String body=GovernmentNotices.title(first,english);
   Notification.Builder b=Build.VERSION.SDK_INT>=26?new Notification.Builder(app,channel):new Notification.Builder(app);
   b.setSmallIcon(R.drawable.ic_floodsafe).setContentTitle(title).setContentText(body)
    .setStyle(new Notification.BigTextStyle().bigText(body+"\n"+GovernmentNotices.period(first,english)+"\n"+(english?"Verify the original government publication.":"मूल सरकारी प्रकाशनबाट पुष्टि गर्नुहोस्।")));
   // Android automatically removes a stale bulletin notification at its validity end,
   // even if background WorkManager is delayed or the user never taps the notice.
   if(Build.VERSION.SDK_INT>=26){
      long maxExpiry=0L;
      for(int i=0;i<a.length();i++){
         JSONObject item=a.optJSONObject(i);
         if(item!=null)maxExpiry=Math.max(maxExpiry,GovernmentNotices.time(item.optString("validUntil")));
      }
      if(maxExpiry>System.currentTimeMillis())b.setTimeoutAfter(maxExpiry-System.currentTimeMillis());
   }
   b
    .setAutoCancel(true).setContentIntent(open);
   m.notify(1402,b.build());delivered.addAll(keys);
   delivered.removeIf(k->k.length()>600);
   if(delivered.size()>512){delivered.clear();delivered.addAll(keys);}
   p.edit().putString("latest",now).putStringSet("delivered_v101",delivered).apply();
   return Result.success();
  }catch(Exception e){return Result.retry();}
 }
}