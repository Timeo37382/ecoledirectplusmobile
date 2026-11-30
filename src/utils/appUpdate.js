import { EdpDevice, isNativeApp } from "./native";

/**
 * Mise a jour de l'appli Android (APK) depuis les releases GitHub.
 *
 * Le contenu de l'APK (le site) se met deja a jour tout seul ; ceci concerne
 * l'APK elle-meme (partie native : notifications, reglages...). Au lancement,
 * l'appli compare sa version a la derniere release "apk-vX.Y.Z" ; si elle est
 * plus recente, la fenetre AppUpdatePrompt propose de l'installer.
 */

const REPOSITORY = "Timeo37382/ecoledirectplusmobile";
const CACHE_KEY = "edp-apk-latest-release";
const CACHE_MS = 5 * 60_000; // GitHub limite les requetes sans compte (60 / h par adresse)
const SNOOZE_KEY = "edp-apk-update-snooze";
const SNOOZE_MS = 24 * 3600_000;

/** "1.0.4" -> [1, 0, 4] ; compare deux versions. */
export function compareVersions(a, b) {
    const left = String(a).split(".").map((part) => parseInt(part, 10) || 0);
    const right = String(b).split(".").map((part) => parseInt(part, 10) || 0);
    for (let index = 0; index < Math.max(left.length, right.length); index++) {
        const diff = (left[index] ?? 0) - (right[index] ?? 0);
        if (diff !== 0) return diff > 0 ? 1 : -1;
    }
    return 0;
}

async function latestRelease({ fresh = false } = {}) {
    try {
        const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null");
        if (!fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.release;
    } catch {
        // cache illisible : on redemande
    }
    const response = await fetch(`https://api.github.com/repos/${REPOSITORY}/releases/latest`, {
        headers: { Accept: "application/vnd.github+json" },
        cache: "no-store",
    });
    if (!response.ok) return null;
    const data = await response.json();
    const version = String(data.tag_name ?? "").replace(/^apk-v/, "");
    const asset = (data.assets ?? []).find((item) => item.name === "EDP-Mobile.apk");
    if (!/^\d+\.\d+\.\d+$/.test(version) || !asset?.browser_download_url) return null;
    const release = {
        version,
        url: asset.browser_download_url,
        notes: String(data.body ?? "").split("\n").map((line) => line.trim()).filter(Boolean)[0]?.replace(/\*\*/g, "") ?? "",
    };
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), release }));
    return release;
}

/** { current, latest: { version, url, notes } } si une mise a jour existe, sinon null. */
export async function checkForAppUpdate({ ignoreSnooze = false, fresh = false } = {}) {
    if (!isNativeApp()) return null;
    try {
        const { versionName } = await EdpDevice.appVersion();
        const latest = await latestRelease({ fresh });
        if (!latest || compareVersions(latest.version, versionName) <= 0) return null;
        if (!ignoreSnooze) {
            const snooze = JSON.parse(localStorage.getItem(SNOOZE_KEY) ?? "null");
            if (snooze?.version === latest.version && Date.now() - snooze.at < SNOOZE_MS) return null;
        }
        return { current: versionName, latest };
    } catch {
        return null;
    }
}

export function snoozeAppUpdate(version) {
    localStorage.setItem(SNOOZE_KEY, JSON.stringify({ version, at: Date.now() }));
}

/**
 * Telecharge et lance l'installation. onProgress(percent).
 * Resout "installing" (fenetre d'Android ouverte) ou "needs-permission"
 * (l'utilisateur doit autoriser EDP Mobile a installer des applis, puis revenir).
 */
export async function installAppUpdate(url, onProgress) {
    const handle = await EdpDevice.addListener("updateProgress", (event) => onProgress?.(event.percent));
    try {
        const result = await EdpDevice.installUpdate({ url });
        return result?.status ?? "installing";
    } finally {
        handle.remove();
    }
}
