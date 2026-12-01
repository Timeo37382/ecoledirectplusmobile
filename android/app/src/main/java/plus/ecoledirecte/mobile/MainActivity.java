package plus.ecoledirecte.mobile;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.os.Build;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.webkit.PermissionRequest;

import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

import java.util.Arrays;

public class MainActivity extends BridgeActivity {

    /** Canal des notifications de nouveautes (meme id que dans AndroidManifest.xml et api/push.js). */
    public static final String CHANNEL_ID = "edp-nouveautes";

    /** Appli a l'ecran : les notifications s'affichent dans la page (facon Xbox). */
    private static volatile boolean foreground = false;

    public static boolean isInForeground() {
        return foreground;
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Raccourcis vers les reglages du telephone (EdpDevicePlugin.java).
        registerPlugin(EdpDevicePlugin.class);
        super.onCreate(savedInstanceState);
        // Apercu de l'appareil photo (lecteur de QR des Amis) : la video doit
        // pouvoir demarrer sans toucher.
        // Le Bridge de Capacitor est pret apres super.onCreate() ; onResume
        // sert de filet si jamais il ne l'etait pas encore.
        setupWebView();
        createNotificationChannel();
        // Rattrapage des notifications perdues (sans attendre la page).
        CatchUpWorker.ensure(this);
        // Ouverte depuis une notification affichee par l'appli : bonne page.
        String url = notificationUrl(getIntent());
        if (url != null && savedInstanceState == null && getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().loadUrl("https://ecoledirectplusmobile.vercel.app" + url);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String url = notificationUrl(intent);
        if (url != null && getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().evaluateJavascript(
                    "window.history.pushState({}, '', '" + url + "');window.dispatchEvent(new PopStateEvent('popstate'));", null);
        }
    }

    private static String notificationUrl(Intent intent) {
        String url = intent == null ? null : intent.getStringExtra(EdpNotifier.EXTRA_URL);
        return url == null ? null : EdpNotifier.safeUrl(url);
    }

    @Override
    public void onPause() {
        foreground = false;
        super.onPause();
    }

    @Override
    public void onResume() {
        foreground = true;
        super.onResume();
        // Deuxieme garde-fou : si le Bridge n'etait pas encore pret dans onCreate,
        // on repose le WebChromeClient au retour de l'appli en avant-plan.
        setupWebView();
    }

    private boolean webViewSetupDone = false;

    private void setupWebView() {
        if (webViewSetupDone) return;
        if (getBridge() == null || getBridge().getWebView() == null) return;
        webViewSetupDone = true;

        // Autoplay video sans geste (flux camera du lecteur de QR).
        getBridge().getWebView().getSettings().setMediaPlaybackRequiresUserGesture(false);

        // Camera de la page (lecteur de QR) : si Android a deja accorde
        // l'acces camera a l'appli, on l'accorde directement a la WebView
        // (evite la boite native de Capacitor qui pouvait rester sans reponse).
        getBridge().getWebView().setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                boolean camera = Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE);
                boolean audio = Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE);
                boolean granted = ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
                if (camera && !audio && granted) {
                    runOnUiThread(() -> request.grant(new String[] { PermissionRequest.RESOURCE_VIDEO_CAPTURE }));
                    return;
                }
                super.onPermissionRequest(request);
            }
        });
    }

    /**
     * Canal "Nouveautes EDP" en importance haute : banniere, son et vibration.
     * Le son pourra etre personnalise ensuite (fichier dans res/raw).
     */
    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null || manager.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Nouveautés EDP", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Notes, devoirs, messages, emploi du temps, vie scolaire et documents");
        channel.enableVibration(true);
        manager.createNotificationChannel(channel);
    }
}
