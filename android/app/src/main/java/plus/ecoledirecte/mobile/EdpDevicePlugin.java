package plus.ecoledirecte.mobile;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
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
import com.google.zxing.integration.android.IntentIntegrator;
import com.google.zxing.integration.android.IntentResult;
import com.journeyapps.barcodescanner.ScanOptions;

import androidx.activity.result.ActivityResult;

import androidx.core.content.FileProvider;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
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
 *   appVersion()                { versionName, versionCode } de l'APK installee
 *   installUpdate({ url })      telecharge l'APK d'une release GitHub (progression :
 *                               evenement "updateProgress" { percent }), verifie
 *                               que c'est bien EDP Mobile, puis ouvre l'installation
 *                               d'Android ; { status: "installing" | "needs-permission" }
 *
 * Chaque methode renvoie { opened: "nom de l'ecran ouvert" }.
 */
@CapacitorPlugin(
    name = "EdpDevice",
    permissions = {
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }),
        @Permission(alias = "camera", strings = { Manifest.permission.CAMERA })
    }
)
public class EdpDevicePlugin extends Plugin {

    private static volatile EdpDevicePlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    /**
     * Notification rattrapee alors que l'appli est a l'ecran : la page
     * l'affiche facon Xbox (evenement "pushCatchUp"). false si la page n'est
     * pas la (la notification systeme est alors affichee).
     */
    static boolean deliverToPage(String id, String title, String body, String url, String type) {
        EdpDevicePlugin plugin = instance;
        if (plugin == null || !MainActivity.isInForeground()) return false;
        JSObject data = new JSObject();
        data.put("tag", id);
        data.put("title", title);
        data.put("body", body);
        data.put("url", url);
        data.put("type", type == null || type.isEmpty() ? "test" : type);
        plugin.notifyListeners("pushCatchUp", data);
        return true;
    }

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

    /* ---------- Rattrapage des notifications (CatchUpWorker) ---------- */

    /** Adresse d'abonnement confirmee par le serveur ("" si aucune). */
    @PluginMethod
    public void pushEndpoint(PluginCall call) {
        JSObject result = new JSObject();
        result.put("endpoint", EdpNotifier.prefs(getContext()).getString(CatchUpWorker.CONFIRMED, ""));
        call.resolve(result);
    }

    @PluginMethod
    public void setPushEndpoint(PluginCall call) {
        CatchUpWorker.configure(getContext(), call.getString("endpoint", ""));
        call.resolve();
    }

    /* ---------- Partage et copie (absents de la WebView) ---------- */

    @PluginMethod
    public void shareText(PluginCall call) {
        String text = call.getString("text", "");
        String title = call.getString("title", "Partager");
        try {
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("text/plain");
            send.putExtra(Intent.EXTRA_TEXT, text);
            send.putExtra(Intent.EXTRA_SUBJECT, title);
            getActivity().startActivity(Intent.createChooser(send, title));
            call.resolve();
        } catch (Exception error) {
            call.reject("share_unavailable");
        }
    }

