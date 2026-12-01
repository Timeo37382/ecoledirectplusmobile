// Mode hors ligne : l'appli elle-meme (page + fichiers /assets) est gardee
// pour s'ouvrir sans reseau. Les donnees EcoleDirecte sont gardees a part,
// par l'appli (src/utils/offlineCache.js) : jamais ici.
const serviceWorkerVersion = "V2.0";
const APP_CACHE = `edp-app-${serviceWorkerVersion}`;
const CACHED_FILES = [
    "/cache/NetworkError.html",
    "/index.html",
];
// Au-dela, la page en cache est servie (puis mise a jour en arriere-plan).
const NAVIGATION_TIMEOUT_MS = 6000;

self.addEventListener("install", (event) => {
    self.skipWaiting();
    event.waitUntil((async () => {
        const cache = await caches.open(APP_CACHE);
        await Promise.all(CACHED_FILES.map((path) => cache.add(new Request(path, { cache: "reload" })).catch(() => {})));
    })());
});

self.addEventListener("activate", (event) => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.filter((key) => key !== APP_CACHE).map((key) => caches.delete(key)));
        await clients.claim();
    })());
});

function cleanResponse(response) {
    const clonedResponse = response.clone();
    const bodyPromise = "body" in clonedResponse ? Promise.resolve(clonedResponse.body) : clonedResponse.blob();
    return bodyPromise.then((body) => new Response(body, {
        headers: clonedResponse.headers,
        status: clonedResponse.status,
        statusText: clonedResponse.statusText,
    }));
}

const ASSET_PATTERN = /assets\/[\w.-]+\.(?:js|css|woff2?|png|svg|webp|jpg)/g;
const assetsIn = (text) => (text.match(ASSET_PATTERN) ?? []).map((path) => `/${path}`);

/**
 * Nouvelle version de la page : on garde tous ses fichiers, y compris ceux des
 * pages pas encore ouvertes (cites dans les scripts), pour tout ouvrir hors
 * ligne. Les fichiers des anciennes versions sont retires.
 */
async function precacheFromPage(html) {
    const cache = await caches.open(APP_CACHE);
    const marker = `/__precached__${(html.match(/\/assets\/index-[\w-]+\.js/) ?? ["/?"])[0]}`;
    if (await cache.match(marker)) return;
    const wanted = new Set(assetsIn(html));
    for (const path of [...wanted]) {
        if (!path.endsWith(".js")) continue;
        try {
            const response = await fetch(path);
            if (!response.ok) continue;
            await cache.put(path, response.clone());
            const text = await response.text();
            assetsIn(text).forEach((found) => wanted.add(found));
        } catch {
            return; // reseau coupe : on reessaiera au prochain chargement
        }
    }
    for (const path of wanted) {
        if (await cache.match(path)) continue;
        try {
            const response = await fetch(path);
            if (response.ok) await cache.put(path, response);
        } catch {
            return;
        }
    }
    // Menage : fichiers /assets qui ne servent plus.
    for (const request of await cache.keys()) {
        const path = new URL(request.url).pathname;
        if ((path.startsWith("/assets/") && !wanted.has(path)) || path.startsWith("/__precached__/")) {
            await cache.delete(request);
        }
    }
    await cache.put(marker, new Response("ok"));
}

async function handleNavigation(request) {
    const cache = await caches.open(APP_CACHE);
    const network = fetch(request, { redirect: "follow" }).then(async (response) => {
        if (response.ok && (response.headers.get("content-type") ?? "").includes("text/html")) {
            const html = await response.clone().text();
            await cache.put("/index.html", response.clone());
            precacheFromPage(html).catch(() => {});
        }
        return response;
    });
    try {
        const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), NAVIGATION_TIMEOUT_MS));
        return cleanResponse(await Promise.race([network, timeout]));
    } catch {
        const cached = await cache.match("/index.html");
        if (cached) return cleanResponse(cached);
        try {
            return cleanResponse(await network);
        } catch {
            return cleanResponse(await caches.match("/cache/NetworkError.html"));
        }
    }
}

