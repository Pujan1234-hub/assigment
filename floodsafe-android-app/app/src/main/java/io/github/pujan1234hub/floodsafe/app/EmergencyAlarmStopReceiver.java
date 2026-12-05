package io.github.pujan1234hub.floodsafe.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Only stops playback. The persisted flood danger state remains untouched. */
public final class EmergencyAlarmStopReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        EmergencyAlarmService.stop(context);
    }
}
