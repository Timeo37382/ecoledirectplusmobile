package plus.ecoledirecte.mobile;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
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

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Raccourcis vers les reglages du telephone (EdpDevicePlugin.java).
        registerPlugin(EdpDevicePlugin.class);
        super.onCreate(savedInstanceState);
        // Apercu de l'appareil photo (lecteur de QR des Amis) : la video doit
        // pouvoir demarrer sans toucher.
        // NOTE : on accede au WebView apres super.onCreate() pour etre certain
        // que Capacitor a bien initialise le Bridge (sinon getBridge() peut
        // renvoyer null et le WebChromeClient n'est jamais pose).
        setupWebView();
        createNotificationChannel();
    }

    @Override
    public void onResume() {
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
