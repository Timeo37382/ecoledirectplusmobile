package plus.ecoledirecte.mobile;

import android.content.Context;
import android.content.SharedPreferences;

import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;

/**
 * Rattrapage des notifications : si le telephone etait hors ligne ou eteint
 * quand une notification est partie, elle peut se perdre en route. C'est le
 * telephone qui redemande au serveur celles des 3 derniers jours, et affiche
 * celles qui ne sont jamais arrivees :
 * - une demande attend toujours "le reseau" : Android la lance des que la
 *   connexion revient (puis la suivante est reprogrammee 5 min plus tard) ;
 * - au demarrage du telephone (BootReceiver), des qu'internet est la ;
 * - filet de securite : toutes les 15 min.
 */
public class CatchUpWorker extends Worker {

    private static final String SERVER = "https://ecoledirectplusmobile.vercel.app";
    private static final String PERIODIC = "edp-catch-up";
    private static final String NOW = "edp-catch-up-now";
    private static final String NEXT = "edp-catch-up-next";
    private static final long NEXT_DELAY_MIN = 5;

    private static Constraints online() {
        return new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
    }

    /** Demande tout de suite (ou des que le reseau revient). */
    static void runSoon(Context context) {
        String endpoint = EdpNotifier.prefs(context).getString(ENDPOINT, "");
        if (endpoint == null || endpoint.isEmpty()) return;
        WorkManager.getInstance(context).enqueueUniqueWork(NOW, ExistingWorkPolicy.REPLACE,
                new OneTimeWorkRequest.Builder(CatchUpWorker.class).setConstraints(online()).build());
    }

    /** Prochaine demande : dans 5 min, ou au retour du reseau si on est hors ligne a ce moment. */
    private static void scheduleNext(Context context) {
        WorkManager.getInstance(context).enqueueUniqueWork(NEXT, ExistingWorkPolicy.REPLACE,
                new OneTimeWorkRequest.Builder(CatchUpWorker.class)
                        .setConstraints(online())
                        .setInitialDelay(NEXT_DELAY_MIN, TimeUnit.MINUTES)
                        .build());
    }
    static final String ENDPOINT = "endpoint";
    private static final String SINCE = "since";
    /** Notifications desactivees dans l'appli : pas de rattrapage. */
    private static final String DISABLED = "disabled";
    /** Adresse confirmee par le serveur (abonnement actif). */
    static final String CONFIRMED = "confirmed";

    public CatchUpWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    /**
     * Au lancement et au demarrage du telephone : l'appli retrouve elle-meme
     * son jeton Firebase (elle ne depend pas de la memoire de la page) et
     * active le rattrapage. Le serveur dira s'il connait cet appareil.
     */
    static void ensure(Context context) {
        Context app = context.getApplicationContext();
        if (EdpNotifier.prefs(app).getBoolean(DISABLED, false)) return;
        try {
            com.google.firebase.messaging.FirebaseMessaging.getInstance().getToken().addOnSuccessListener((token) -> {
                if (token == null || token.isEmpty()) return;
                String endpoint = "fcm:" + token;
                if (endpoint.equals(EdpNotifier.prefs(app).getString(ENDPOINT, ""))) {
                    runSoon(app);
                } else {
                    start(app, endpoint);
                }
            });
        } catch (Exception ignored) {
            // Firebase indisponible : rien
        }
    }

    /** Appele par la page (EdpDevice.setPushEndpoint). Endpoint vide : notifications desactivees. */
    static void configure(Context context, String endpoint) {
        if (endpoint == null || endpoint.isEmpty()) {
            EdpNotifier.prefs(context).edit().putBoolean(DISABLED, true).remove(CONFIRMED).apply();
            stop(context);
            return;
        }
        EdpNotifier.prefs(context).edit().putBoolean(DISABLED, false).apply();
        start(context, endpoint);
    }

    private static void stop(Context context) {
        WorkManager work = WorkManager.getInstance(context);
        work.cancelUniqueWork(PERIODIC);
        work.cancelUniqueWork(NEXT);
        work.cancelUniqueWork(NOW);
    }

    private static void start(Context context, String endpoint) {
        SharedPreferences prefs = EdpNotifier.prefs(context);
        WorkManager work = WorkManager.getInstance(context);
        SharedPreferences.Editor editor = prefs.edit().putString(ENDPOINT, endpoint);
        // Premiere fois : on ne remonte pas les anciennes notifications.
        if (!prefs.contains(SINCE)) editor.putLong(SINCE, System.currentTimeMillis());
        editor.apply();

        work.enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP,
                new PeriodicWorkRequest.Builder(CatchUpWorker.class, 15, TimeUnit.MINUTES).setConstraints(online()).build());
        runSoon(context);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context context = getApplicationContext();
        SharedPreferences prefs = EdpNotifier.prefs(context);
        String endpoint = prefs.getString(ENDPOINT, "");
        if (endpoint == null || endpoint.isEmpty()) return Result.success();
        // Toujours une demande en attente du reseau : rattrapage des la reconnexion.
        scheduleNext(context);
        long since = prefs.getLong(SINCE, System.currentTimeMillis());
        try {
            JSONObject request = new JSONObject();
            request.put("endpoint", endpoint);
            request.put("since", since);
            request.put("dataOnly", true);

            HttpURLConnection connection = (HttpURLConnection) new URL(SERVER + "/edp-push?action=inbox").openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(20000);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            try (OutputStream out = connection.getOutputStream()) {
                out.write(request.toString().getBytes(StandardCharsets.UTF_8));
            }
            int status = connection.getResponseCode();
            if (status == 404) {
                // Le serveur ne connait pas cet appareil : on arrete (l'appli
                // reessaiera a son prochain lancement).
                prefs.edit().remove(CONFIRMED).apply();
                stop(context);
                return Result.success();
            }
            if (status != 200) return Result.retry();
            prefs.edit().putString(CONFIRMED, endpoint).apply();
            JSONObject response = new JSONObject(read(connection.getInputStream()));
            JSONArray events = response.optJSONArray("events");
            long newest = since;
            if (events != null) {
                for (int index = 0; index < events.length(); index++) {
                    JSONObject event = events.getJSONObject(index);
                    long at = event.optLong("at", 0);
                    newest = Math.max(newest, at);
                    String id = event.optString("id");
                    if (EdpNotifier.wasDelivered(context, id)) continue;
                    // Appli ouverte : affichee dans la page (facon Xbox).
                    if (EdpDevicePlugin.deliverToPage(id, event.optString("title"), event.optString("body"), event.optString("url"), event.optString("type"))) {
                        EdpNotifier.markDelivered(context, id);
                        continue;
                    }
                    EdpNotifier.show(context, event.optString("id"), event.optString("title"), event.optString("body"), event.optString("url"));
                }
            }
            prefs.edit().putLong(SINCE, newest).apply();
            return Result.success();
        } catch (Exception error) {
            return Result.retry();
        }
    }

    private static String read(InputStream input) throws java.io.IOException {
        try (InputStream in = input; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            int count;
            while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
            return out.toString("UTF-8");
        }
    }
}
