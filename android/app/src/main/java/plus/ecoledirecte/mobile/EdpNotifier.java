package plus.ecoledirecte.mobile;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Notifications affichees par l'appli elle-meme (messages Firebase "donnees
 * seules" et rattrapage, voir CatchUpWorker). Garde la liste des
 * notifications deja montrees : aucune n'apparait deux fois.
 */
public final class EdpNotifier {

    static final String PREFS = "edp-push";
    static final String EXTRA_URL = "edp_url";
    private static final String DELIVERED = "delivered";
    private static final int DELIVERED_MAX = 200;

    private EdpNotifier() {}

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static synchronized boolean wasDelivered(Context context, String id) {
        return id != null && !id.isEmpty() && deliveredIds(context).contains(id);
    }

    static synchronized void markDelivered(Context context, String id) {
        if (id == null || id.isEmpty()) return;
        List<String> ids = deliveredIds(context);
        if (ids.contains(id)) return;
        ids.add(id);
        while (ids.size() > DELIVERED_MAX) ids.remove(0);
        prefs(context).edit().putString(DELIVERED, String.join("\n", ids)).apply();
    }

    private static List<String> deliveredIds(Context context) {
        String stored = prefs(context).getString(DELIVERED, "");
        List<String> ids = new ArrayList<>();
        if (stored != null && !stored.isEmpty()) ids.addAll(Arrays.asList(stored.split("\n")));
        return ids;
    }

    static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null || manager.getNotificationChannel(MainActivity.CHANNEL_ID) != null) return;
        NotificationChannel channel = new NotificationChannel(MainActivity.CHANNEL_ID, "Nouveautés EDP", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Notes, devoirs, messages, emploi du temps, vie scolaire et documents");
        channel.enableVibration(true);
        manager.createNotificationChannel(channel);
    }

    /** Lien interne sur (ex. /app/0/grades) ou "/". */
    static String safeUrl(String url) {
        return url != null && url.matches("^/[A-Za-z0-9/_?=&.#-]{0,200}$") ? url : "/";
    }

    /** Affiche la notification (une seule fois par id). */
    static void show(Context context, String id, String title, String body, String url) {
        if (wasDelivered(context, id)) return;
        markDelivered(context, id);
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return;
        ensureChannel(context);

        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        open.putExtra(EXTRA_URL, safeUrl(url));
        int requestCode = (id == null ? String.valueOf(System.nanoTime()) : id).hashCode();
        PendingIntent content = PendingIntent.getActivity(context, requestCode, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, MainActivity.CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_edp)
                .setColor(0xFF5B42F1)
                .setContentTitle(title == null || title.isEmpty() ? "EDP Mobile" : title)
                .setContentText(body == null ? "" : body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body == null ? "" : body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(content);
        try {
            NotificationManagerCompat.from(context).notify(id == null ? "edp" : id, 0, builder.build());
        } catch (SecurityException ignored) {
            // notifications refusees entre-temps
        }
    }
}
