package io.github.pujan1234hub.floodsafe.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;

/** Finite alarm audio; never loop or extend an already playing alarm.
 * The persistent danger notification is independent of this playback service.
 */
public final class EmergencyAlarmService extends Service {
    private static final String PLAY_CHANNEL = "floodsafe_emergency_playback_v1";
    private static final String FALLBACK_CHANNEL = "floodsafe_emergency_fallback_v1";
    private static final int PLAY_ID = 9305, FALLBACK_ID = 9306;
    private static final int SAMPLE_RATE = 16000;
    private static final int CLIP_SECONDS = 29;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private AudioTrack audio;
    private Vibrator vibrator;
    private boolean started;
    private final Runnable timeout = this::stopSelf;

    static void start(Context context) {
        Context app = context.getApplicationContext();
        if (!EmergencyDangerAlerts.canNotify(app)) return;
        try {
            app.startForegroundService(new Intent(app, EmergencyAlarmService.class));
        } catch (RuntimeException e) {
            // Android may restrict background FGS launches. A normal high-priority,
            // finite notification is the fallback, not a reason to bypass restrictions.
            Log.w("FloodSafeEmergency", "Playback service unavailable", e);
            fallback(app);
        }
    }

    static void stop(Context context) {
        Context app = context.getApplicationContext();
        app.stopService(new Intent(app, EmergencyAlarmService.class));
        NotificationManager nm = app.getSystemService(NotificationManager.class);
        if (nm != null) nm.cancel(FALLBACK_ID);
    }

    private static Notification.Builder playbackNotice(Context app, String channel) {
        boolean english = app.getSharedPreferences("floodsafe-native-full", Context.MODE_PRIVATE)
                .getBoolean("lang_en", false);
        return new Notification.Builder(app, channel).setSmallIcon(R.drawable.ic_floodsafe)
                .setContentTitle(english ? "Flood emergency alarm" : "बाढीको आपतकालीन अलार्म")
                .setContentText(english ? "Stop sound and vibration; danger notice remains."
                        : "आवाज र कम्पन रोक्नुहोस्; खतरा सूचना रहन्छ।")
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(EmergencyDangerAlerts.homeIntent(app, PLAY_ID))
                .setAutoCancel(false)
                .addAction(new Notification.Action.Builder(null, english ? "Stop Alarm" :
                        "अलार्म रोक्नुहोस्", EmergencyDangerAlerts.stopIntent(app)).build());
    }

    private static void fallback(Context app) {
        if (Build.VERSION.SDK_INT >= 33 && app.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) return;
        NotificationManager nm = app.getSystemService(NotificationManager.class);
        if (nm == null || !EmergencyDangerAlerts.canNotify(app)) return;
        NotificationChannel channel = new NotificationChannel(FALLBACK_CHANNEL,
                "Emergency notification fallback", NotificationManager.IMPORTANCE_HIGH);
        channel.setSound(Uri.parse("android.resource://" + app.getPackageName() + "/" +
                R.raw.floodsafe_soft_chime), new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        channel.enableVibration(true);
        channel.setVibrationPattern(new long[]{0, 500, 300, 500});
        nm.createNotificationChannel(channel);
        nm.notify(FALLBACK_ID, playbackNotice(app, FALLBACK_CHANNEL)
                .setOnlyAlertOnce(true).setTimeoutAfter(EmergencyDangerPolicy.MAX_ALARM_MS).build());
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (started) return START_NOT_STICKY;
        started = true;
        if (!EmergencyDangerAlerts.canNotify(this)) {
            stopSelf(); return START_NOT_STICKY;
        }
        try {
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm == null) { stopSelf(); return START_NOT_STICKY; }
            NotificationChannel ch = new NotificationChannel(PLAY_CHANNEL, "Emergency alarm playback",
                    NotificationManager.IMPORTANCE_LOW);
            ch.setSound(null,null); ch.enableVibration(false);
            nm.createNotificationChannel(ch);
            Notification notice = playbackNotice(this, PLAY_CHANNEL).setOngoing(true).build();
            if (Build.VERSION.SDK_INT >= 29)
                startForeground(PLAY_ID, notice, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(PLAY_ID, notice);
            // Respect the user's alarm volume and system sound policy; no volume
            // override or Do Not Disturb bypass.
            handler.postDelayed(timeout, EmergencyDangerPolicy.MAX_ALARM_MS);
            AudioAttributes attrs = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
            short[] samples = makeFiniteClip();
            audio = new AudioTrack.Builder().setAudioAttributes(attrs)
                    .setAudioFormat(new AudioFormat.Builder().setSampleRate(SAMPLE_RATE)
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .setBufferSizeInBytes(samples.length * 2).build();
            if (audio.getState() == AudioTrack.STATE_UNINITIALIZED
                    || audio.write(samples,0,samples.length) != samples.length
                    || audio.getState() != AudioTrack.STATE_INITIALIZED)
                throw new IllegalStateException("Alarm audio unavailable");
            // Static PCM data is 29 seconds and is never looped. The native
            // playback therefore runs out even if the Java timer is delayed.
            audio.play();
            vibrator = getSystemService(Vibrator.class);
            if (vibrator != null && vibrator.hasVibrator()) {
                long[] pattern = new long[1 + 2 * CLIP_SECONDS];
                for(int i=0;i<CLIP_SECONDS;i++){pattern[2*i+1]=600;pattern[2*i+2]=400;}
                vibrator.vibrate(VibrationEffect.createWaveform(pattern,-1),attrs);
            }
        } catch (RuntimeException e) {
            Log.w("FloodSafeEmergency","Could not play emergency audio",e);
            releasePlayback();
            fallback(this);
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    /** A local, finite alternating-frequency alarm tone. No network dependency. */
    static short[] makeFiniteClip() {
        short[] one = new short[SAMPLE_RATE];
        double phase = 0;
        for (int i=0;i<one.length;i++) {
            double t = (double)i/SAMPLE_RATE;
            double hz = 650 + 500 * (1-Math.abs(2*t-1));
            phase += 2*Math.PI*hz/SAMPLE_RATE;
            double envelope = Math.min(1d, Math.min(t, 1d-t) * 40d);
            one[i] = (short)(15000 * envelope * Math.sin(phase));
        }
        short[] clip = new short[SAMPLE_RATE*CLIP_SECONDS];
        for (int i=0;i<CLIP_SECONDS;i++) System.arraycopy(one,0,clip,i*SAMPLE_RATE,one.length);
        return clip;
    }

    private void releasePlayback() {
        handler.removeCallbacks(timeout);
        if (audio != null) {
            try { audio.stop(); } catch (RuntimeException ignored) {}
            try { audio.release(); } catch (RuntimeException ignored) {}
            audio = null;
        }
        if (vibrator != null) {
            try { vibrator.cancel(); } catch (RuntimeException ignored) {}
            vibrator = null;
        }
    }

    @Override public void onDestroy() {
        releasePlayback();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
}
