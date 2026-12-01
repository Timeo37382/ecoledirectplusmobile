/**
 * Mode hors ligne : chaque reponse EcoleDirecte de lecture ("verbe=get" :
 * notes, devoirs, emploi du temps, messages, vie scolaire...) est gardee sur
 * l'appareil (IndexedDB). Sans reseau, edpFetch (index.jsx) relit ces copies
 * et l'appli fonctionne comme d'habitude, avec un bandeau "Hors ligne".
 *
 * Rien ne quitte l'appareil ; tout est efface a la deconnexion.
 */

const DB_NAME = "edp-offline";
const STORE = "responses";
const MAX_AGE_MS = 60 * 86_400_000; // au-dela de 2 mois, une copie ne sert plus

let dbPromise = null;

function openDb() {
    if (!globalThis.indexedDB) return Promise.resolve(null);
    if (!dbPromise) {
        dbPromise = new Promise((resolve) => {
            const request = indexedDB.open(DB_NAME, 1);
            request.onupgradeneeded = () => request.result.createObjectStore(STORE);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => resolve(null);
        });
    }
    return dbPromise;
}

async function withStore(mode, action) {
    const db = await openDb();
    if (!db) return null;
    return new Promise((resolve) => {
        try {
            const transaction = db.transaction(STORE, mode);
            const request = action(transaction.objectStore(STORE));
            transaction.oncomplete = () => resolve(request?.result ?? null);
            transaction.onerror = () => resolve(null);
            transaction.onabort = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
}

/**
 * Cle de la copie : adresse (sans la version d'API) + corps de la requete.
 * null si la requete ne se garde pas (connexion, envoi, modification...).
 */
export function offlineKey(url, fetchParams) {
    const href = String(url ?? "");
    if (!/\/v3\//.test(href) || !/[?&]verbe=get\b/.test(href) || /login\.awp/.test(href)) return null;
    const path = href.replace(/^https?:\/\/[^/]+/, "").replace(/([?&])v=[^&]*&?/, "$1").replace(/[?&]$/, "");
    const body = typeof fetchParams?.body === "string" ? fetchParams.body : "";
    return `${path}|${body}`;
}

/* Emploi du temps : la plage de dates demandee change chaque jour. On garde
 * donc aussi les cours jour par jour, pour recomposer n'importe quelle plage. */

function timetableRequest(key) {
    const [path, body] = key.split("|");
    if (!/emploidutemps\.awp/.test(path)) return null;
    const start = body.match(/"dateDebut":"(\d{4}-\d{2}-\d{2})"/)?.[1];
    const end = body.match(/"dateFin":"(\d{4}-\d{2}-\d{2})"/)?.[1];
    return start && end ? { path, start, end } : null;
}

function daysBetween(start, end) {
    const days = [];
    const cursor = new Date(`${start}T12:00:00`);
    const last = new Date(`${end}T12:00:00`);
    while (cursor <= last && days.length < 62) {
        days.push(cursor.toISOString().slice(0, 10));
        cursor.setDate(cursor.getDate() + 1);
    }
    return days;
}

const dayKey = (path, day) => `edt|${path}|${day}`;

export async function rememberResponse(key, json) {
    if (!key || json?.code !== 200) return;
    const at = Date.now();
    const timetable = timetableRequest(key);
    await withStore("readwrite", (store) => {
        if (timetable && Array.isArray(json.data)) {
            for (const day of daysBetween(timetable.start, timetable.end)) {
                const courses = json.data.filter((course) => String(course?.start_date ?? "").slice(0, 10) === day);
                store.put({ courses, at }, dayKey(timetable.path, day));
            }
        }
        return store.put({ json, at }, key);
    });
}

/** { json, at } ou null. */
export async function cachedResponse(key) {
    if (!key) return null;
    const entry = await withStore("readonly", (store) => store.get(key));
    if (entry?.json && Date.now() - entry.at <= MAX_AGE_MS) return entry;

    // Emploi du temps : plage recomposee a partir des jours gardes.
    const timetable = timetableRequest(key);
    if (!timetable) return null;
    const days = daysBetween(timetable.start, timetable.end);
    const found = await Promise.all(days.map((day) => withStore("readonly", (store) => store.get(dayKey(timetable.path, day)))));
    const known = found.filter((day) => day && Date.now() - day.at <= MAX_AGE_MS);
    if (known.length === 0) return null;
    return {
        json: { code: 200, data: known.flatMap((day) => day.courses) },
        at: Math.min(...known.map((day) => day.at)),
    };
}

export async function clearOfflineCache() {
    await withStore("readwrite", (store) => store.clear());
}

/* ---------- Etat "hors ligne" (bandeau) ---------- */

export function announceOfflineData(at) {
    window.dispatchEvent(new CustomEvent("edp-offline-data", { detail: { at } }));
}

export function announceOnlineData() {
    window.dispatchEvent(new CustomEvent("edp-online-data"));
}
