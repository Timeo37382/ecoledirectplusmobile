package plus.ecoledirecte.mobile;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Telephone (re)demarre ou appli mise a jour : on redemande les notifications
 * manquees des qu'internet est la (CatchUpWorker).
 */
public class BootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent == null ? "" : String.valueOf(intent.getAction());
        switch (action) {
            case Intent.ACTION_BOOT_COMPLETED:
            case Intent.ACTION_MY_PACKAGE_REPLACED:
            case "android.intent.action.QUICKBOOT_POWERON":
            case "com.htc.intent.action.QUICKBOOT_POWERON":
                CatchUpWorker.runSoon(context.getApplicationContext());
                break;
            default:
                break;
        }
    }
}
