package com.pjbuilts.servermonitor;
import android.app.*;
import android.os.*;
import android.graphics.Typeface;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.widget.*;
import android.text.InputType;
import java.util.Locale;
import java.util.concurrent.*;
import org.json.*;
public class MainActivity extends Activity {
 final int bg=0xff0c1725, panel=0xff17283d, gold=0xffddbb79, white=0xffeef4fc, muted=0xffa8b9cd, green=0xff66dfa0, red=0xffff9696;
 final Handler h=new Handler(Looper.getMainLooper());final ExecutorService io=Executors.newSingleThreadExecutor();
 LinearLayout page,content;TextView status;String token="";boolean active,busy;int generation=0;
 final Runnable ticker=new Runnable(){public void run(){if(active&&!token.isEmpty()){refresh();h.postDelayed(this,15000);}}};
 int dp(float x){return (int)(x*getResources().getDisplayMetrics().density+.5f);}
 TextView text(String s,int size,int color,boolean bold){TextView t=new TextView(this);t.setText(s);t.setTextSize(size);t.setTextColor(color);if(bold)t.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return t;}
 GradientDrawable shape(int c){GradientDrawable d=new GradientDrawable();d.setColor(c);d.setCornerRadius(dp(16));return d;}
 void add(LinearLayout l,View v){LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.bottomMargin=dp(10);l.addView(v,p);}
 Button button(String s,Runnable r){Button b=new Button(this);b.setText(s);b.setAllCaps(false);b.setTextColor(bg);b.setBackgroundTintList(android.content.res.ColorStateList.valueOf(gold));b.setOnClickListener(v->r.run());return b;}
 LinearLayout card(){LinearLayout l=new LinearLayout(this);l.setOrientation(LinearLayout.VERTICAL);l.setPadding(dp(16),dp(16),dp(16),dp(16));l.setBackground(shape(panel));return l;}
 void base(){ScrollView sc=new ScrollView(this);sc.setFillViewport(true);page=new LinearLayout(this);page.setOrientation(LinearLayout.VERTICAL);page.setPadding(dp(20),dp(24),dp(20),dp(20));page.setBackgroundColor(bg);sc.addView(page);setContentView(sc);add(page,text("PJBUILTS",18,gold,true));add(page,text("Server Monitor",30,white,true));add(page,text("Private • Dell infrastructure",14,muted,false));}
 @Override public void onCreate(Bundle b){super.onCreate(b);getWindow().setStatusBarColor(bg);getWindow().setNavigationBarColor(bg);token=Client.token(this);if(token.isEmpty())login("");else dashboard();}
 @Override public void onResume(){super.onResume();active=true;h.removeCallbacks(ticker);h.post(ticker);}
 @Override public void onPause(){active=false;h.removeCallbacks(ticker);super.onPause();}
 @Override public void onDestroy(){generation++;h.removeCallbacks(ticker);io.shutdownNow();super.onDestroy();}
 void login(String message){generation++;token="";busy=false;base();LinearLayout c=card();add(c,text("Secure access",22,white,true));add(c,text("Enter your private monitor token once. It is encrypted on this phone.",15,muted,false));EditText e=new EditText(this);e.setSingleLine(true);e.setTextColor(white);e.setHintTextColor(muted);e.setHint("64-character monitor token");e.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);add(c,e);TextView info=text(message,14,red,false);add(c,info);add(c,button("Connect",()->{String v=e.getText().toString().trim();if(!v.matches("[a-fA-F0-9]{64}")){info.setText("Check the monitor token format.");return;}if(busy)return;busy=true;info.setText("Connecting…");final int g=generation;io.execute(()->{try{Client.fetch(v);Client.save(this,v);runOnUiThread(()->{if(g!=generation)return;busy=false;token=v;dashboard();h.removeCallbacks(ticker);h.post(ticker);});}catch(Exception x){runOnUiThread(()->{if(g!=generation)return;busy=false;info.setText("Connection failed. Check token and network.");});}});}));add(page,c);}
 void dashboard(){base();status=text("Connecting…",20,muted,true);add(page,status);add(page,button("Refresh now",this::refresh));boolean enabled=getSharedPreferences("private",0).getBoolean("alerts",false);add(page,button(enabled?"Disable background alerts":"Enable background alerts",()->{if(getSharedPreferences("private",0).getBoolean("alerts",false)){getSharedPreferences("private",0).edit().putBoolean("alerts",false).apply();MonitorJob.cancel(this);dashboard();refresh();}else if(!MonitorJob.permitted(this)){requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},42);}else enable();}));content=new LinearLayout(this);content.setOrientation(LinearLayout.VERTICAL);add(page,content);add(page,text("Background checks are scheduled by Android (15 min or longer). Unreachable is not proof of a server shutdown.",13,muted,false));add(page,button("Lock & forget token",()->{MonitorJob.cancel(this);Client.clear(this);h.removeCallbacks(ticker);login("");}));}
 void enable(){getSharedPreferences("private",0).edit().putBoolean("alerts",true).remove("lastState").apply();MonitorJob.schedule(this);dashboard();refresh();}
 @Override public void onRequestPermissionsResult(int r,String[] p,int[] g){super.onRequestPermissionsResult(r,p,g);if(r==42&&!token.isEmpty()&&MonitorJob.permitted(this))enable();}
 void refresh(){if(busy||token.isEmpty())return;busy=true;final String t=token;final int g=generation;io.execute(()->{try{JSONObject j=Client.fetch(t);runOnUiThread(()->{if(g!=generation)return;busy=false;render(j);});}catch(Exception e){runOnUiThread(()->{if(g!=generation)return;busy=false;status.setText("Monitor unreachable • last data may be stale");status.setTextColor(red);});}});}
 String pct(JSONObject j,String k){if(j==null||j.isNull(k))return "Unavailable";return String.format(Locale.UK,"%.1f%%",j.optDouble(k));}
 String gib(double b){return String.format(Locale.UK,"%.1f GB",b/1073741824.0);}
 void metric(String name,String value,String sub){LinearLayout c=card();add(c,text(name,14,muted,false));add(c,text(value,27,white,true));if(!sub.isEmpty())add(c,text(sub,13,muted,false));add(content,c);}
 void render(JSONObject j){status.setText("● MONITOR REACHABLE");status.setTextColor(green);content.removeAllViews();metric("CPU usage",pct(j,"cpuPercent"),"Live server reading");JSONObject r=j.optJSONObject("ram");metric("RAM usage",pct(r,"usedPercent"),r==null?"":gib(r.optDouble("freeBytes",0))+" free / "+gib(r.optDouble("totalBytes",0)));JSONObject d=j.optJSONObject("disk");metric("System disk",d==null?"Unavailable":gib(d.optDouble("freeBytes",0))+" free",d==null?"":gib(d.optDouble("totalBytes",0))+" total");long u=j.optLong("uptimeSeconds",0);metric("Server uptime",(u/86400)+"d "+(u%86400/3600)+"h "+(u%3600/60)+"m","");add(content,text("SERVICE STATUS",15,gold,true));JSONArray a=j.optJSONArray("services");for(int i=0;i<a.length();i++){JSONObject s=a.optJSONObject(i);if(s==null)continue;String st=s.optString("taskState","Unknown");boolean ok=st.equalsIgnoreCase("Running")&&(s.isNull("portReachable")||s.optBoolean("portReachable"));LinearLayout c=card();add(c,text(s.optString("name"),18,white,true));add(c,text(st+(s.isNull("portReachable")?"":s.optBoolean("portReachable")?" • port reachable":" • port unavailable"),14,ok?green:red,false));add(content,c);}add(content,text("Service snapshot: "+j.optString("observedAt","Unavailable"),12,muted,false));}
}
