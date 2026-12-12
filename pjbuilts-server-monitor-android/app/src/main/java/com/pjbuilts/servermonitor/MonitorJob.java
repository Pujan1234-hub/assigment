package com.pjbuilts.servermonitor;
import android.app.*;
import android.app.job.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.os.Build;
import org.json.*;
public class MonitorJob extends JobService {
 static final int ID=8794;
 static void schedule(Context c){JobScheduler s=c.getSystemService(JobScheduler.class);s.schedule(new JobInfo.Builder(ID,new ComponentName(c,MonitorJob.class)).setPeriodic(15*60*1000L).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build());}
 static void cancel(Context c){c.getSystemService(JobScheduler.class).cancel(ID);}
 static boolean permitted(Context c){return Build.VERSION.SDK_INT<33||c.checkSelfPermission("android.permission.POST_NOTIFICATIONS")==PackageManager.PERMISSION_GRANTED;}
 volatile boolean stopped;
 @Override public boolean onStartJob(JobParameters p){stopped=false;new Thread(()->{try{String token=Client.token(this);if(token.isEmpty())return;String state="ok";try{JSONObject j=Client.fetch(token);JSONArray a=j.optJSONArray("services");if(a.length()!=6)state="degraded";for(int i=0;i<a.length();i++){JSONObject s=a.getJSONObject(i);if(!"Running".equalsIgnoreCase(s.optString("taskState"))||(!s.isNull("portReachable")&&!s.optBoolean("portReachable")))state="degraded";}}catch(Exception e){state=e.getMessage()!=null&&e.getMessage().equals("HTTP 401")?"auth":"unreachable";}
 if(stopped||!token.equals(Client.token(this)))return;
 android.content.SharedPreferences prefs=getSharedPreferences("private",0);if(!prefs.getBoolean("alerts",false))return;
 String previous=prefs.getString("lastState","");prefs.edit().putString("lastState",state).apply();if(!state.equals(previous)&&(!state.equals("ok")||!previous.isEmpty())&&permitted(this)){NotificationManager nm=getSystemService(NotificationManager.class);nm.createNotificationChannel(new NotificationChannel("server","Server status",NotificationManager.IMPORTANCE_DEFAULT));String msg=state.equals("ok")?"Server reachable; services reported running.":state.equals("auth")?"Monitor authentication failed.":state.equals("degraded")?"One or more services report a problem.":"Cannot reach monitor; check connection or Dell server.";PendingIntent pi=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);nm.notify(ID,new Notification.Builder(this,"server").setSmallIcon(R.drawable.ic_monitor).setContentTitle("PJBUILTS Server Monitor").setContentText(msg).setStyle(new Notification.BigTextStyle().bigText(msg)).setContentIntent(pi).setAutoCancel(true).build());}
 }finally{if(!stopped)jobFinished(p,false);}}).start();return true;}
 @Override public boolean onStopJob(JobParameters p){stopped=true;return false;}
}
