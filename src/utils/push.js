/**
 * Abonnement aux notifications push (appli fermee), cote appli.
 * Le serveur correspondant est api/push.js (route /edp-push).
 */

const ENDPOINT = "/edp-push";

/* ---------- Appli Android (APK) : Firebase Cloud Messaging ----------
 * Pas de Web Push dans l'APK : l'abonnement est { endpoint: "fcm:<jeton>" }
 * (jeton Firebase de l'appareil), garde ici en local. Le serveur envoie via
 * Firebase (api/push.js). Detection sans importer Capacitor (ce fichier est
 * aussi charge par les tests Node). */
const NATIVE_ENDPOINT_KEY = "edp-native-push-endpoint";

function isNative() {
    return Boolean(globalThis.window?.Capacitor?.isNativePlatform?.());
}

function nativeSubscription() {
    const endpoint = globalThis.localStorage?.getItem(NATIVE_ENDPOINT_KEY);
    if (!endpoint) return null;
    return {
        endpoint,
        toJSON: () => ({ endpoint }),
        unsubscribe: async () => {
            globalThis.localStorage?.removeItem(NATIVE_ENDPOINT_KEY);
            syncNativeCatchUp();
            try {
                const { PushNotifications } = await import("@capacitor/push-notifications");
                await PushNotifications.unregister();
            } catch {
                // Rien a faire : le serveur a deja oublie l'appareil.
            }
            return true;
        },
    };
}

/** Jeton Firebase de l'appareil (15 s au plus). */
async function nativePushToken() {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    return new Promise((resolve, reject) => {
        let handles = [];
        const done = (callback) => {
            clearTimeout(timer);
            handles.forEach((handle) => handle.remove());
            callback();
        };
        const timer = setTimeout(() => done(() => reject(new Error("Firebase ne répond pas : vérifie ta connexion et réessaie."))), 15000);
        Promise.all([
            PushNotifications.addListener("registration", (token) => done(() => resolve(token.value))),
            PushNotifications.addListener("registrationError", () => done(() => reject(new Error("Inscription aux notifications impossible sur ce téléphone.")))),
        ]).then((list) => {
            handles = list;
            return PushNotifications.register();
        }).catch((error) => done(() => reject(error)));
    });
}

/**
 * APK : notification recue appli ouverte -> facon Xbox (evenement
 * "edp-native-push", voir App.jsx) ; toucher une notification -> ouvre la
 * bonne page. A appeler une fois au demarrage.
 */
/** Donne a la partie native l'adresse d'abonnement (vide = notifications desactivees). */
function syncNativeCatchUp() {
    const endpoint = globalThis.localStorage?.getItem(NATIVE_ENDPOINT_KEY) ?? "";
    import("./native").then(({ EdpDevice }) => EdpDevice.setPushEndpoint({ endpoint })).catch(() => {});
}

/**
 * Au lancement : l'adresse d'abonnement peut manquer a la page (memoire
 * effacee) alors que le serveur envoie bien les notifications. La partie
 * native la connait (confirmee par le serveur) : on la remet.
 */
async function restoreNativeEndpoint() {
    const local = globalThis.localStorage?.getItem(NATIVE_ENDPOINT_KEY);
    try {
        const { EdpDevice } = await import("./native");
        if (local) {
            await EdpDevice.setPushEndpoint({ endpoint: local });
            return;
        }
        const { endpoint } = await EdpDevice.pushEndpoint();
        if (typeof endpoint === "string" && endpoint.startsWith("fcm:")) {
            globalThis.localStorage?.setItem(NATIVE_ENDPOINT_KEY, endpoint);
        }
    } catch {
        // ancienne APK : rien
    }
}

export async function initNativePush() {
    if (!isNative()) return;
    // Rattrapage des notifications perdues (CatchUpWorker.java).
    restoreNativeEndpoint();
    // Notification rattrapee alors que l'appli est ouverte (CatchUpWorker.java).
    import("./native").then(({ EdpDevice }) => EdpDevice.addListener("pushCatchUp", (event) => {
        window.dispatchEvent(new CustomEvent("edp-native-push", { detail: event }));
    })).catch(() => {});
    try {
        const { PushNotifications } = await import("@capacitor/push-notifications");
        await PushNotifications.addListener("pushNotificationReceived", (notification) => {
            // Appli en arriere-plan : c'est l'appli native qui l'affiche.
            if (document.visibilityState === "hidden") return;
            window.dispatchEvent(new CustomEvent("edp-native-push", {
                detail: { title: notification.title, body: notification.body, ...(notification.data ?? {}) },
            }));
        });
        await PushNotifications.addListener("pushNotificationActionPerformed", (action) => {
            const url = action.notification?.data?.url;
            if (typeof url === "string" && url.startsWith("/")) {
                window.history.pushState({}, "", url);
                window.dispatchEvent(new PopStateEvent("popstate"));
            }
        });
    } catch {
        // Sans le module natif (ancienne APK) : rien.
    }
}

