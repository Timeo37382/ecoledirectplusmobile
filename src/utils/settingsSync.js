import { getSessionIdentity, SESSION_IDENTITY_HEADER } from "./api";

/**
 * Reglages du compte, synchronises entre appareils (serveur : api/prefs.js,
 * /edp-prefs?action=settings). Les reglages propres a un appareil (mode
 * d'affichage, notifications, disposition des fenetres...) n'y sont pas.
 *
 * Chaque changement est garde "en attente" sur l'appareil jusqu'a son envoi :
 * hors ligne, il part a la reconnexion. Le dernier changement l'emporte.
 */

export const SYNCED_SETTINGS = [
    "displayTheme",
    "isSepiaEnabled",
    "isHighContrastEnabled",
    "isGrayscaleEnabled",
    "isPhotoBlurEnabled",
    "isPartyModeEnabled",
    "isPeriodEventEnabled",
    "isStreamerModeEnabled",
    "gradeScale",
    "isGradeScaleEnabled",
    "lucioleFont",
    "negativeBadges",
];

export const SETTINGS_CHANGED_EVENT = "edp-settings-changed";

const KEY_PREFIX = "edp-settings-key-";
const PENDING_PREFIX = "edp-settings-pending-";

function readPending(accountId) {
    try {
        return JSON.parse(localStorage.getItem(PENDING_PREFIX + accountId) ?? "null") ?? {};
    } catch {
        return {};
    }
}

function writePending(accountId, pending) {
    if (Object.keys(pending).length > 0) localStorage.setItem(PENDING_PREFIX + accountId, JSON.stringify(pending));
    else localStorage.removeItem(PENDING_PREFIX + accountId);
}

/** Reglage change par l'utilisateur : a envoyer. */
export function queueSettingChange(accountId, setting, value) {
    if (accountId === undefined || accountId === null || !SYNCED_SETTINGS.includes(setting)) return;
    writePending(accountId, { ...readPending(accountId), [setting]: value });
    window.dispatchEvent(new Event(SETTINGS_CHANGED_EVENT));
}

/** Deconnexion : plus de cle ni de changement en attente sur cet appareil. */
export function clearSettingsSync() {
    for (const key of Object.keys(localStorage)) {
        if (key.startsWith(KEY_PREFIX) || key.startsWith(PENDING_PREFIX)) localStorage.removeItem(key);
    }
}

/**
 * Envoie les changements et lit les reglages du compte. Renvoie les valeurs a
 * appliquer ({} si rien), ou null si la synchronisation n'a pas pu se faire.
 * `local` : valeurs de l'appareil, `defaults` : valeurs d'origine.
 * `session` : { token, token2fa, setToken }, utilisee seulement la premiere
 * fois (ensuite l'appareil a sa propre cle).
 */
export async function syncAccountSettings(accountId, { local, defaults, session }) {
    const changes = readPending(accountId);
    // Premiere synchronisation du compte : ce qui a ete personnalise avant.
    const seed = {};
    for (const setting of SYNCED_SETTINGS) {
        if (!(setting in changes) && local[setting] !== undefined && local[setting] !== defaults[setting]) seed[setting] = local[setting];
    }
    const send = (key) => fetch(`/edp-prefs?action=settings&account=${encodeURIComponent(accountId)}`, {
        method: "POST",
        cache: "no-store",
        headers: {
            "Content-Type": "application/json",
            ...(key
                ? { "x-edp-prefs": key }
                : { "X-Token": session.token ?? "", "2FA-Token": session.token2fa ?? "", [SESSION_IDENTITY_HEADER]: getSessionIdentity() }),
        },
        body: JSON.stringify({ changes, seed }),
    });

    try {
        const key = localStorage.getItem(KEY_PREFIX + accountId);
        let response = await send(key);
        if (response.status === 401 && key) {
            localStorage.removeItem(KEY_PREFIX + accountId);
            response = await send(null);
        }
        const payload = await response.json().catch(() => ({}));
        const newToken = payload.token || response.headers.get("x-token");
        if (newToken) session.setToken?.(newToken);
        if (!response.ok || payload.code !== 200) return null;
        if (payload.key) localStorage.setItem(KEY_PREFIX + accountId, payload.key);

        // Changements faits pendant l'envoi : gardes pour le prochain.
        const pending = readPending(accountId);
        for (const setting of Object.keys(changes)) {
            if (pending[setting] === changes[setting]) delete pending[setting];
        }
        writePending(accountId, pending);

        const toApply = {};
        for (const setting of SYNCED_SETTINGS) {
            const value = payload.settings?.[setting];
            if (value !== undefined && !(setting in pending)) toApply[setting] = value;
        }
        return toApply;
    } catch {
        return null;
    }
}
