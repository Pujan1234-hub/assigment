package com.pjbuilts.floodsafehomelab;
import android.Manifest;
import android.app.Activity;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.View;
import android.widget.*;
public final class MainActivity extends Activity {
 private final Handler handler=new Handler(Looper.getMainLooper());
 private LocationManager manager;private LocationListener listener;private TextView status,message;private CheckBox consent;private Button save,remove;private HomeStore store;private boolean running=false;
 private int dp(int v){return Math.round(v*getResources().getDisplayMetrics().density);}
 private TextView text(String s,int size,int color,boolean bold){TextView v=new TextView(this);v.setText(s);v.setTextSize(size);v.setTextColor(color);if(bold)v.setTypeface(Typeface.DEFAULT,Typeface.BOLD);v.setPadding(0,dp(6),0,dp(6));return v;}
 private GradientDrawable bg(int color){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(14));return d;}
 private Button button(String s){Button b=new Button(this);b.setText(s);b.setAllCaps(false);b.setTextSize(16);return b;}
 @Override public void onCreate(Bundle b){super.onCreate(b);getWindow().setStatusBarColor(0xff142c42);store=new HomeStore(this);manager=(LocationManager)getSystemService(LOCATION_SERVICE);
 ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);LinearLayout panel=new LinearLayout(this);panel.setOrientation(LinearLayout.VERTICAL);panel.setPadding(dp(20),dp(20),dp(20),dp(20));panel.setBackgroundColor(0xfff8f4eb);scroll.addView(panel);setContentView(scroll);
 panel.addView(text("PJBUILTS  /  PRIVATE LAB",12,0xff82652d,true));panel.addView(text("FloodSafe Home Location",25,0xff142c42,true));panel.addView(text("TEST ONLY • No flood alerts or monitoring",14,0xff9b481b,true));
 panel.addView(text("Save a test location using GPS while you are physically at the place you want to save. Your coordinates stay on this device, encrypted with Android Keystore. No upload, background tracking, or emergency dispatch.",15,0xff243b4d,false));
 status=text("",17,0xff142c42,true);status.setBackground(bg(0xffe7e9df));status.setPadding(dp(12),dp(12),dp(12),dp(12));panel.addView(status);
 consent=new CheckBox(this);consent.setText("I agree to save this test location on my device.");consent.setTextColor(0xff142c42);panel.addView(consent);
 save=button("Save / replace test location");panel.addView(save);remove=button("Remove saved location");panel.addView(remove);
 message=text("",14,0xff344e63,false);panel.addView(message);panel.addView(text("Nepal boundary and affected river verification are not connected in this lab. A saved location is not an approved alert target. Reconfirm after 90 days.",13,0xff6c532b,false));
 save.setOnClickListener(v->{if(!consent.isChecked()){message.setText("Tick the consent box first.");return;}if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},41);}else capture();});
 remove.setOnClickListener(v->{cancel();try{store.remove();consent.setChecked(false);message.setText("Saved location and encryption key removed.");}catch(Exception e){message.setText("Removal could not be confirmed. Try again.");}refresh();});refresh();
 }
 private void refresh(){try{long saved=store.savedAt();status.setText(saved==0?"No test location saved":HomePolicy.expired(saved,System.currentTimeMillis())?"Saved location expired — reconfirm":"Test location saved • encrypted locally");}catch(Exception e){status.setText("Saved location unavailable — remove or replace");}}
 private final Runnable timeout=()->{cancel();message.setText("Accurate GPS unavailable. Move outdoors and try again.");};
 @Override public void onRequestPermissionsResult(int r,String[] p,int[] g){super.onRequestPermissionsResult(r,p,g);if(r==41){if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED&&consent.isChecked())capture();else message.setText("Precise location permission is required for this test.");}}
 private void capture(){cancel();if(!consent.isChecked())return;if(manager==null||!manager.isProviderEnabled(LocationManager.GPS_PROVIDER)){message.setText("Turn on device GPS and retry.");return;}
 running=true;save.setEnabled(false);message.setText("Waiting for a fresh accurate GPS fix…");
 listener=new LocationListener(){@Override public void onLocationChanged(Location l){if(!running)return;if(!HomePolicy.acceptable(l.getLatitude(),l.getLongitude(),l.hasAccuracy()?l.getAccuracy():Float.NaN,SystemClock.elapsedRealtimeNanos()-l.getElapsedRealtimeNanos(),consent.isChecked(),LocationManager.GPS_PROVIDER.equals(l.getProvider())&&!l.isFromMockProvider()))return;cancel();try{store.save(l.getLatitude(),l.getLongitude(),l.getAccuracy(),System.currentTimeMillis());consent.setChecked(false);message.setText("Test location saved. No alert enabled.");}catch(Exception e){message.setText("Could not save securely.");}refresh();}};
 try{manager.requestLocationUpdates(LocationManager.GPS_PROVIDER,1000,0,listener,Looper.getMainLooper());handler.postDelayed(timeout,45000);}catch(Exception e){cancel();message.setText("GPS unavailable or permission denied.");}}
 private void cancel(){running=false;handler.removeCallbacks(timeout);if(listener!=null&&manager!=null){try{manager.removeUpdates(listener);}catch(Exception ignored){}listener=null;}if(save!=null)save.setEnabled(true);}
 @Override protected void onStop(){cancel();super.onStop();}
}