function base64UrlToUint8Array(value) {
    const padding = "=".repeat((4 - (value.length % 4)) % 4);
    const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
    return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

export function pushSupported() {
    if (isNative()) return true;
    return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

async function registration() {
    if (!("serviceWorker" in navigator)) return null;
    return (await navigator.serviceWorker.getRegistration()) ?? null;
}

// Compte suivi par le serveur sur cet appareil (pour que l'appli ne renvoie
// pas, a l'ouverture, les notifications deja envoyees par le serveur).
const PUSH_ACCOUNT_KEY = "edp-push-account";

/** true si le serveur envoie deja les notifications de ce compte a cet appareil. */
export async function isServerPushActiveFor(accountId) {
    try {
        if (!pushSupported()) return false;
        const stored = localStorage.getItem(PUSH_ACCOUNT_KEY);
        if (stored !== null && stored !== String(accountId)) return false;
        const active = Boolean(await getPushSubscription());
        // Abonnements faits avant ce reglage : le compte ouvert est celui suivi.
        if (active && stored === null) localStorage.setItem(PUSH_ACCOUNT_KEY, String(accountId));
        return active;
    } catch {
        return false;
    }
}

export async function getPushSubscription() {
    if (isNative()) return nativeSubscription();
    const reg = await registration();
    return reg?.pushManager ? reg.pushManager.getSubscription() : null;
}

async function post(action, body) {
    const response = await fetch(`${ENDPOINT}?action=${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.code !== 200) {
        throw new Error(data.message || "Le serveur de notifications ne répond pas.");
    }
    return data;
}

/**
 * Secours si le cron (cron-job.org) s'arrete : a l'ouverture de l'appli, si
 * la derniere verification du serveur date de plus de 20 min, on la relance.
 * Le serveur limite deja a une verification toutes les 4 min.
 */
export async function kickServerCheckIfStale() {
    try {
        const response = await fetch(`${ENDPOINT}?action=history&limit=1`, { cache: "no-store" });
        const data = await response.json();
        const last = data?.checks?.[0]?.at ? new Date(data.checks[0].at).getTime() : 0;
        if (Date.now() - last < 20 * 60_000) return;
        await fetch(`${ENDPOINT}?action=check`, { cache: "no-store", headers: { "x-edp-source": "app" } });
    } catch {
        // Sans reseau : rien.
    }
}

/**
 * @param credentials { username, password, cn, cv }
 * @param account     compte actif (accountsListState[activeAccount])
 */
export async function subscribePush({ credentials, account, accountIndex, types }) {
    if (!pushSupported()) throw new Error("Ce navigateur ne gère pas les notifications push.");
    if (!credentials?.username || !credentials?.password) {
        throw new Error("Identifiants indisponibles : déconnecte-toi puis reconnecte-toi, et réessaie.");
    }
    if (isNative()) {
        await subscribeNativePush({ credentials, account, accountIndex, types });
        return;
    }
    if (Notification.permission !== "granted") {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") throw new Error("Les notifications ne sont pas autorisées sur cet appareil.");
    }

    const keyResponse = await fetch(`${ENDPOINT}?action=key`, { cache: "no-store" });
    const keyData = await keyResponse.json().catch(() => ({}));
    if (!keyData.publicKey) throw new Error(keyData.message || "Notifications push non configurées sur le serveur.");

    const reg = await registration();
    if (!reg) throw new Error("Le service de l'appli n'est pas prêt : recharge la page et réessaie.");
    let subscription = await reg.pushManager.getSubscription();
    if (!subscription) {
        subscription = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: base64UrlToUint8Array(keyData.publicKey),
        });
    }

    try {
        await post("subscribe", {
            subscription: subscription.toJSON(),
            username: credentials.username,
            password: credentials.password,
            cn: credentials.cn ?? "",
            cv: credentials.cv ?? "",
            accountId: account.id,
            accountIndex,
            types,
        });
    } catch (error) {
        await subscription.unsubscribe().catch(() => {});
        throw error;
    }
    localStorage.setItem(PUSH_ACCOUNT_KEY, String(account.id));
}

async function subscribeNativePush({ credentials, account, accountIndex, types }) {
    const { requestNotificationPermission } = await import("./notifications.js");
    if (await requestNotificationPermission() !== "granted") {
        throw new Error("Les notifications ne sont pas autorisées sur ce téléphone.");
    }
    const endpoint = `fcm:${await nativePushToken()}`;
    await post("subscribe", {
        subscription: { endpoint },
        username: credentials.username,
        password: credentials.password,
        cn: credentials.cn ?? "",
        cv: credentials.cv ?? "",
        accountId: account.id,
        accountIndex,
        types,
    });
    localStorage.setItem(NATIVE_ENDPOINT_KEY, endpoint);
    localStorage.setItem(PUSH_ACCOUNT_KEY, String(account.id));
    syncNativeCatchUp();
}

/**
 * Supprime l'abonnement du serveur (identifiants compris), PUIS de l'appareil.
 * Si le serveur ne repond pas, l'abonnement local est garde : l'option reste
 * "activee" et l'eleve peut reessayer, au lieu de croire ses identifiants
 * effaces alors qu'ils sont encore sur le serveur.
 */
export async function unsubscribePush({ getSubscription = getPushSubscription, send = post } = {}) {
    const subscription = await getSubscription();
    if (!subscription) return;
    await send("unsubscribe", { endpoint: subscription.endpoint });
    await subscription.unsubscribe().catch(() => {});
    globalThis.localStorage?.removeItem(PUSH_ACCOUNT_KEY);
}

/**
 * Deconnexion volontaire : l'appareil ne doit plus recevoir les nouveautes de
 * ce compte (appareil prete ou partage), et le serveur doit oublier les
 * identifiants. Ne bloque jamais la deconnexion.
 */
export function unsubscribePushOnLogout() {
    if (!pushSupported()) return Promise.resolve();
    return unsubscribePush().catch(() => {});
}

export async function updatePushTypes(types) {
    const subscription = await getPushSubscription();
    if (!subscription) return;
    await post("update", { endpoint: subscription.endpoint, types });
}

/** Demande au serveur une notification de test pour cet appareil uniquement. */
export async function sendServerTestPush() {
    const subscription = await getPushSubscription();
    if (!subscription) throw new Error("Active d'abord « Même quand l'appli est fermée ».");
    await post("test-self", { endpoint: subscription.endpoint });
}
