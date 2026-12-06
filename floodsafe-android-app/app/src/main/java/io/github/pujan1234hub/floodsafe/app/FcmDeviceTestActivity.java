package io.github.pujan1234hub.floodsafe.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.os.Bundle;
import android.os.Build;
import android.os.PersistableBundle;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import com.google.firebase.messaging.FirebaseMessaging;

public final class FcmDeviceTestActivity extends Activity {
    private String token;
    private TextView status;
    private Button copy;
    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        LinearLayout root=new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        int p=(int)(24*getResources().getDisplayMetrics().density);
        root.setPadding(p,p*2,p,p);
        TextView title=new TextView(this);
        title.setText("FloodSafe Nepal — PRIVATE FCM TEST");
        title.setTextSize(22);
        root.addView(title);
        status=new TextView(this);
        status.setText("Token not retrieved. Use only in your Firebase Console. This is not the production app.");
        status.setTextSize(16);
        root.addView(status);
        Button request=new Button(this);
        request.setText("Get device token");
        root.addView(request);
        copy=new Button(this);
        copy.setText("Copy private FCM token");
        copy.setEnabled(false);
        root.addView(copy);
        Button open=new Button(this);
        open.setText("Open FloodSafe Nepal");
        root.addView(open);
        request.setOnClickListener(v->{
            status.setText("Requesting Firebase registration token...");
            copy.setEnabled(false);
            token=null;
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(this,task->{
                if(task.isSuccessful() && task.getResult()!=null && !task.getResult().isEmpty()){
                    token=task.getResult();
                    copy.setEnabled(true);
                    status.setText("Token ready. Copy it to the Firebase Console test-device field only.");
                }else{
                    status.setText("Token unavailable. Check internet and Google Play services, then retry.");
                }
            });
        });
        copy.setOnClickListener(v->{
            if(token==null)return;
            ClipboardManager clipboard=(ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
            ClipData clip=ClipData.newPlainText("Private FCM token",token);
            if(Build.VERSION.SDK_INT>=33){
                PersistableBundle flags=new PersistableBundle();
                flags.putBoolean("android.content.extra.IS_SENSITIVE",true);
                clip.getDescription().setExtras(flags);
            }
            clipboard.setPrimaryClip(clip);
            status.setText("Copied. Paste into Firebase Console; do not share publicly.");
        });
        open.setOnClickListener(v->startActivity(new Intent(this,PJBuiltsSplashActivity.class)));
        setContentView(root);
        if(Build.VERSION.SDK_INT>=33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},101);
    }
}