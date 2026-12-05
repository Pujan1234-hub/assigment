package io.github.pujan1234hub.floodsafe.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import com.google.firebase.messaging.FirebaseMessaging;
import java.util.concurrent.TimeUnit;

/** Restores background flood/rain checks after reboot or app replacement. */
public final class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(action)
                && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) return;

        boolean enabled = context.getSharedPreferences(RainAlertWorker.PREFS, Context.MODE_PRIVATE)
                .getBoolean("enabled", false);
        if (!enabled) return;

        Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();
        PeriodicWorkRequest rainWork = new PeriodicWorkRequest.Builder(
                RainAlertWorker.class, 15, TimeUnit.MINUTES)
                .setConstraints(constraints).build();
        PeriodicWorkRequest riverWork = new PeriodicWorkRequest.Builder(
                RiverAlertWorker.class, 15, TimeUnit.MINUTES)
                .setConstraints(constraints).build();
        WorkManager manager = WorkManager.getInstance(context.getApplicationContext());
        manager.enqueueUniquePeriodicWork("floodsafe-local-rain-alerts",
                ExistingPeriodicWorkPolicy.UPDATE, rainWork);
        manager.enqueueUniquePeriodicWork("floodsafe-local-river-alerts",
                ExistingPeriodicWorkPolicy.UPDATE, riverWork);
        manager.enqueueUniquePeriodicWork("floodsafe-earthquake-notices",
                ExistingPeriodicWorkPolicy.KEEP,new PeriodicWorkRequest.Builder(
                EarthquakeAlertWorker.class,15,TimeUnit.MINUTES).setConstraints(constraints).build());
        manager.enqueueUniquePeriodicWork("floodsafe-government-bulletins",
                ExistingPeriodicWorkPolicy.KEEP,new PeriodicWorkRequest.Builder(
                GovernmentWarningWorker.class,30,TimeUnit.MINUTES).setConstraints(constraints).build());
        // Restore only persisted status, never replay the emergency siren at boot.
        EmergencyDangerAlerts.restoreStatus(context);
        FirebaseMessaging.getInstance().subscribeToTopic("nepal-alerts");
        FirebaseMessaging.getInstance().subscribeToTopic("floodsafe-earthquake-v101-internal");
        WeatherWakeScheduler.ensureScheduled(context, true);

        // Android 14+ will not let a boot receiver create a location FGS from a
        // while-in-use-only grant. Restart continuous following only when the user
        // explicitly granted background location; FCM/WorkManager remain restored either way.
        if (FloodMonitorService.hasForegroundLocation(context)
                && FloodMonitorService.hasBackgroundLocation(context)) {
            FloodMonitorService.startIfEnabled(context);
        }
    }
}
