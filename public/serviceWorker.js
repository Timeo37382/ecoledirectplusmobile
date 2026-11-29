const serviceWorkerVersion = "V1.3";
const CACHED_FILES = [
    "/cache/NetworkError.html",
    "/cache/SplashScreen.html"
]

self.addEventListener("install", (event) => {
    self.skipWaiting();
    event.waitUntil((async () => {
        const cache = await caches.open(serviceWorkerVersion);
        CACHED_FILES.map((path) => {
            cache.add(new Request(path));
        })
    })());
});

self.addEventListener("activate", (event) => {
    clients.claim();
    event.waitUntil((async () => {
        const keys = await caches.keys();
        // delete old caches
        await Promise.all(
            keys.map((key) => {
                if (!key.includes(serviceWorkerVersion)) {
                    return caches.delete(key);
                }
            })
        )
    })())
});

function cleanResponse(response) {
    const clonedResponse = response.clone();

    // Not all browsers support the Response.body stream, so fall back to reading
    // the entire body into memory as a blob.
    const bodyPromise = "body" in clonedResponse ?
        Promise.resolve(clonedResponse.body) :
        clonedResponse.blob();

    return bodyPromise.then((body) => {
        // new Response() is happy when passed either a stream or a Blob.
        return new Response(body, {
            headers: clonedResponse.headers,
            status: clonedResponse.status,
            statusText: clonedResponse.statusText,
        });
    });
}

// https://chat.openai.com/c/21cbdf9f-7de5-4fc9-a140-fe9172bba68a
self.addEventListener("fetch", (event) => {
    if (event.request.mode === "navigate" &&
        !event.request.url.includes("/awstats/awstats.pl") &&
        !event.request.url.includes("/stats-report.html") &&
        !event.request.url.includes("/roundcube") &&
        !event.request.url.includes("/sitemap.xml") &&
        !event.request.url.includes("/robots.txt")) {
        event.respondWith(
            (async () => {
                try {
                    const SplashScreen = await caches.match("/cache/SplashScreen.html");
                    const controller = new AbortController();
                    const mainPage = await fetch(event.request, { redirect: "follow", signal: controller.signal });
                    if (SplashScreen) {
                        controller.abort();
                        return cleanResponse(SplashScreen);
                        // return mainPage;
                    }
                    return cleanResponse(mainPage);
                } catch (error) {
                    console.error("error while fetching main files");
                    console.error(error.message);
                    return cleanResponse(await caches.match("/cache/NetworkError.html"));
                }
            })()
        )
    }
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
