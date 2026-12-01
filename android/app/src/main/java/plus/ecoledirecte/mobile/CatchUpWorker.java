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
 * quand une notification est partie, elle peut se perdre en route. Des que le
 * reseau est la (et au plus toutes les 15 min, meme apres un redemarrage :
 * WorkManager s'en souvient), on demande au serveur celles des 3 derniers
 * jours et on affiche celles qui ne sont jamais arrivees.
 */
public class CatchUpWorker extends Worker {

    private static final String SERVER = "https://ecoledirectplusmobile.vercel.app";
    private static final String PERIODIC = "edp-catch-up";
    private static final String NOW = "edp-catch-up-now";
    static final String ENDPOINT = "endpoint";
    private static final String SINCE = "since";

    public CatchUpWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    /** Appele par la page (EdpDevice.setPushEndpoint). Endpoint vide : arrete. */
    static void configure(Context context, String endpoint) {
        SharedPreferences prefs = EdpNotifier.prefs(context);
        WorkManager work = WorkManager.getInstance(context);
        if (endpoint == null || endpoint.isEmpty()) {
            prefs.edit().remove(ENDPOINT).apply();
            work.cancelUniqueWork(PERIODIC);
            return;
        }
        SharedPreferences.Editor editor = prefs.edit().putString(ENDPOINT, endpoint);
        // Premiere fois : on ne remonte pas les anciennes notifications.
        if (!prefs.contains(SINCE)) editor.putLong(SINCE, System.currentTimeMillis());
        editor.apply();

        Constraints online = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        work.enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP,
                new PeriodicWorkRequest.Builder(CatchUpWorker.class, 15, TimeUnit.MINUTES).setConstraints(online).build());
        work.enqueueUniqueWork(NOW, ExistingWorkPolicy.REPLACE,
                new OneTimeWorkRequest.Builder(CatchUpWorker.class).setConstraints(online).build());
    }

    @NonNull
    @Override
    public Result doWork() {
        Context context = getApplicationContext();
        SharedPreferences prefs = EdpNotifier.prefs(context);
        String endpoint = prefs.getString(ENDPOINT, "");
        if (endpoint == null || endpoint.isEmpty()) return Result.success();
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
                // Plus abonne (notifications desactivees) : on arrete.
                configure(context, "");
                return Result.success();
            }
            if (status != 200) return Result.retry();
            JSONObject response = new JSONObject(read(connection.getInputStream()));
            JSONArray events = response.optJSONArray("events");
            long newest = since;
            if (events != null) {
                for (int index = 0; index < events.length(); index++) {
                    JSONObject event = events.getJSONObject(index);
                    long at = event.optLong("at", 0);
                    newest = Math.max(newest, at);
                    if (MainActivity.isInForeground()) {
                        // Appli ouverte : elle a deja tout (et la page s'actualise).
                        EdpNotifier.markDelivered(context, event.optString("id"));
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
