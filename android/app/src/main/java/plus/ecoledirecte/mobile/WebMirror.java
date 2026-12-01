package plus.ecoledirecte.mobile;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Mode hors ligne de l'appli : une copie du site (page + fichiers /assets,
 * /fonts, /images utilises) est gardee dans le telephone, mise a jour a
 * chaque lancement en ligne. Sans reseau, l'appli sert cette copie elle-meme
 * A L'ADRESSE DU SITE : la page retrouve ses donnees gardees (memes
 * localStorage / IndexedDB) et le mode hors ligne du site fonctionne.
 *
 * (Le service worker du site ne peut pas le faire ici : la WebView Android ne
 * lui confie pas le chargement de la page.)
 */
public final class WebMirror {

    static final String HOST = "ecoledirectplusmobile.vercel.app";
    private static final String ORIGIN = "https://" + HOST;
    private static final String DIR = "web-mirror";
    private static final Pattern FILES = Pattern.compile("(?:^|[^\\w])/?((?:assets|fonts|images)/[\\w./-]+\\.(?:js|css|woff2?|ttf|png|svg|webp|jpg|ico))");
    private static final int MAX_FILES = 400;
    private static final Map<String, String> TYPES = new HashMap<>();

    static {
        TYPES.put("html", "text/html");
        TYPES.put("js", "application/javascript");
        TYPES.put("css", "text/css");
        TYPES.put("woff2", "font/woff2");
        TYPES.put("woff", "font/woff");
        TYPES.put("ttf", "font/ttf");
        TYPES.put("png", "image/png");
        TYPES.put("svg", "image/svg+xml");
        TYPES.put("webp", "image/webp");
        TYPES.put("jpg", "image/jpeg");
        TYPES.put("ico", "image/x-icon");
    }

    /** Le site n'a pas repondu pendant cette session : on sert la copie. */
    private static volatile boolean forced = false;
    private static volatile boolean syncing = false;

    private WebMirror() {}

    private static File root(Context context) {
        return new File(context.getFilesDir(), DIR);
    }

    static boolean isReady(Context context) {
        return new File(root(context), "index.html").isFile();
    }

    static void force() {
        forced = true;
    }

    /** Internet joignable (reseau valide par Android). */
    static boolean isOnline(Context context) {
        try {
            ConnectivityManager manager = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
            Network network = manager == null ? null : manager.getActiveNetwork();
            NetworkCapabilities caps = network == null ? null : manager.getNetworkCapabilities(network);
            return caps != null
                    && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
        } catch (Exception error) {
            return true;
        }
    }

    /**
     * Reponse depuis la copie, ou null (requete normale). Seulement hors ligne
     * (ou si le site ne repond pas), et seulement pour le site lui-meme.
     */
    static WebResourceResponse serve(Context context, WebResourceRequest request) {
        Uri url = request.getUrl();
        if (!"GET".equalsIgnoreCase(request.getMethod()) || !HOST.equalsIgnoreCase(url.getHost())) return null;
        if (!forced && isOnline(context)) return null;
        if (!isReady(context)) return null;
        String path = url.getPath() == null ? "/" : url.getPath();
        File file = null;
        if (path.matches("^/(assets|fonts|images)/[\\w./-]+$") && !path.contains("..")) {
            file = new File(root(context), path.substring(1));
        }
        boolean page = request.isForMainFrame() || acceptsHtml(request);
        if ((file == null || !file.isFile()) && page && !path.startsWith("/edp-") && !path.startsWith("/api/")) {
            file = new File(root(context), "index.html"); // appli a page unique
        }
        if (file == null || !file.isFile()) return null;
        try {
            String name = file.getName();
            String extension = name.substring(name.lastIndexOf('.') + 1).toLowerCase();
            String type = TYPES.containsKey(extension) ? TYPES.get(extension) : "application/octet-stream";
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            headers.put("Access-Control-Allow-Origin", ORIGIN);
            return new WebResourceResponse(type, "UTF-8", 200, "OK", headers, new FileInputStream(file));
        } catch (IOException error) {
            return null;
        }
    }

    private static boolean acceptsHtml(WebResourceRequest request) {
        for (Map.Entry<String, String> header : request.getRequestHeaders().entrySet()) {
            if ("accept".equalsIgnoreCase(header.getKey()) && header.getValue().contains("text/html")) return true;
        }
        return false;
    }

    /** Met la copie a jour (en arriere-plan, au lancement, si en ligne). */
    static void syncInBackground(Context context) {
        Context app = context.getApplicationContext();
        if (syncing || !isOnline(app)) return;
        syncing = true;
        new Thread(() -> {
            try {
                sync(app);
            } catch (Exception ignored) {
                // la copie precedente reste utilisable
            } finally {
                syncing = false;
            }
        }, "edp-web-mirror").start();
    }

    private static void sync(Context context) throws IOException {
        File dir = root(context);
        byte[] index = download(ORIGIN + "/");
        if (index == null) return;
        String html = new String(index, StandardCharsets.UTF_8);
        if (!html.contains("<div id=\"root\"")) return;

        Set<String> wanted = new LinkedHashSet<>();
        Deque<String> toRead = new ArrayDeque<>();
        collect(html, wanted, toRead);
        while (!toRead.isEmpty() && wanted.size() < MAX_FILES) {
            String path = toRead.poll();
            File file = new File(dir, path);
            byte[] content = file.isFile() && path.startsWith("assets/") ? readFile(file) : download(ORIGIN + "/" + path);
            if (content == null) return; // reseau coupe : on garde l'ancienne copie
            if (!file.isFile()) writeFile(file, content);
            if (path.endsWith(".js") || path.endsWith(".css")) {
                collect(new String(content, StandardCharsets.UTF_8), wanted, toRead);
            }
        }
        // Tous les fichiers sont la : la nouvelle page peut remplacer l'ancienne.
        writeFile(new File(dir, "index.html"), index);
        // Menage : fichiers des anciennes versions.
        for (String sub : new String[] { "assets", "fonts", "images" }) {
            File folder = new File(dir, sub);
            File[] files = folder.listFiles();
            if (files == null) continue;
            for (File file : files) {
                if (!wanted.contains(sub + "/" + file.getName())) file.delete();
            }
        }
    }

    private static void collect(String text, Set<String> wanted, Deque<String> toRead) {
        Matcher matcher = FILES.matcher(text);
        while (matcher.find()) {
            String path = matcher.group(1);
            if (path.contains("..") || path.split("/").length != 2) continue;
            if (wanted.add(path)) toRead.add(path);
        }
    }

    private static byte[] download(String address) {
        try {
            HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(30000);
            if (connection.getResponseCode() != 200) return null;
            try (InputStream in = connection.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[16384];
                int count;
                while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
                return out.toByteArray();
            }
        } catch (IOException error) {
            return null;
        }
    }

    private static byte[] readFile(File file) throws IOException {
        try (InputStream in = new FileInputStream(file); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[16384];
            int count;
            while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
            return out.toByteArray();
        }
    }

    private static void writeFile(File file, byte[] content) throws IOException {
        File parent = file.getParentFile();
        if (parent != null && !parent.isDirectory() && !parent.mkdirs()) throw new IOException("mkdirs");
        File temp = new File(file.getPath() + ".tmp");
        try (FileOutputStream out = new FileOutputStream(temp)) {
            out.write(content);
        }
        if (!temp.renameTo(file)) {
            file.delete();
            if (!temp.renameTo(file)) throw new IOException("rename");
        }
    }
}
