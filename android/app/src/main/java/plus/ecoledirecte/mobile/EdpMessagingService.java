package plus.ecoledirecte.mobile;

import androidx.annotation.NonNull;

import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

/**
 * Remplace le service Firebase de Capacitor (voir AndroidManifest.xml).
 * Appli ouverte : la page affiche la notification facon Xbox (comme avant).
 * Appli fermee : message "donnees seules" -> notification affichee ici, et
 * notee comme recue (le rattrapage ne la remontrera pas).
 */
public class EdpMessagingService extends MessagingService {

    @Override
    public void onMessageReceived(@NonNull RemoteMessage remoteMessage) {
        super.onMessageReceived(remoteMessage); // vers la page (appli ouverte)
        Map<String, String> data = remoteMessage.getData();
        String id = data.get("tag");
        if (remoteMessage.getNotification() != null) {
            // Ancien format : Android l'a deja affichee.
            EdpNotifier.markDelivered(this, id);
            return;
        }
        if (MainActivity.isInForeground()) {
            EdpNotifier.markDelivered(this, id);
            return;
        }
        EdpNotifier.show(this, id, data.get("title"), data.get("body"), data.get("url"));
    }
}
