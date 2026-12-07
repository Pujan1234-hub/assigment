package io.github.pujan1234hub.floodsafe.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.AtomicFile;
import android.util.Base64;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONObject;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

/** Decorative photos only. No weather, warning or location dependencies. */
final class CommunityDashboardPhotos {
    private static final String API="https://photos.pjbuilts.com/api/photos";
    private static final int PICK=9186, MAX_UPLOAD=20*1024*1024, MAX_RESPONSE=800*1024;
    private static final long POLL=15*60*1000L;
    private final Activity activity;
    private final TextView credit;
    private final Consumer<Bitmap> draw;
    private final BooleanSupplier english;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final Handler main=new Handler(Looper.getMainLooper());
    private final AtomicFile cache;
    private final CharSequence defaultCredit;
    private final android.view.View.OnClickListener defaultCreditClick;
    private TextView submitLabel;
    private JSONObject current;
    private boolean closed,foreground,fetching,uploading;
    private final Runnable tick=new Runnable(){public void run(){if(!closed&&foreground){refresh();main.postDelayed(this,POLL);}}};
    CommunityDashboardPhotos(Activity activity,TextView credit,Consumer<Bitmap> draw,BooleanSupplier english){
        this.activity=activity;this.credit=credit;this.draw=draw;this.english=english;
        defaultCredit=credit.getText();
        defaultCreditClick=v->new AlertDialog.Builder(activity).setTitle(t("फोटोको स्रोत","Landscape photo credit"))
            .setMessage("Annapurna range as seen from Kathmandu — Samdesherpa, Wikimedia Commons. CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). Decorative image; not current weather imagery. https://commons.wikimedia.org/wiki/File:Annapurna_range_as_seen_from_kathmandu.jpg").setPositiveButton("OK",null).show();
        cache=new AtomicFile(new File(activity.getFilesDir(),"community-dashboard-photo-v1.json"));
    }
    private String t(String ne,String en){return english.getAsBoolean()?en:ne;}
    void attachSubmitLabel(TextView label){submitLabel=label;}
    void start(){
        worker.execute(()->{try(InputStream in=cache.openRead()){
            JSONObject data=new JSONObject(new String(read(in,MAX_RESPONSE),StandardCharsets.UTF_8));show(data);
        }catch(Exception ignored){}});
    }
    void resume(){if(closed)return;foreground=true;main.removeCallbacks(tick);main.post(tick);}
    void pause(){foreground=false;main.removeCallbacks(tick);}
    void close(){closed=true;pause();main.removeCallbacksAndMessages(null);worker.shutdownNow();}
    void updateLanguage(){
        if(submitLabel!=null)submitLabel.setText(t("📷 नेपालको आफ्नो फोटो पठाउनुहोस्","📷 Submit your Nepal photo"));
        renderCredit();
    }
    private void renderCredit(){
        if(current==null||!current.optBoolean("active")){
            credit.setText(defaultCredit);credit.setOnClickListener(defaultCreditClick);return;
        }
        String name=current.optString("photographer"),place=current.optString("place"),district=current.optString("district");
        credit.setText(t("📷 फोटो: ","📷 Photo: ")+name+" · "+place+", "+district);
        credit.setOnClickListener(v->new AlertDialog.Builder(activity).setTitle(t("समुदायको फोटो","Community photo"))
            .setMessage(name+"\n"+place+", "+district+"\n"+t("यो सजावटका लागि हो, अहिलेको मौसमको फोटो होइन।","Decorative community photo, not live weather imagery.")).setPositiveButton("OK",null).show());
    }
    private static byte[] read(InputStream in,int limit)throws IOException{
        ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buffer=new byte[8192];int n;
        while((n=in.read(buffer))!=-1){if(out.size()+n>limit)throw new IOException("Size limit");out.write(buffer,0,n);}
        return out.toByteArray();
    }
    private static JSONObject request(String method,JSONObject data)throws Exception{
        HttpURLConnection c=(HttpURLConnection)new URL(API).openConnection();
        try{
            c.setInstanceFollowRedirects(false);c.setConnectTimeout(10000);c.setReadTimeout(20000);
            c.setRequestMethod(method);c.setRequestProperty("Accept","application/json");c.setRequestProperty("User-Agent","FloodSafeNepal/1.0 CommunityPhotos");
            if(data!=null){c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");byte[] body=data.toString().getBytes(StandardCharsets.UTF_8);c.setFixedLengthStreamingMode(body.length);try(OutputStream out=c.getOutputStream()){out.write(body);}}
            int code=c.getResponseCode();
            if(code<200||code>=300){
                String reason="";
                try(InputStream err=c.getErrorStream()){
                    if(err!=null)reason=new JSONObject(new String(read(err,4096),StandardCharsets.UTF_8)).optString("error");
                }catch(Exception ignored){}
                throw new IOException("HTTP "+code+(reason.isEmpty()?"":" — "+reason));
            }
            try(InputStream in=c.getInputStream()){return new JSONObject(new String(read(in,MAX_RESPONSE),StandardCharsets.UTF_8));}
        }finally{c.disconnect();}
    }
    private static Bitmap decode(JSONObject data)throws IOException{
        if(!data.has("active")||!(data.opt("active") instanceof Boolean))throw new IOException("Invalid manifest");
        if(!data.optBoolean("active"))return null;
        if(data.optString("photographer").isEmpty()||data.optString("district").isEmpty()||data.optString("place").isEmpty())throw new IOException("Missing credit");
        byte[] bytes=Base64.decode(data.optString("image_base64"),Base64.DEFAULT);
        if(bytes.length>2*1024*1024)throw new IOException("Published photo too large");
        BitmapFactory.Options o=new BitmapFactory.Options();o.inJustDecodeBounds=true;BitmapFactory.decodeByteArray(bytes,0,bytes.length,o);
        if(o.outWidth<1||o.outHeight<1||o.outWidth>2400||o.outHeight>2400)throw new IOException("Invalid dimensions");
        o.inJustDecodeBounds=false;Bitmap b=BitmapFactory.decodeByteArray(bytes,0,bytes.length,o);if(b==null)throw new IOException("Invalid photo");return b;
    }
    private void show(JSONObject data)throws Exception{
        Bitmap photo=decode(data);deliver(data,photo);
    }
    private void deliver(JSONObject data,Bitmap photo){
        main.post(()->{if(closed||activity.isFinishing()||activity.isDestroyed())return;current=data;draw.accept(photo);renderCredit();});
    }
    private void refresh(){
        if(fetching||closed)return;fetching=true;
        worker.execute(()->{
            try{
                JSONObject data=request("GET",null);Bitmap image=decode(data);
                FileOutputStream stream=null;
                try{stream=cache.startWrite();stream.write(data.toString().getBytes(StandardCharsets.UTF_8));cache.finishWrite(stream);}
                catch(Exception e){if(stream!=null)cache.failWrite(stream);}
                deliver(data,image);
            }catch(Exception ignored){/* Offline or server not deployed: keep valid cached/default photo. */}
            finally{main.post(()->fetching=false);}
        });
    }
    void choosePhoto(){
        if(closed||uploading)return;
        Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.addCategory(Intent.CATEGORY_OPENABLE);i.setType("image/*");
        i.putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"image/jpeg","image/png","image/webp","image/heic","image/heif"});
        try{activity.startActivityForResult(i,PICK);}catch(Exception e){toast(t("फोटो खोल्न सकिएन।","Cannot open photo picker."));}
    }
    void onActivityResult(int request,int result,Intent data){
        if(closed||request!=PICK||result!=Activity.RESULT_OK||data==null||data.getData()==null)return;
        final Uri uri=data.getData();
        LinearLayout form=new LinearLayout(activity);form.setOrientation(LinearLayout.VERTICAL);int p=(int)(16*activity.getResources().getDisplayMetrics().density);form.setPadding(p,p,p,p);
        EditText name=field(form,t("फोटो खिच्ने व्यक्तिको नाम","Photographer name"));
        EditText place=field(form,t("ठाउँ","Place"));EditText district=field(form,t("जिल्ला","District"));
        CheckBox consent=new CheckBox(activity);consent.setText(t("यो मैले आफैं खिचेको नेपालको फोटो हो। समीक्षा गर्न र छानिएमा नाम, ठाउँ र फोटो सार्वजनिक गर्न अनुमति दिन्छु।","I took this photo in Nepal. I consent to admin review and, if selected, public display of my photo, location and credit."));form.addView(consent);
        AlertDialog dialog=new AlertDialog.Builder(activity).setTitle(t("नेपालको फोटो पठाउनुहोस्","Submit your Nepal photo")).setView(form).setNegativeButton(t("रद्द","Cancel"),null).setPositiveButton(t("पठाउनुहोस्","Send"),null).create();
        dialog.setOnShowListener(d->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String n=name.getText().toString().trim(),a=place.getText().toString().trim(),b=district.getText().toString().trim();
            if(n.isEmpty()||a.isEmpty()||b.isEmpty()||n.length()>80||a.length()>100||b.length()>80||!consent.isChecked()){toast(t("सबै विवरण र अनुमति आवश्यक छ।","All details and consent are required."));return;}
            dialog.dismiss();upload(uri,n,a,b);
        }));dialog.show();
    }
    private EditText field(LinearLayout parent,String hint){EditText e=new EditText(activity);e.setSingleLine(true);e.setHint(hint);parent.addView(e);return e;}
    private void upload(Uri uri,String photographer,String place,String district){
        if(uploading||closed)return;uploading=true;if(submitLabel!=null)submitLabel.setEnabled(false);
        toast(t("फोटो पठाइँदैछ…","Sending photo…"));
        worker.execute(()->{
            boolean ok=false;String error="";
            try(InputStream in=activity.getContentResolver().openInputStream(uri)){
                if(in==null)throw new IOException("No image");
                byte[] original=read(in,MAX_UPLOAD);BitmapFactory.Options o=new BitmapFactory.Options();o.inJustDecodeBounds=true;BitmapFactory.decodeByteArray(original,0,original.length,o);
                if(Math.max(o.outWidth,o.outHeight)<640||Math.min(o.outWidth,o.outHeight)<360||o.outWidth>16000||o.outHeight>16000||o.outMimeType==null)throw new IOException("Unsupported image or dimensions");
                byte[] jpeg=preparePhoto(original,o);
                JSONObject payload=new JSONObject().put("photographer",photographer).put("place",place).put("district",district).put("consent",true).put("mime","image/jpeg").put("image_base64",Base64.encodeToString(jpeg,Base64.NO_WRAP));
                JSONObject reply=request("POST",payload);ok=reply.optBoolean("accepted")&&!reply.optString("submission_id").isEmpty();
            }catch(Exception e){error=e.getMessage()==null?e.getClass().getSimpleName():e.getMessage();}
            final boolean accepted=ok;final String failure=error;main.post(()->{uploading=false;if(closed)return;if(submitLabel!=null)submitLabel.setEnabled(true);
                toast(accepted?t("फोटो समीक्षाका लागि पठाइयो।","Photo sent for review."):t("फोटो पठाउन सकिएन: ","Could not send photo: ")+(failure.isEmpty()?t("सर्भरबाट पुष्टि भएन।","No server confirmation."):failure));
            });
        });
    }
    private static byte[] preparePhoto(byte[] original,BitmapFactory.Options bounds)throws IOException {
        BitmapFactory.Options options=new BitmapFactory.Options();options.inSampleSize=1;
        while(Math.max(bounds.outWidth,bounds.outHeight)/options.inSampleSize>3000)options.inSampleSize*=2;
        Bitmap decoded=BitmapFactory.decodeByteArray(original,0,original.length,options);
        if(decoded==null)throw new IOException("Invalid image");
        Bitmap image=decoded;
        try{
            android.media.ExifInterface exif=new android.media.ExifInterface(new ByteArrayInputStream(original));
            int orientation=exif.getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION,1);
            android.graphics.Matrix matrix=new android.graphics.Matrix();
            switch(orientation){case 2:matrix.setScale(-1,1);break;case 3:matrix.setRotate(180);break;case 4:matrix.setScale(1,-1);break;case 5:matrix.setRotate(90);matrix.postScale(-1,1);break;case 6:matrix.setRotate(90);break;case 7:matrix.setRotate(-90);matrix.postScale(-1,1);break;case 8:matrix.setRotate(-90);break;default:break;}
            if(!matrix.isIdentity()){image=Bitmap.createBitmap(decoded,0,0,decoded.getWidth(),decoded.getHeight(),matrix,true);if(image!=decoded)decoded.recycle();}
        }catch(IOException ignored){}
        try{
            int[] sizes={1920,1920,1920,1600,1360,1120};
            int[] qualities={90,84,76,76,70,62};
            for(int attempt=0;attempt<sizes.length;attempt++){
                int max=sizes[attempt];
                float scale=Math.min(1f,(float)max/Math.max(image.getWidth(),image.getHeight()));
                Bitmap resized=scale<1?Bitmap.createScaledBitmap(image,Math.max(1,Math.round(image.getWidth()*scale)),Math.max(1,Math.round(image.getHeight()*scale)),true):image;
                ByteArrayOutputStream out=new ByteArrayOutputStream();
                boolean ok=resized.compress(Bitmap.CompressFormat.JPEG,qualities[attempt],out);
                if(resized!=image)resized.recycle();
                if(ok&&out.size()<=500*1024)return out.toByteArray();
            }
            throw new IOException("Cannot compress photo");
        }finally{image.recycle();}
    }
    private void toast(String text){if(!closed&&!activity.isFinishing())Toast.makeText(activity,text,Toast.LENGTH_LONG).show();}
}
