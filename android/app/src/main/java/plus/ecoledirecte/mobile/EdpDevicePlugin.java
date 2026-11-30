package plus.ecoledirecte.mobile;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PermissionState;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import androidx.activity.result.ActivityResult;

import java.util.Locale;

/**
 * Raccourcis vers les reglages du telephone, pour le guide des notifications
 * de l'appli (depuis une page web, Chrome ne peut pas les ouvrir).
 *
 *   info()                      marque, version d'Android, notifications
 *                               autorisees, optimisation de batterie ignoree
 *   openAutostart()             demarrage automatique (selon la marque),
 *                               sinon la fiche de l'appli
 *   openBatteryOptimization()   "ne pas optimiser la batterie" pour EDP
 *   openNotificationSettings()  reglages des notifications d'EDP
 *   openAppSettings()           fiche de l'appli
 *   requestNotifications()      fenetre systeme "Autoriser les notifications"
 *                               (Android 13+), resout { granted }
 *   requestBatteryExemption()   fenetre systeme "Ignorer l'optimisation de la
 *                               batterie", resout { granted } a sa fermeture
 *
 * Chaque methode renvoie { opened: "nom de l'ecran ouvert" }.
 */
@CapacitorPlugin(
    name = "EdpDevice",
    permissions = {
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class EdpDevicePlugin extends Plugin {

    /** Ecrans "demarrage automatique" connus, par marque (le premier qui existe est ouvert). */
    private static final String[][] AUTOSTART_SCREENS = {
        // Xiaomi / Redmi / POCO (MIUI, HyperOS)
        {"com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},
        // Oppo / Realme / OnePlus recents (ColorOS)
        {"com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"},
        {"com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"},
        {"com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"},
        // Vivo / iQOO
        {"com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"},
        {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"},
        {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager"},
        // Huawei / Honor
        {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
        {"com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"},
        {"com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
        // OnePlus (OxygenOS ancien)
        {"com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"},
        // Asus
        {"com.asus.mobilemanager", "com.asus.mobilemanager.autostart.AutoStartActivity"},
        {"com.asus.mobilemanager", "com.asus.mobilemanager.entry.FunctionActivity"},
        // Letv / Meizu
        {"com.letv.android.letvsafe", "com.letv.android.letvsafe.AutobootManageActivity"},
        {"com.meizu.safe", "com.meizu.safe.security.SHOW_APPSEC"},
    };

    private boolean tryStart(Intent intent) {
        try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            return true;
        } catch (Exception error) {
            return false;
        }
    }

    private void resolve(PluginCall call, String opened) {
        JSObject result = new JSObject();
        result.put("opened", opened);
        call.resolve(result);
    }

    private boolean openAppDetails() {
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
        intent.setData(Uri.parse("package:" + getContext().getPackageName()));
        return tryStart(intent);
    }

    @PluginMethod
    public void info(PluginCall call) {
        Context context = getContext();
        JSObject result = new JSObject();
        result.put("manufacturer", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER.toLowerCase(Locale.ROOT));
        result.put("brand", Build.BRAND == null ? "" : Build.BRAND.toLowerCase(Locale.ROOT));
        result.put("model", Build.MODEL);
        result.put("sdk", Build.VERSION.SDK_INT);
        result.put("notificationsEnabled", NotificationManagerCompat.from(context).areNotificationsEnabled());
        boolean ignoring = false;
        PowerManager power = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        if (power != null) ignoring = power.isIgnoringBatteryOptimizations(context.getPackageName());
        result.put("ignoringBatteryOptimizations", ignoring);
        boolean hasAutostartScreen = false;
        for (String[] screen : AUTOSTART_SCREENS) {
            Intent intent = new Intent().setComponent(new ComponentName(screen[0], screen[1]));
            if (intent.resolveActivity(context.getPackageManager()) != null) {
                hasAutostartScreen = true;
                break;
            }
        }
        result.put("hasAutostartScreen", hasAutostartScreen);
        call.resolve(result);
    }

    @PluginMethod
    public void openAutostart(PluginCall call) {
        for (String[] screen : AUTOSTART_SCREENS) {
            Intent intent = new Intent().setComponent(new ComponentName(screen[0], screen[1]));
            if (tryStart(intent)) {
                resolve(call, "autostart");
                return;
            }
        }
        resolve(call, openAppDetails() ? "app" : "none");
    }

    @SuppressLint("BatteryLife")
    @PluginMethod
    public void openBatteryOptimization(PluginCall call) {
        Context context = getContext();
        PowerManager power = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        boolean ignoring = power != null && power.isIgnoringBatteryOptimizations(context.getPackageName());
        if (!ignoring) {
            Intent request = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            request.setData(Uri.parse("package:" + context.getPackageName()));
            if (tryStart(request)) {
                resolve(call, "request");
                return;
            }
        }
        if (tryStart(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))) {
            resolve(call, "list");
            return;
        }
        resolve(call, openAppDetails() ? "app" : "none");
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
        intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
        if (tryStart(intent)) {
            resolve(call, "notifications");
            return;
        }
        resolve(call, openAppDetails() ? "app" : "none");
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        resolve(call, openAppDetails() ? "app" : "none");
    }

    /* ---------- Demandes directes (fenetres du systeme) ---------- */

    private boolean notificationsEnabled() {
        return NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
    }

    private void resolveGranted(PluginCall call, boolean granted) {
        JSObject result = new JSObject();
        result.put("granted", granted);
        call.resolve(result);
    }

    @PluginMethod
    public void requestNotifications(PluginCall call) {
        if (notificationsEnabled()) {
            resolveGranted(call, true);
            return;
        }
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "notificationsCallback");
            return;
        }
        // Avant Android 13, ou deja refusees : seulement par les reglages.
        Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
        intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
        tryStart(intent);
        resolveGranted(call, false);
    }

    @PermissionCallback
    private void notificationsCallback(PluginCall call) {
        boolean granted = notificationsEnabled();
        if (!granted) {
            // Refus definitif (deux refus) : la fenetre ne s'affiche plus, on ouvre les reglages.
            Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
            tryStart(intent);
        }
        resolveGranted(call, granted);
    }

    private boolean ignoringBattery() {
        Context context = getContext();
        PowerManager power = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        return power != null && power.isIgnoringBatteryOptimizations(context.getPackageName());
    }

    @SuppressLint("BatteryLife")
    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        if (ignoringBattery()) {
            resolveGranted(call, true);
            return;
        }
        try {
            Intent request = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            request.setData(Uri.parse("package:" + getContext().getPackageName()));
            startActivityForResult(call, request, "batteryCallback");
        } catch (Exception error) {
            tryStart(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
            resolveGranted(call, false);
        }
    }

    @ActivityCallback
    private void batteryCallback(PluginCall call, ActivityResult result) {
        if (call == null) return;
        resolveGranted(call, ignoringBattery());
    }
}
