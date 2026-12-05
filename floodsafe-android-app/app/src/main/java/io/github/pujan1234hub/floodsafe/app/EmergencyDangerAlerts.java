package io.github.pujan1234hub.floodsafe.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/** One persistent danger state shared by FCM, the foreground gauge monitor and WorkManager.
 * Never use cached catalogue rows, guessed stages or a missing station as an all-clear.
 */
final class EmergencyDangerAlerts {
    private static final String PREFS = "floodsafe_emergency_danger_v1";
    private static final String CHANNEL = "floodsafe_verified_danger_status_v1";
    private static final String PREFIX = "active:";
    private static final int NOTIFICATION_ID = 9301;
    private EmergencyDangerAlerts() {}

    static boolean canNotify(Context app) {
        NotificationManager nm = app.getSystemService(NotificationManager.class);
        return nm != null && nm.areNotificationsEnabled()
            && (Build.VERSION.SDK_INT < 33 || app.checkSelfPermission(
                android.Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED);
    }

    static boolean isOfficialFeed(JSONObject feed) {
        if (feed == null) return false;
        String source = feed.optString("activeObservationSource");
        return "bipad".equals(source) || "dhm".equals(source);
    }

    static synchronized void observeFeed(Context context, JSONObject feed,
                                          double homeLat, double homeLon) {
        Context app = context.getApplicationContext();
        if (!isOfficialFeed(feed) || !canNotify(app)) return;
        JSONArray rows = feed.optJSONArray("results");
        if (rows == null) return;
        long now = System.currentTimeMillis();
        SharedPreferences prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        for (int i = 0; i < rows.length(); i++) {
            JSONObject row = rows.optJSONObject(i);
            if (row == null || !row.optBoolean("officialFeed")) continue;
            String id = row.optString("stationSeriesId", "").trim();
            if (id.isEmpty() || id.length() > 256) continue;
            String stageText = OfficialStationFeeds.officialStage(row.optString("_officialStatus"));
            EmergencyDangerPolicy.Stage stage;
            switch (stageText) {
                case "danger": stage = EmergencyDangerPolicy.Stage.DANGER; break;
                case "normal": stage = EmergencyDangerPolicy.Stage.NORMAL; break;
                case "warning": stage = EmergencyDangerPolicy.Stage.WARNING; break;
                case "alert": stage = EmergencyDangerPolicy.Stage.WATCH; break;
                default: continue;
            }
            double level = row.optDouble("waterLevel", Double.NaN);
            if (!Double.isFinite(level)) continue;
            long observedAt;
            try { observedAt = Instant.parse(row.optString("waterLevelOn")).toEpochMilli(); }
            catch (Exception ignored) { continue; }
            if (observedAt <= 0L || now - observedAt > EmergencyDangerPolicy.MAX_AGE_MS
                    || observedAt - now > EmergencyDangerPolicy.FUTURE_TOLERANCE_MS) continue;
            EmergencyDangerPolicy.State previous = load(prefs, id);
            // Do not record thousands of non-nearby normal observations.
            if (!previous.active && stage != EmergencyDangerPolicy.Stage.DANGER) continue;
            double warning = row.optDouble("warningLevel", Double.NaN);
            double danger = row.optDouble("dangerLevel", Double.NaN);
            // Contradictory numerical limits never justify clearing a verified warning.
            if (stage == EmergencyDangerPolicy.Stage.NORMAL
                    && ((Double.isFinite(warning) && warning > 0 && level >= warning)
                    || (Double.isFinite(danger) && danger > 0 && level >= danger))) continue;
            String name = row.optString("stationName", "Official river station");
            boolean near = false;
            if (stage == EmergencyDangerPolicy.Stage.DANGER) {
                double latitude = row.optDouble("latitude", Double.NaN);
                double longitude = row.optDouble("longitude", Double.NaN);
                if (!Double.isFinite(latitude) || !Double.isFinite(longitude)) continue;
                double distance = NativeRiverRiskDistance.associatedDistanceKm(
                        app, homeLat, homeLon, latitude, longitude, name);
                near = Double.isFinite(distance) && distance <= 2d;
            }
            EmergencyDangerPolicy.Decision decision = EmergencyDangerPolicy.evaluate(
                    previous, stage, true, near, observedAt, now, level);
            if (decision.state == previous) continue;
            SharedPreferences.Editor edit = prefs.edit()
                    .putBoolean(PREFIX + id, decision.state.active)
                    .putLong("time:" + id, decision.state.observedAt)
                    .putString("stage:" + id, decision.state.lastStage.name())
                    .putLong("alarmLevel:" + id, Double.doubleToRawLongBits(decision.state.lastAlarmLevel))
                    .putString("name:" + id, name)
                    .putLong("level:" + id, Double.doubleToRawLongBits(level));
            // Commit before dispatch so concurrent FCM/worker observations cannot sound twice.
            if (!edit.commit()) {
                Log.e("FloodSafeEmergency", "Unable to persist emergency state");
                continue;
            }
            if (decision.state.active && stage == EmergencyDangerPolicy.Stage.DANGER)
                postDanger(app, id, name, level, observedAt);
            if (decision.action == EmergencyDangerPolicy.Action.ALARM) {
                EmergencyAlarmService.start(app);
            } else if (decision.action == EmergencyDangerPolicy.Action.ALL_CLEAR) {
                postClear(app, id, name, level, observedAt);
                if (!hasActive(prefs)) EmergencyAlarmService.stop(app);
            }
        }
    }

    private static EmergencyDangerPolicy.State load(SharedPreferences prefs, String id) {
        boolean active=prefs.getBoolean(PREFIX+id,false);
        EmergencyDangerPolicy.Stage stage;
        try{stage=EmergencyDangerPolicy.Stage.valueOf(prefs.getString("stage:"+id,active?"DANGER":"UNKNOWN"));}
        catch(IllegalArgumentException e){stage=active?EmergencyDangerPolicy.Stage.DANGER:EmergencyDangerPolicy.Stage.UNKNOWN;}
        return new EmergencyDangerPolicy.State(active,
                prefs.getLong("time:" + id, 0L), Double.longBitsToDouble(
                prefs.getLong("alarmLevel:" + id, Double.doubleToRawLongBits(Double.NaN))),stage);
    }
    private static boolean hasActive(SharedPreferences prefs) {
        for (Map.Entry<String, ?> entry : prefs.getAll().entrySet())
            if (entry.getKey().startsWith(PREFIX) && Boolean.TRUE.equals(entry.getValue())) return true;
        return false;
    }

    /** Home banner remains visible after mute, timeout, stale data or process restart. */
    static String activeSummary(Context app, boolean english) {
        SharedPreferences prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        StringBuilder summary = new StringBuilder();
        long now = System.currentTimeMillis();
        for (Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
            if (!entry.getKey().startsWith(PREFIX) || !Boolean.TRUE.equals(entry.getValue())) continue;
            String id = entry.getKey().substring(PREFIX.length());
            long at = prefs.getLong("time:" + id, 0L);
            double level = Double.longBitsToDouble(prefs.getLong("level:" + id,
                    Double.doubleToRawLongBits(Double.NaN)));
            if (summary.length() > 0) summary.append('\n');
            summary.append(prefs.getString("name:" + id, "Official river station"));
            if (Double.isFinite(level)) summary.append(String.format(Locale.US," • %.2f m",level));
            if (at > 0) summary.append(" • ").append(localTime(at));
            if (at <= 0 || now - at > EmergencyDangerPolicy.MAX_AGE_MS)
                summary.append(english ? " • Latest status unconfirmed" : " • हालको अवस्था अपुष्ट");
        }
        return summary.toString();
    }

    private static String localTime(long at) {
        return Instant.ofEpochMilli(at).atZone(ZoneId.of("Asia/Kathmandu"))
                .format(DateTimeFormatter.ofPattern("dd MMM HH:mm",Locale.ENGLISH)) + " NPT";
    }
    private static boolean english(Context app) {
        return app.getSharedPreferences("floodsafe-native-full", Context.MODE_PRIVATE)
                .getBoolean("lang_en", false);
    }
    static PendingIntent homeIntent(Context app, int request) {
        Intent launch = new Intent(app, NativeFullActivity.class)
                .putExtra(NativeFullActivity.EXTRA_OPEN_HOME, true)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(app, request, launch,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    static PendingIntent stopIntent(Context app) {
        Intent intent = new Intent(app, EmergencyAlarmStopReceiver.class);
        return PendingIntent.getBroadcast(app, 9302, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    static synchronized void restoreStatus(Context context) {
        Context app=context.getApplicationContext();
        if(!canNotify(app))return;
        SharedPreferences prefs=app.getSharedPreferences(PREFS,Context.MODE_PRIVATE);
        for(Map.Entry<String,?> entry:prefs.getAll().entrySet()){
            if(!entry.getKey().startsWith(PREFIX)||!Boolean.TRUE.equals(entry.getValue()))continue;
            String id=entry.getKey().substring(PREFIX.length());
            long at=prefs.getLong("time:"+id,0L);
            double level=Double.longBitsToDouble(prefs.getLong("level:"+id,Double.doubleToRawLongBits(Double.NaN)));
            if(at>0&&Double.isFinite(level))postDanger(app,id,prefs.getString("name:"+id,"Official river station"),level,at,true);
        }
    }
    private static void postDanger(Context app, String id, String name, double level, long at) {
        postDanger(app,id,name,level,at,false);
    }
    private static void postDanger(Context app, String id, String name, double level, long at, boolean restored) {
        if (Build.VERSION.SDK_INT >= 33 && app.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager nm = app.getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Verified river danger status",
                NotificationManager.IMPORTANCE_HIGH);
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(channel);
        boolean en = english(app);
        boolean unconfirmed=restored||System.currentTimeMillis()-at>EmergencyDangerPolicy.MAX_AGE_MS;
        String title = unconfirmed?(en?"Previous river danger — status unconfirmed":"अघिल्लो नदी खतरा — हाल अपुष्ट"):(en ? "Nearby river DANGER" : "नजिकको नदीमा खतरा");
        String body = name + String.format(Locale.US, " • %.2f m", level)
                + " • " + localTime(at) + " • DHM/BIPAD"
                + (unconfirmed?(en?" • Awaiting fresh official confirmation":" • नयाँ आधिकारिक पुष्टि पर्खँदै"):"");
        Notification notification = new Notification.Builder(app, CHANNEL)
                .setSmallIcon(R.drawable.ic_floodsafe).setContentTitle(title).setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(homeIntent(app, 9303))
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setOngoing(true).setAutoCancel(false).setOnlyAlertOnce(true)
                .addAction(new Notification.Action.Builder(null, en ? "Stop Alarm" : "अलार्म रोक्नुहोस्",
                        stopIntent(app)).build()).build();
        nm.notify("danger:" + id, NOTIFICATION_ID, notification);
    }
    private static void postClear(Context app, String id, String name, double level, long at) {
        if (Build.VERSION.SDK_INT >= 33 && app.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager nm = app.getSystemService(NotificationManager.class);
        if (nm == null) return;
        nm.cancel("danger:" + id, NOTIFICATION_ID);
        boolean en = english(app);
        String title = en ? "All Clear — river station" : "नदी स्टेशनको खतरा हटेको पुष्टि";
        String body = name + String.format(Locale.US," • %.2f m",level) + " • " + localTime(at)
                + (en ? " • Official normal reading. Other local hazards may remain."
                    : " • आधिकारिक सामान्य मापन। अन्य स्थानीय जोखिम बाँकी हुन सक्छन्।");
        Notification notice = new Notification.Builder(app, FloodSafeSounds.channel(app,false,false))
                .setSmallIcon(R.drawable.ic_floodsafe).setContentTitle(title).setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(homeIntent(app,9304)).setAutoCancel(true).build();
        nm.notify("clear:" + id, NOTIFICATION_ID, notice);
    }
}