/** Fichiers de l'appli : cache d'abord (noms uniques par version), sinon reseau. */
async function handleAsset(request) {
    const cache = await caches.open(APP_CACHE);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone()).catch(() => {});
    return response;
}

/** Images, polices, sons : reseau, et copie gardee pour le hors ligne. */
async function handleStatic(request) {
    const cache = await caches.open(APP_CACHE);
    try {
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone()).catch(() => {});
        return response;
    } catch (error) {
        const cached = await cache.match(request, { ignoreSearch: true });
        if (cached) return cached;
        throw error;
    }
}

self.addEventListener("fetch", (event) => {
    const request = event.request;
    if (request.method !== "GET") return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;

    if (request.mode === "navigate") {
        const excluded = ["/awstats/awstats.pl", "/stats-report.html", "/roundcube", "/sitemap.xml", "/robots.txt"];
        if (excluded.some((path) => url.pathname.includes(path))) return;
        event.respondWith(handleNavigation(request));
        return;
    }
    if (url.pathname.startsWith("/assets/")) {
        event.respondWith(handleAsset(request));
        return;
    }
    if (/^\/(images|fonts|sfx)\//.test(url.pathname) || url.pathname === "/manifest.json") {
        event.respondWith(handleStatic(request));
    }
    // Le reste (API /edp-*, /api/...) : jamais en cache ici.
});

// Toucher une notification de nouveautes : ramene l'appli au premier plan
// sur la bonne page (notes, devoirs, messagerie, emploi du temps).
self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    // Uniquement une page de l'appli : jamais un autre site.
    const requested = new URL(event.notification.data?.url ?? "/", self.location.origin);
    const targetUrl = requested.origin === self.location.origin ? requested.href : new URL("/", self.location.origin).href;
    event.waitUntil((async () => {
        const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
        const appWindow = windows.find((client) => new URL(client.url).origin === self.location.origin);
        if (appWindow) {
            await appWindow.focus();
            if ("navigate" in appWindow) {
                return appWindow.navigate(targetUrl).catch(() => {});
            }
            return undefined;
        }
        return clients.openWindow(targetUrl);
    })());
});

// Notification envoyee par le serveur (api/push.js).
// - Appli fermee ou en arriere-plan : notification systeme.
// - Appli ouverte a l'ecran : uniquement la notification "facon Xbox" de
//   l'appli (UpdatesIsland), pas de notification systeme.
const IS_APPLE = /iphone|ipad|ipod|macintosh/i.test(self.navigator.userAgent) && !/chrome|android/i.test(self.navigator.userAgent);

function showSystemNotification(payload) {
    return self.registration.showNotification(payload.title || "Ecole Directe Plus", {
        body: payload.body || "",
        tag: payload.tag,
        icon: "/images/EDP-logo-192.png",
        // Petite icone de la barre d etat Android (sinon celle de Chrome).
        badge: "/images/EDP-notification-badge.png",
        data: { url: payload.url || "/" },
    });
}

self.addEventListener("push", (event) => {
    let payload = {};
    try {
        payload = event.data ? event.data.json() : {};
    } catch {
        payload = { title: "Ecole Directe Plus", body: event.data ? event.data.text() : "" };
    }
    event.waitUntil((async () => {
        const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
        const visible = windows.filter((client) => client.visibilityState === "visible" && new URL(client.url).origin === self.location.origin);
        if (visible.length === 0) {
            return showSystemNotification(payload);
        }
        visible.forEach((client) => client.postMessage({ type: "edp-push", payload }));
        // Safari exige qu'un push affiche une notification (sinon il finit par
        // couper l'abonnement) : on l'affiche et on la retire aussitot.
        if (IS_APPLE) {
            await showSystemNotification(payload);
            const shown = await self.registration.getNotifications(payload.tag ? { tag: payload.tag } : undefined);
            shown.forEach((notification) => notification.close());
        }
        return undefined;
    })());
});
