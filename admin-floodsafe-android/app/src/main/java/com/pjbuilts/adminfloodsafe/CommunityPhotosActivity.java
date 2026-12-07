package com.pjbuilts.adminfloodsafe;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.InputType;
import android.util.Base64;
import android.view.View;
import android.widget.*;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class CommunityPhotosActivity extends Activity {
    private static final String BASE="https://photos.pjbuilts.com/api/admin/";
    private static final int PAPER=0xfff9f7f2, INK=0xff172a36, MUTED=0xff656f71, GOLD=0xffbc934b;
    private final ExecutorService executor=Executors.newSingleThreadExecutor();
    private String secret="";
    private int page=0;
    private boolean busy=false;
    private LinearLayout root,items,controls;
    private EditText password;
    private TextView status;
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().setStatusBarColor(PAPER);getWindow().setNavigationBarColor(PAPER);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);scroll.setBackgroundColor(PAPER);
        root=column();root.setPadding(dp(19),dp(20),dp(19),dp(32));scroll.addView(root);setContentView(scroll);
        button(root,"← Back to Admin FloodSafe",false).setOnClickListener(v->finish());
        root.addView(text("PJBUILTS / COMMUNITY",12,GOLD,true),space(18,4));
        root.addView(text("Community Photo Inbox",26,INK,true),space(0,6));
        root.addView(text("Only publish photos that you have reviewed. These photos are decorative, not live weather images.",13,MUTED,false),space(0,12));
        LinearLayout login=card(root);
        password=new EditText(this);password.setSingleLine(true);password.setHint("Existing photo admin secret");
        password.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
        login.addView(password,space(0,6));
        button(login,"Open inbox",true).setOnClickListener(v->{
            if(busy)return;String s=password.getText().toString();
            if(s.length()<32){status.setText("Enter your existing photo admin secret.");return;}
            secret=s;password.setText("");page=0;load();
        });
        button(login,"Lock inbox",false).setOnClickListener(v->{if(!busy)lock();});
        status=text("Locked. Enter the photo admin secret.",13,MUTED,false);login.addView(status,space(9,0));
        controls=card(root);
        button(controls,"Refresh submissions",true).setOnClickListener(v->load());
        button(controls,"Restore original mountain",false).setOnClickListener(v->confirm("restore",null));
        LinearLayout nav=new LinearLayout(this);controls.addView(nav,space(0,0));
        Button prev=navButton(nav,"Previous"),next=navButton(nav,"Next");
        prev.setOnClickListener(v->{if(!busy&&page>0){page--;load();}});
        next.setOnClickListener(v->{if(!busy&&page<19){page++;load();}});
        items=column();root.addView(items,space(0,0));controls.setVisibility(View.GONE);
    }
    private int dp(float n){return (int)(n*getResources().getDisplayMetrics().density+.5f);}
    private LinearLayout column(){LinearLayout l=new LinearLayout(this);l.setOrientation(LinearLayout.VERTICAL);return l;}
    private LinearLayout.LayoutParams space(int top,int bottom){LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.setMargins(0,dp(top),0,dp(bottom));return p;}
    private GradientDrawable background(int color,int line){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(14));if(line!=0)d.setStroke(dp(1),line);return d;}
    private LinearLayout card(LinearLayout parent){LinearLayout c=column();c.setPadding(dp(15),dp(15),dp(15),dp(15));c.setBackground(background(Color.WHITE,0xffe8e0cf));parent.addView(c,space(4,12));return c;}
    private TextView text(String s,int size,int color,boolean bold){TextView t=new TextView(this);t.setText(s);t.setTextSize(size);t.setTextColor(color);if(bold)t.setTypeface(null,Typeface.BOLD);return t;}
    private Button style(String label,boolean primary){Button b=new Button(this);b.setAllCaps(false);b.setText(label);b.setTextSize(14);b.setTextColor(primary?Color.WHITE:INK);b.setMinHeight(dp(46));b.setBackground(background(primary?INK:0xfff2e8d2,0));return b;}
    private Button button(LinearLayout p,String label,boolean primary){Button b=style(label,primary);p.addView(b,space(7,2));return b;}
    private Button navButton(LinearLayout p,String label){Button b=style(label,false);LinearLayout.LayoutParams a=new LinearLayout.LayoutParams(0,-2,1);a.setMargins(dp(3),dp(8),dp(3),0);p.addView(b,a);return b;}
    private void lock(){secret="";password.setText("");items.removeAllViews();controls.setVisibility(View.GONE);status.setText("Locked.");}
    private interface Task{JSONObject run(String token)throws Exception;}
    private interface Result{void show(JSONObject data)throws Exception;}
    private void run(Task task,Result result){
        if(busy)return;if(secret.isEmpty()){status.setText("Unlock the photo inbox first.");return;}
        busy=true;status.setText("Working…");final String token=secret;
        executor.execute(()->{
            try{
                JSONObject data=task.run(token);
                runOnUiThread(()->{if(isFinishing()||isDestroyed())return;busy=false;try{result.show(data);}catch(Exception e){status.setText("Unable to display response.");}});
            }catch(Exception e){
                final String message=e.getMessage();
                runOnUiThread(()->{if(isFinishing()||isDestroyed())return;busy=false;if(message!=null&&message.startsWith("HTTP 401")){lock();status.setText("Incorrect photo admin secret. Try again.");}else status.setText("Request failed: "+(message==null?"Connection error":message));});
            }
        });
    }
    private void load(){
        run(token->api("list?page="+page,null,token),data->{
            JSONArray list=data.getJSONArray("photos");String active=data.optString("active","");
            if("null".equals(active))active="";
            items.removeAllViews();controls.setVisibility(View.VISIBLE);
            status.setText("Page "+(page+1)+" · "+list.length()+" submissions · "+(active.isEmpty()?"Original mountain":"Community photo live"));
            if(list.length()==0){LinearLayout c=card(items);c.addView(text("No photos on this page.",15,MUTED,false));}
            for(int i=0;i<list.length();i++){JSONObject photo=list.getJSONObject(i);addPhoto(photo,photo.optString("id").equals(active));}
        });
    }
    private void addPhoto(JSONObject p,boolean active){
        final String id=p.optString("id");LinearLayout c=card(items);
        c.addView(text(p.optString("photographer")+(active?"  · LIVE":""),19,INK,true),space(0,5));
        c.addView(text(p.optString("place")+", "+p.optString("district")+"\n"+p.optString("created_at"),13,MUTED,false),space(0,8));
        ImageView image=new ImageView(this);image.setAdjustViewBounds(true);image.setScaleType(ImageView.ScaleType.FIT_CENTER);image.setMaxHeight(dp(330));image.setVisibility(View.GONE);c.addView(image,space(0,5));
        Button view=button(c,"View photo",false);
        Button publish=button(c,active?"Currently published":"Publish photo",true);publish.setEnabled(false);
        Button reject=button(c,"Reject / delete",false);reject.setEnabled(!active);
        view.setOnClickListener(v->run(token->api("image?id="+id,null,token),data->{
            byte[] bytes=Base64.decode(data.getString("image_base64"),Base64.DEFAULT);
            if(bytes.length>512*1024)throw new IOException("Image too large");
            BitmapFactory.Options opts=new BitmapFactory.Options();opts.inJustDecodeBounds=true;BitmapFactory.decodeByteArray(bytes,0,bytes.length,opts);
            if(opts.outWidth<1||opts.outHeight<1||opts.outWidth>1920||opts.outHeight>1920)throw new IOException("Invalid dimensions");
            opts.inJustDecodeBounds=false;Bitmap bitmap=BitmapFactory.decodeByteArray(bytes,0,bytes.length,opts);if(bitmap==null)throw new IOException("Invalid image");
            image.setImageBitmap(bitmap);image.setVisibility(View.VISIBLE);publish.setEnabled(!active);status.setText("Photo ready for review.");
        }));
        publish.setOnClickListener(v->confirm("publish",id));reject.setOnClickListener(v->confirm("reject",id));
    }
    private void confirm(String action,String id){
        if(busy||secret.isEmpty())return;
        String title=action.equals("publish")?"Publish dashboard photo?":action.equals("reject")?"Delete submission?":"Restore original mountain?";
        String message=action.equals("publish")?"The selected photo will appear on FloodSafe Nepal dashboards when they refresh.":action.equals("reject")?"This permanently deletes the selected submission.":"All users will return to the original dashboard landscape when they refresh.";
        new AlertDialog.Builder(this).setTitle(title).setMessage(message).setNegativeButton("Cancel",null).setPositiveButton("Confirm",(d,w)->run(token->{
            JSONObject data=new JSONObject().put("action",action);if(id!=null)data.put("id",id);return api("action",data,token);
        },data->{if(!data.optBoolean("ok"))throw new IOException("Not confirmed");load();})).show();
    }
    private JSONObject api(String path,JSONObject data,String token)throws Exception{
        HttpURLConnection c=(HttpURLConnection)new URL(BASE+path).openConnection();
        try{
            c.setInstanceFollowRedirects(false);c.setConnectTimeout(12000);c.setReadTimeout(25000);
            c.setRequestProperty("Authorization","Bearer "+token);c.setRequestProperty("Accept","application/json");c.setRequestProperty("Cache-Control","no-cache");
            c.setRequestProperty("User-Agent","Admin-FloodSafe-Android/1.4 CommunityPhotos");
            c.setRequestMethod(data==null?"GET":"POST");
            if(data!=null){byte[] body=data.toString().getBytes(StandardCharsets.UTF_8);c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");c.setFixedLengthStreamingMode(body.length);try(OutputStream out=c.getOutputStream()){out.write(body);}}
            int code=c.getResponseCode();
            InputStream response=code>=400?c.getErrorStream():c.getInputStream();
            JSONObject result=new JSONObject();
            if(response!=null){try(InputStream in=response;ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buffer=new byte[8192];int n;while((n=in.read(buffer))!=-1){if(out.size()+n>800*1024)throw new IOException("Response too large");out.write(buffer,0,n);}
                try{result=new JSONObject(out.toString("UTF-8"));}catch(Exception e){if(code>=200&&code<300)throw new IOException("Invalid server response");}
            }}
            if(code<200||code>=300)throw new IOException("HTTP "+code+(result.has("error")?" — "+result.optString("error"):""));
            return result;
        }finally{c.disconnect();}
    }
    @Override protected void onDestroy(){secret="";executor.shutdownNow();super.onDestroy();}
}
