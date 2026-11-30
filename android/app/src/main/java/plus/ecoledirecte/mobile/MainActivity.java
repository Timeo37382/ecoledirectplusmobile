package plus.ecoledirecte.mobile;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.os.Build;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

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
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().getSettings().setMediaPlaybackRequiresUserGesture(false);
        }
        createNotificationChannel();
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