    @PluginMethod
    public void copyText(PluginCall call) {
        ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
        if (clipboard == null) {
            call.reject("clipboard_unavailable");
            return;
        }
        clipboard.setPrimaryClip(ClipData.newPlainText("EDP Mobile", call.getString("text", "")));
        call.resolve();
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

    /* ---------- Mise a jour de l'APK (releases GitHub) ---------- */

    private static final String UPDATE_FILE = "updates/EDP-Mobile-update.apk";
    private String downloadedUpdateUrl = null;

    @PluginMethod
    public void appVersion(PluginCall call) {
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            JSObject result = new JSObject();
            result.put("versionName", info.versionName);
            result.put("versionCode", Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Version introuvable");
        }
    }

    /** Seulement les telechargements de GitHub, en https. */
    private static boolean allowedUpdateUrl(String url) {
        try {
            URL parsed = new URL(url);
            String host = parsed.getHost().toLowerCase(Locale.ROOT);
            return "https".equals(parsed.getProtocol())
                && (host.equals("github.com") || host.endsWith(".githubusercontent.com"));
        } catch (Exception error) {
            return false;
        }
    }

    @PluginMethod
    public void installUpdate(PluginCall call) {
        String url = call.getString("url", "");
        if (!allowedUpdateUrl(url)) {
            call.reject("Adresse de mise a jour refusee");
            return;
        }
        File target = new File(getContext().getCacheDir(), UPDATE_FILE);
        new Thread(() -> {
            try {
                if (!(url.equals(downloadedUpdateUrl) && target.exists() && target.length() > 0)) {
                    download(url, target);
                    downloadedUpdateUrl = url;
                }
                // Le fichier doit etre EDP Mobile (meme nom de paquet) : Android
                // refusera de toute facon une autre signature.
                PackageInfo archive = getContext().getPackageManager().getPackageArchiveInfo(target.getAbsolutePath(), 0);
                if (archive == null || !getContext().getPackageName().equals(archive.packageName)) {
                    target.delete();
                    downloadedUpdateUrl = null;
                    call.reject("Le fichier telecharge n'est pas EDP Mobile");
                    return;
                }
                if (Build.VERSION.SDK_INT >= 26 && !getContext().getPackageManager().canRequestPackageInstalls()) {
                    // Une seule fois : autoriser EDP Mobile a installer des applis.
                    Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
                    settings.setData(Uri.parse("package:" + getContext().getPackageName()));
                    tryStart(settings);
                    JSObject result = new JSObject();
                    result.put("status", "needs-permission");
                    call.resolve(result);
                    return;
                }
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", target);
                Intent install = new Intent(Intent.ACTION_VIEW);
                install.setDataAndType(uri, "application/vnd.android.package-archive");
                install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(install);
                JSObject result = new JSObject();
                result.put("status", "installing");
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Telechargement impossible : verifie ta connexion");
            }
        }).start();
    }

    private void download(String url, File target) throws Exception {
        File folder = target.getParentFile();
        if (folder != null && !folder.exists()) folder.mkdirs();
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setInstanceFollowRedirects(true);
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(30000);
        int code = connection.getResponseCode();
        // Redirection vers un autre hote GitHub (release-assets...) : on suit a la main.
        int hops = 0;
        while ((code == 301 || code == 302 || code == 303 || code == 307 || code == 308) && hops++ < 5) {
            String next = connection.getHeaderField("Location");
            connection.disconnect();
            if (next == null || !allowedUpdateUrl(next)) throw new Exception("redirection refusee");
            connection = (HttpURLConnection) new URL(next).openConnection();
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(30000);
            code = connection.getResponseCode();
        }
        if (code != 200) throw new Exception("HTTP " + code);
        long total = connection.getContentLengthLong();
        File partial = new File(target.getAbsolutePath() + ".part");
        try (InputStream input = connection.getInputStream(); FileOutputStream output = new FileOutputStream(partial)) {
            byte[] buffer = new byte[64 * 1024];
            long done = 0;
            int lastPercent = -1;
            int read;
            while ((read = input.read(buffer)) != -1) {
                output.write(buffer, 0, read);
                done += read;
                if (total > 0) {
                    int percent = (int) (done * 100 / total);
                    if (percent != lastPercent) {
                        lastPercent = percent;
                        JSObject progress = new JSObject();
                        progress.put("percent", percent);
                        notifyListeners("updateProgress", progress);
                    }
                }
            }
        } finally {
            connection.disconnect();
        }
        if (target.exists()) target.delete();
        if (!partial.renameTo(target)) throw new Exception("fichier");
    }

    /* ---------- Appareil photo (lecteur de QR des Amis) ---------- */

    /**
     * Demande l'autorisation Appareil photo avant que la page ouvre la camera
     * (sinon la demande de la WebView pouvait rester sans reponse).
     * Resout { granted }.
     */
    @PluginMethod
    public void requestCamera(PluginCall call) {
        if (getPermissionState("camera") == PermissionState.GRANTED) {
            resolveGranted(call, true);
            return;
        }
        requestPermissionForAlias("camera", call, "cameraCallback");
    }

    @PermissionCallback
    private void cameraCallback(PluginCall call) {
        resolveGranted(call, getPermissionState("camera") == PermissionState.GRANTED);
    }

    /**
     * Lecteur de QR code natif (zxing-android-embedded) : contourne les blocages
     * de getUserMedia dans certaines WebView Android.
     * Resout { text } ou { cancelled: true }.
     */
    @PluginMethod
    public void scanQr(PluginCall call) {
        if (getPermissionState("camera") == PermissionState.GRANTED) {
            launchQrScanner(call);
            return;
        }
        requestPermissionForAlias("camera", call, "scanQrPermissionCallback");
    }

    @PermissionCallback
    private void scanQrPermissionCallback(PluginCall call) {
        if (getPermissionState("camera") == PermissionState.GRANTED) {
            launchQrScanner(call);
        } else {
            call.reject("not_allowed");
        }
    }

    private void launchQrScanner(PluginCall call) {
        try {
            ScanOptions options = new ScanOptions();
            options.setDesiredBarcodeFormats(ScanOptions.QR_CODE);
            options.setPrompt("Vise le QR code de ton ami");
            options.setBeepEnabled(false);
            options.setOrientationLocked(true); // portrait (voir AndroidManifest)
            Intent intent = options.createScanIntent(getActivity());
            startActivityForResult(call, intent, "scanQrActivityCallback");
        } catch (Exception error) {
            call.reject("scan_unavailable");
        }
    }

    @ActivityCallback
    private void scanQrActivityCallback(PluginCall call, ActivityResult result) {
        if (call == null) return;
        IntentResult parsed = IntentIntegrator.parseActivityResult(result.getResultCode(), result.getData());
        JSObject response = new JSObject();
        if (parsed != null && parsed.getContents() != null) {
            response.put("text", parsed.getContents());
        } else {
            response.put("cancelled", true);
        }
        call.resolve(response);
    }
}
