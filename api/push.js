/**
 * Notifications push (appli fermee) — Vercel Function (Node.js).
 *
 * Routage : vercel.json reecrit /edp-push vers /api/push.
 *
 *   GET  /edp-push?action=key           -> { code: 200, publicKey }      cle VAPID publique
 *   POST /edp-push?action=subscribe     { subscription, username, password, cn, cv, accountId, accountIndex, types }
 *   POST /edp-push?action=update        { endpoint, types }
 *   POST /edp-push?action=unsubscribe   { endpoint }
 *   GET  /edp-push?action=check         verification de tous les abonnes (appelee par GitHub Actions)
 *   POST /edp-push?action=test-self     { endpoint }  notification de test a cet appareil seulement
 *   POST /edp-push?action=broadcast-test   notification de test a tous les abonnes
 *   GET  /edp-push?action=status        etat des abonnements (sans donnee personnelle)
 *   GET  /edp-push?action=history       dernieres verifications : heure, duree, source,
 *        compteurs (public : aucune donnee d'eleve), pour voir si le cron passe
 *        (reserves a l'administrateur : en-tete x-edp-admin = PUSH_ADMIN_KEY,
 *        un secret DISTINCT de la cle de chiffrement ; sans PUSH_ADMIN_KEY,
 *        ces deux actions sont desactivees)
 *
 * Verification periodique : si PUSH_CHECK_SECRET est defini, action=check
 * exige l'en-tete x-edp-cron = PUSH_CHECK_SECRET (cron-job.org et GitHub
 * Actions l'envoient). Sans cette variable, l'action reste ouverte (limitee a
 * une verification toutes les 8 min).
 *
 * Fonctionnement : pour chaque abonne, le serveur se connecte a EcoleDirecte
 * (jeton reutilise tant qu'il est valide), recupere notes, cahier de texte,
 * messages et emploi du temps des 7 prochains jours, compare avec
 * l'instantane precedent (meme code que l'appli : src/utils/notifications.js)
 * et envoie les nouveautes en Web Push.
 *
 * Confidentialite :
 * - identifiants, jeton et abonnement sont chiffres (AES-256-GCM) avec
 *   PUSH_ENCRYPTION_KEY, une variable d'environnement Vercel : la base Redis
 *   seule ne permet pas de les lire ;
 * - la cle Redis est un hachage de l'adresse d'abonnement ;
 * - rien n'est journalise (ni identifiant, ni contenu).
 *
 * - quand EcoleDirecte refuse la reconnexion (mot de passe change, double
 *   authentification), identifiants et jetons sont effaces du serveur : il
 *   faut reactiver l'option. Un abonnement en pause est supprime apres 30 j.
 *
 * Appli Android (APK) : abonnement { endpoint: "fcm:<jeton Firebase>" },
 * envoye par Firebase Cloud Messaging (API v1) avec le compte de service
 * FIREBASE_SERVICE_ACCOUNT (JSON, brut ou en base64).
 *
 * Variables d'environnement : VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
 * PUSH_ENCRYPTION_KEY (32 octets en base64), PUSH_ADMIN_KEY et
 * PUSH_CHECK_SECRET (facultatifs), et la base Upstash deja utilisee par
 * /edp-prefs.
 */

import { createCipheriv, createDecipheriv, createHash, createSign, randomBytes } from "node:crypto";
import webpush from "web-push";

import { clientIp, isForeignOrigin, isRateLimited, safeErrorCode, secretMatches } from "./_lib/security.js";

import { buildSnapshot, diffSnapshots } from "../src/utils/notifications.js";
import { syncFriendFromRaw } from "./friends.js";

const ED_ORIGIN = "https://api.ecoledirecte.com";
const ED_API_VERSION = "4.69.1";
const SPOOFED_HEADERS = {
    "Origin": "https://www.ecoledirecte.com",
    "Referer": "https://www.ecoledirecte.com/",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36",
    "Content-Type": "application/x-www-form-urlencoded",
};

const SUBSCRIBERS_SET = "edp:push:subscribers";
const CHECK_LOCK_KEY = "edp:push:check-lock";
// Journal des 100 dernieres verifications (sans donnee personnelle).
const CHECK_LOG_KEY = "edp:push:check-log";
// Abonnes non traites (budget de temps depasse) : prioritaires a la suivante.
const CHECK_LEFTOVER_SET = "edp:push:check-leftover";
const CHECK_LOG_LENGTH = 100;
// Notification refusee par le service push (hors abonnement expire) :
// reessayee aux verifications suivantes pendant 24 h au plus.
const PENDING_MAX_AGE_MS = 86_400_000;
// Boite de rattrapage : notifications des 3 derniers jours, relues par l'appli
// Android quand le telephone revient en ligne (hors ligne, redemarrage...).
const INBOX_MAX = 40;
const INBOX_TTL_S = 3 * 86_400;
const INBOX_LIMIT = { limit: 30, windowS: 10 * 60 };
const PENDING_MAX = 20;
// Deux verifications completes ne peuvent pas etre plus rapprochees que ca,
// meme si quelqu'un appelle l'adresse en boucle.
// Une verification au plus toutes les 4 min (cron conseille : toutes les 5 min).
const CHECK_MIN_INTERVAL_S = 4 * 60;
// Verifications en parallele, et budget de temps (la fonction Vercel est
// coupee a 60 s) : les abonnes non traites passent en tete a la suivante.
const CHECK_CONCURRENCY = 4;
const CHECK_BUDGET_MS = 45_000;
const MAX_SEPARATE_PUSHES = 3;
// Abonnement en pause (reconnexion refusee) : supprime apres ce delai.
const PAUSED_RETENTION_MS = 30 * 86_400_000;
// L'abonnement fait une vraie connexion EcoleDirecte : on limite les essais.
const SUBSCRIBE_LIMIT_PER_IP = { limit: 10, windowS: 10 * 60 };
const SUBSCRIBE_LIMIT_PER_ACCOUNT = { limit: 5, windowS: 15 * 60 };
const MAX_CREDENTIAL_LENGTH = 256;
const MAX_ACCOUNT_INDEX = 50;
const VALID_TYPES = ["grade", "course", "message", "homework", "schoollife", "document"];
// Types qui existaient avant knownTypes : un abonne plus ancien les connait.
const LEGACY_TYPES = ["grade", "course", "message", "homework"];

/**
 * Un type ajoute apres l'abonnement (ex. vie scolaire) est active par
 * defaut, comme dans l'appli. Les types que l'eleve a decoches restent
 * decoches : on ne touche qu'aux types qu'il n'a jamais connus.
 */
function upgradeTypes(record) {
    const known = record.knownTypes ?? LEGACY_TYPES;
    const types = record.types ?? [...VALID_TYPES];
    const added = VALID_TYPES.filter((type) => !known.includes(type) && !types.includes(type));
    record.types = [...types, ...added];
    record.knownTypes = [...VALID_TYPES];
}

/* ---------- Redis (Upstash REST) ---------- */

function redisConfig() {
    const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
    return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

async function redis(config, command) {
    const response = await fetch(config.url, {
        method: "POST",
        headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
        body: JSON.stringify(command),
    });
    if (!response.ok) throw new Error("REDIS_ERROR");
    return (await response.json()).result;
}

function subscriberKey(endpoint) {
    return `edp:push:sub:${createHash("sha256").update(String(endpoint)).digest("hex")}`;
}

/* ---------- Chiffrement ---------- */

export function encryptionKey() {
    const key = Buffer.from(process.env.PUSH_ENCRYPTION_KEY ?? "", "base64");
    return key.length === 32 ? key : null;
}

export function encrypt(value, key) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const data = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
    return [iv, cipher.getAuthTag(), data].map((part) => part.toString("base64")).join(".");
}

export function decrypt(payload, key) {
    const [iv, tag, data] = String(payload).split(".").map((part) => Buffer.from(part, "base64"));
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8"));
}

async function readRecord(config, key, redisKey) {
    const stored = await redis(config, ["GET", redisKey]);
    if (!stored) return null;
    try {
        return decrypt(stored, key);
    } catch {
        return null;
    }
}

async function writeRecord(config, key, redisKey, record) {
    await redis(config, ["SET", redisKey, encrypt(record, key)]);
}

/* ---------- EcoleDirecte ---------- */

async function fetchGtk() {
    const response = await fetch(`${ED_ORIGIN}/v3/login.awp?gtk=1&v=${ED_API_VERSION}`, { method: "GET", headers: SPOOFED_HEADERS });
    const cookies = typeof response.headers.getSetCookie === "function"
        ? response.headers.getSetCookie()
        : [response.headers.get("set-cookie")].filter(Boolean);
    const pairs = cookies.map((cookie) => cookie.split(";")[0].trim()).filter(Boolean);
    const gtkPair = pairs.find((pair) => pair.startsWith("GTK="));
    return gtkPair ? { gtk: gtkPair.slice(4), cookieHeader: pairs.join("; ") } : null;
}

/** Connexion complete. Renvoie { token, token2fa, accounts } ou { error }. */
async function login({ username, password, cn, cv }) {
    const gtk = await fetchGtk();
    if (!gtk) return { error: "gtk" };
    const fa = cn && cv ? [{ cn, cv }] : [];
    const payload = {
        identifiant: encodeURIComponent(username),
        motdepasse: encodeURIComponent(password),
        isReLogin: false,
        ...(fa[0] ?? {}),
        fa,
    };
    const response = await fetch(`${ED_ORIGIN}/v3/login.awp?v=${ED_API_VERSION}`, {
        method: "POST",
        headers: { ...SPOOFED_HEADERS, "Cookie": gtk.cookieHeader, "X-GTK": gtk.gtk },
        body: `data=${JSON.stringify(payload)}`,
    });
    const data = await response.json().catch(() => null);
    if (data?.code === 200) {
        return {
            token: data.token || response.headers.get("x-token"),
            token2fa: response.headers.get("2fa-token") || "",
            accounts: data.data?.accounts ?? [],
        };
    }
    // 250 : double authentification demandee ; 505 : identifiants refuses.
    return { error: data?.code === 250 ? "a2f" : data?.code === 505 ? "credentials" : "login" };
}

function studentIdsOf(accounts) {
    const ids = [];
    accounts.forEach((account) => {
        if (account.typeCompte === "E") ids.push(String(account.id));
        (account.profile?.eleves ?? []).forEach((student) => ids.push(String(student.id)));
    });
    return ids;
}

function familyIdFor(accounts, studentId) {
    const family = accounts.find((account) => (account.profile?.eleves ?? []).some((student) => String(student.id) === studentId));
    return family ? String(family.id) : null;
}

function currentSchoolYear(date = new Date()) {
    const year = date.getFullYear();
    return date.getMonth() >= 7 ? [year, year + 1] : [year - 1, year];
}

function isoDate(date) {
    return date.toISOString().slice(0, 10);
}

/** Donnees brutes, meme forme que fetchUpdatesData() dans App.jsx. */
async function fetchRaw(session, record) {
    const post = async (path, body) => {
        const headers = { ...SPOOFED_HEADERS, "X-Token": session.token };
        if (session.token2fa) headers["2FA-Token"] = session.token2fa;
        const response = await fetch(`${ED_ORIGIN}${path}`, { method: "POST", headers, body });
        const data = await response.json().catch(() => null);
        if (data?.token) session.token = data.token;
        if (data?.code === 520 || data?.code === 525) throw new Error("TOKEN_EXPIRED");
        // 210 : vie scolaire vide ("rien a signaler"), pas une erreur.
        if (data?.code === 210) return data.data ?? {};
        return data?.code === 200 ? data.data : undefined;
    };

    const id = record.accountId;
    const today = new Date();
    const weekLater = new Date(today.getTime() + 7 * 86_400_000);
    const messagesPath = record.familyId ? `familles/${record.familyId}` : `eleves/${id}`;

    const grades = await post(`/v3/eleves/${id}/notes.awp?verbe=get&v=${ED_API_VERSION}`, `data=${JSON.stringify({ anneeScolaire: "" })}`);
    const homeworks = await post(`/v3/Eleves/${id}/cahierdetexte.awp?verbe=get&v=${ED_API_VERSION}`, "data={}");
    const messages = await post(
        `/v3/${messagesPath}/messages.awp?force=false&typeRecuperation=received&idClasseur=0&orderBy=date&order=desc&query=&onlyRead=&getAll=1&verbe=get&v=${ED_API_VERSION}`,
        `data=${JSON.stringify({ anneeMessages: currentSchoolYear().join("-") })}`,
    );
    const courses = await post(
        `/v3/E/${id}/emploidutemps.awp?verbe=get&v=${ED_API_VERSION}`,
        `data=${JSON.stringify({ dateDebut: isoDate(today), dateFin: isoDate(weekLater), avecTrous: false })}`,
    );
    const schoolLife = await post(`/v3/eleves/${id}/viescolaire.awp?verbe=get&v=${ED_API_VERSION}`, `data=${JSON.stringify({ anneeScolaire: "" })}`);
    const documents = await post(`/v3/${record.familyId ? "famille" : "eleves"}Documents.awp?archive=&verbe=get&v=${ED_API_VERSION}`, "data={}");

    return {
        grades: grades?.notes,
        homeworks: homeworks && typeof homeworks === "object" ? homeworks : undefined,
        messages: messages?.messages?.received,
        courses: Array.isArray(courses) ? courses : undefined,
        schoolLife: schoolLife && typeof schoolLife === "object" ? schoolLife : undefined,
        documents: documents && typeof documents === "object" ? documents : undefined,
    };
}

/* ---------- Envoi ---------- */

function setupWebPush() {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    if (!publicKey || !privateKey) return false;
    webpush.setVapidDetails("https://www.edpmobile.fr", publicKey, privateKey);
    return true;
}

function summarize(events) {
    const counts = {};
    events.forEach((event) => { counts[event.type] = (counts[event.type] ?? 0) + 1; });
    return [
        counts.grade && `${counts.grade} note${counts.grade > 1 ? "s" : ""}`,
        counts.homework && `${counts.homework} devoir${counts.homework > 1 ? "s" : ""}`,
        counts.message && `${counts.message} message${counts.message > 1 ? "s" : ""}`,
        counts.course && `${counts.course} changement${counts.course > 1 ? "s" : ""} d'emploi du temps`,
        counts.schoollife && `${counts.schoollife} en vie scolaire`,
        counts.document && `${counts.document} document${counts.document > 1 ? "s" : ""}`,
    ].filter(Boolean).join(", ");
}

/* ---------- Appli Android : Firebase Cloud Messaging ---------- */

const FCM_PREFIX = "fcm:";
let fcmAccess = null;

export function isFcmEndpoint(endpoint) {
    return typeof endpoint === "string" && endpoint.startsWith(FCM_PREFIX);
}

/** Fournisseur d'un abonnement, pour les statistiques (aucune donnee personnelle). */
export function providerOf(endpoint) {
    if (isFcmEndpoint(endpoint)) return "android-app";
    try {
        return new URL(endpoint).host;
    } catch {
        return "inconnu";
    }
}

function fcmServiceAccount() {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) return null;
    try {
        const json = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
        const account = JSON.parse(json);
        return account.client_email && account.private_key && account.project_id ? account : null;
    } catch {
        return null;
    }
}

/** Jeton OAuth de Google pour FCM (JWT signe avec la cle du compte de service), garde 1 h. */
async function fcmAccessToken(account) {
    const now = Math.floor(Date.now() / 1000);
    if (fcmAccess && fcmAccess.exp - 60 > now) return fcmAccess.token;
    const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
        iss: account.client_email,
        scope: "https://www.googleapis.com/auth/firebase.messaging",
        aud: "https://oauth2.googleapis.com/token",
        iat: now,
        exp: now + 3600,
    })}`;
    const signature = createSign("RSA-SHA256").update(unsigned).sign(account.private_key).toString("base64url");
    const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
    });
    const data = await response.json().catch(() => null);
    if (!data?.access_token) throw new Error("FCM_AUTH");
    fcmAccess = { token: data.access_token, exp: now + (data.expires_in ?? 3600) };
    return fcmAccess.token;
}

async function sendFcm(token, payload, dataOnly = false) {
    const account = fcmServiceAccount();
    if (!account) return "failed-fcm-config";
    try {
        const access = await fcmAccessToken(account);
        const data = {};
        for (const [name, value] of Object.entries({ url: payload.url, tag: payload.tag, type: payload.type, path: payload.path, title: payload.title, body: payload.body })) {
            if (value !== undefined && value !== null) data[name] = String(value);
        }
        // Appli 1.0.14+ : message "donnees seules", affiche par l'appli elle-meme
        // (elle sait alors lesquelles sont arrivees, pour le rattrapage).
        const message = dataOnly ? {
            token,
            data: { ...data, title: data.title ?? "EDP Mobile", body: data.body ?? "" },
            android: { priority: "HIGH", ttl: "259200s" },
        } : {
            token,
            data,
            notification: { title: payload.title || "EDP Mobile", body: payload.body || "" },
            android: {
                priority: "HIGH",
                ttl: "43200s",
                notification: {
                    channel_id: "edp-nouveautes",
                    icon: "ic_stat_edp",
                    color: "#5B42F1",
                    tag: payload.tag || undefined,
                },
            },
        };
        const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
            method: "POST",
            headers: { "Authorization": `Bearer ${access}`, "Content-Type": "application/json" },
            body: JSON.stringify({ message }),
        });
        if (response.ok) return "sent";
        const error = await response.json().catch(() => null);
        const code = error?.error?.details?.find((detail) => detail.errorCode)?.errorCode ?? error?.error?.status ?? "";
        // Appli desinstallee ou jeton remplace : abonnement a supprimer.
        if (response.status === 404 || code === "UNREGISTERED") return "gone";
        if (code === "INVALID_ARGUMENT" && /registration token/i.test(error?.error?.message ?? "")) return "gone";
        return `failed-fcm-${response.status}`;
    } catch {
        return "failed-fcm-network";
    }
}

/** "sent", "gone" (abonnement expire, a supprimer) ou "failed-<code>". */
async function sendPush(subscription, payload, { dataOnly = false } = {}) {
    if (isFcmEndpoint(subscription?.endpoint)) {
        return sendFcm(subscription.endpoint.slice(FCM_PREFIX.length), payload, dataOnly);
    }
    try {
        await webpush.sendNotification(subscription, JSON.stringify(payload), { TTL: 12 * 3600, urgency: "high" });
        return "sent";
    } catch (error) {
        if (error?.statusCode === 404 || error?.statusCode === 410) return "gone";
        return `failed-${error?.statusCode ?? "network"}`;
    }
}

/* ---------- Boite de rattrapage ---------- */

const inboxKey = (redisKey) => `${redisKey}:inbox`;
const dataOnlyKey = (redisKey) => `${redisKey}:dataonly`;

/** Garde la notification (chiffree) pour que l'appli puisse la rattraper. */
async function rememberPush(config, key, redisKey, payload) {
    if (!redisKey) return;
    try {
        const entry = encrypt({
            id: String(payload.tag || `edp-${Date.now()}`),
            title: payload.title ?? "",
            body: payload.body ?? "",
            url: payload.url ?? "/",
            type: payload.type ?? "",
            at: Date.now(),
        }, key);
        await redis(config, ["LPUSH", inboxKey(redisKey), entry]);
        await redis(config, ["LTRIM", inboxKey(redisKey), "0", String(INBOX_MAX - 1)]);
        await redis(config, ["EXPIRE", inboxKey(redisKey), String(INBOX_TTL_S)]);
    } catch {
        // la boite est un secours : jamais bloquante
    }
}

async function wantsDataOnly(config, redisKey) {
    if (!redisKey) return false;
    try {
        return (await redis(config, ["GET", dataOnlyKey(redisKey)])) === "1";
    } catch {
        return false;
    }
}

/** Renvoie false si l'abonnement n'existe plus (a supprimer). */
async function push(subscription, payload) {
    return (await sendPush(subscription, payload)) !== "gone";
}

/**
 * Avant : un envoi refuse (autre que "abonnement expire") etait compte comme
 * fait, et la nouveaute etait perdue. Maintenant les refus sont renvoyes
 * pour etre retentes a la verification suivante.
 * @returns { gone, failed: evenements non envoyes, error }
 */
async function pushEvents(record, events, store = null) {
    const urlFor = (path) => `/app/${record.accountIndex ?? 0}/${path}`;
    const dataOnly = store ? await wantsDataOnly(store.config, store.redisKey) : false;
    if (store) {
        for (const event of events) {
            await rememberPush(store.config, store.key, store.redisKey, { title: event.title, body: event.body, tag: event.id, url: urlFor(event.path), type: event.type });
        }
    }
    if (events.length <= MAX_SEPARATE_PUSHES) {
        const failed = [];
        let error = null;
        for (const event of events) {
            const result = await sendPush(record.subscription, { title: event.title, body: event.body, tag: event.id, url: urlFor(event.path), type: event.type, path: event.path }, { dataOnly });
            if (result === "gone") return { gone: true, failed: [], error: null };
            if (result !== "sent") {
                failed.push(event);
                error = result;
            }
        }
        return { gone: false, failed, error };
    }
    const result = await sendPush(record.subscription, {
        title: `${events.length} nouveautés sur EDP`,
        body: summarize(events),
        tag: "edp-updates-summary",
        url: urlFor("dashboard"),
        type: "summary",
        path: "dashboard",
    }, { dataOnly });
    if (result === "gone") return { gone: true, failed: [], error: null };
    return result === "sent" ? { gone: false, failed: [], error: null } : { gone: false, failed: events, error: result };
}

/* ---------- Verification d'un abonne ---------- */

/** Ne garde que de quoi prevenir l'appareil : aucun identifiant, jeton ni instantane. */
export function pausedRecord(record) {
    return {
        subscription: record.subscription,
        accountIndex: record.accountIndex ?? 0,
        types: record.types,
        knownTypes: record.knownTypes,
        status: "needs-login",
        createdAt: record.createdAt,
        lastCheck: record.lastCheck,
        pausedAt: Date.now(),
    };
}

/**
 * Donnees EcoleDirecte d'un compte, une seule fois par verification meme si
 * plusieurs appareils suivent ce compte (telephone + ordinateur, APK +
 * navigateur) : moitie moins de requetes et de jetons renouveles.
 */
function rawFor(run, record, session) {
    if (!run) return fetchRaw(session, record);
    const accountKey = `${record.accountId}|${String(record.username ?? "").toLowerCase()}`;
    if (run.raw.has(accountKey)) return run.raw.get(accountKey);
    const promise = fetchRaw(session, record);
    run.raw.set(accountKey, promise);
    promise.catch(() => run.raw.delete(accountKey));
    return promise;
}

async function checkSubscriber(config, key, redisKey, run = null) {
    const record = await readRecord(config, key, redisKey);
    if (!record) {
        await redis(config, ["SREM", SUBSCRIBERS_SET, redisKey]);
        return "removed";
    }
    if (record.status === "needs-login") {
        // Rien a verifier sans identifiants ; au bout de 30 j, on oublie l'appareil.
        if (Date.now() - (record.pausedAt ?? 0) > PAUSED_RETENTION_MS) {
            await redis(config, ["DEL", redisKey]);
            await redis(config, ["SREM", SUBSCRIBERS_SET, redisKey]);
            return "expired";
        }
        return "skipped";
    }

    const session = { token: record.token, token2fa: record.token2fa };
    let raw;
    try {
        if (!session.token) throw new Error("TOKEN_EXPIRED");
        raw = await rawFor(run, record, session);
    } catch (error) {
        if (error?.message !== "TOKEN_EXPIRED") throw error;
        const result = await login(record);
        if (result.error) {
            if (result.error === "a2f" || result.error === "credentials") {
                // Une seule notification, puis plus rien jusqu'a la reactivation.
                // Identifiants devenus inutilisables : on les efface du serveur
                // (la reactivation en renvoie de nouveaux).
                await writeRecord(config, key, redisKey, pausedRecord(record));
                await push(record.subscription, {
                    title: "Notifications EDP en pause",
                    body: "Reconnecte-toi à EDP puis réactive les notifications dans les paramètres.",
                    tag: "edp-push-paused",
                    url: "/login",
                });
            }
            return `login-${result.error}`;
        }
        session.token = result.token;
        session.token2fa = result.token2fa;
        raw = await fetchRaw(session, record);
    }

    // Amis : controles a venir et notes de duel, sans que l'eleve ouvre l'appli.
    try {
        await syncFriendFromRaw(record.accountId, raw);
    } catch {
        // jamais bloquant pour les notifications
    }

    upgradeTypes(record);
    const next = buildSnapshot(raw, record.snapshot ?? null);
    const fresh = diffSnapshots(record.snapshot ?? null, next, raw)
        .filter((event) => (record.types ?? VALID_TYPES).includes(event.type));
    // Nouveautes dont l'envoi a echoue aux verifications precedentes.
    const pending = (Array.isArray(record.pending) ? record.pending : [])
        .filter((event) => Date.now() - (event.at ?? 0) < PENDING_MAX_AGE_MS)
        .filter((event) => !fresh.some((other) => other.id === event.id));
    const events = [...pending, ...fresh];

    record.snapshot = next;
    record.token = session.token;
    record.token2fa = session.token2fa;
    record.lastCheck = Date.now();

    let outcome = `ok-${events.length}`;
    if (events.length > 0) {
        const sent = await pushEvents(record, events, { config, key, redisKey });
        if (sent.gone) {
            await redis(config, ["DEL", redisKey]);
            await redis(config, ["SREM", SUBSCRIBERS_SET, redisKey]);
            return "gone";
        }
        record.pending = sent.failed.slice(-PENDING_MAX);
        record.lastPush = { at: Date.now(), sent: events.length - sent.failed.length, failed: sent.failed.length, error: sent.error };
        if (sent.error) outcome = `push-${sent.error}`;
    } else {
        record.pending = [];
    }
    await writeRecord(config, key, redisKey, record);
    return outcome;
}

/* ---------- Journal des verifications ---------- */

/** Qui a lance la verification (pour voir si le cron passe vraiment). */
function checkSource(req) {
    const declared = String(req.headers["x-edp-source"] ?? "").toLowerCase();
    if (/^[a-z0-9.-]{1,32}$/.test(declared)) return declared;
    const agent = String(req.headers["user-agent"] ?? "").toLowerCase();
    if (agent.includes("cron-job.org")) return "cron-job.org";
    if (agent.startsWith("curl")) return "curl";
    return "autre";
}

async function logCheck(config, entry) {
    try {
        await redis(config, ["LPUSH", CHECK_LOG_KEY, JSON.stringify(entry)]);
        await redis(config, ["LTRIM", CHECK_LOG_KEY, "0", String(CHECK_LOG_LENGTH - 1)]);
    } catch {
        // Le journal ne doit jamais empecher la verification.
    }
}

/* ---------- Handler ---------- */

async function readBody(req) {
    if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
    if (typeof req.body === "string") return JSON.parse(req.body || "{}");
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

/**
 * Administrateur : secret dedie PUSH_ADMIN_KEY, jamais la cle de chiffrement
 * (la faire circuler dans des en-tetes l'exposerait a l'historique du
 * terminal, aux outils de test, etc.).
 */
function isAdmin(req) {
    return secretMatches(req.headers["x-edp-admin"], process.env.PUSH_ADMIN_KEY);
}

function validCredential(value) {
    return typeof value === "string" && value.length > 0 && value.length <= MAX_CREDENTIAL_LENGTH;
}

function optionalCredential(value) {
    return value === undefined || value === null || value === "" || validCredential(value);
}

export function validEndpoint(endpoint) {
    if (isFcmEndpoint(endpoint)) {
        // Jeton Firebase de l'appli Android.
        return /^fcm:[A-Za-z0-9_:\-.]{20,4000}$/.test(endpoint);
    }
    return typeof endpoint === "string" && /^https:\/\//.test(endpoint) && endpoint.length < 1000;
}

function sanitizeTypes(types) {
    return Array.isArray(types) ? VALID_TYPES.filter((type) => types.includes(type)) : VALID_TYPES;
}

function validSubscription(subscription) {
    if (subscription && isFcmEndpoint(subscription.endpoint)) {
        return validEndpoint(subscription.endpoint);
    }
    return subscription
        && validEndpoint(subscription.endpoint)
        && typeof subscription.keys?.p256dh === "string"
        && subscription.keys.p256dh.length < 200
        && typeof subscription.keys?.auth === "string"
        && subscription.keys.auth.length < 100;
}

/* ---------- Pour les autres fonctions (Amis) ---------- */

export function pushSubscriberKey(endpoint) {
    return subscriberKey(endpoint);
}

/** Compte suivi par un abonnement : { accountId, accountIndex } ou null. */
export async function readSubscriberAccount(redisKey) {
    const config = redisConfig();
    const key = encryptionKey();
    if (!config || !key || !/^edp:push:sub:[0-9a-f]{64}$/.test(String(redisKey))) return null;
    const record = await readRecord(config, key, redisKey);
    return record?.subscription ? { accountId: String(record.accountId ?? ""), accountIndex: record.accountIndex ?? 0 } : null;
}

/**
 * Envoie une notification a un abonne. payloadFor(record) construit le
 * contenu. "sent", "missing" (plus abonne), "gone" ou "failed-<code>".
 */
export async function notifySubscriber(redisKey, payloadFor) {
    const config = redisConfig();
    const key = encryptionKey();
    if (!config || !key) return "failed-config";
    if (!/^edp:push:sub:[0-9a-f]{64}$/.test(String(redisKey))) return "missing";
    const record = await readRecord(config, key, redisKey);
    if (!record?.subscription) return "missing";
    if (!isFcmEndpoint(record.subscription.endpoint) && !setupWebPush()) return "failed-config";
    const payload = payloadFor(record);
    await rememberPush(config, key, redisKey, payload);
    return sendPush(record.subscription, payload, { dataOnly: await wantsDataOnly(config, redisKey) });
}

export default async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");
    const action = String(req.query?.action ?? "");

    if (action === "key") {
        const publicKey = process.env.VAPID_PUBLIC_KEY;
        return publicKey
            ? res.status(200).json({ code: 200, publicKey })
            : res.status(503).json({ code: 503, message: "Notifications push non configurées sur ce serveur." });
    }

    const config = redisConfig();
    const key = encryptionKey();
    if (!config || !key || !setupWebPush()) {
        return res.status(503).json({ code: 503, message: "Notifications push non configurées sur ce serveur." });
    }

    try {
        if (action === "check") {
            const checkSecret = process.env.PUSH_CHECK_SECRET;
            if (checkSecret && !secretMatches(req.headers["x-edp-cron"], checkSecret)) {
                return res.status(403).json({ code: 403, message: "Accès refusé." });
            }
            const source = checkSource(req);
            // Verrou : une verification a la fois, et pas plus d'une toutes les 4 min.
            const locked = await redis(config, ["SET", CHECK_LOCK_KEY, String(Date.now()), "NX", "EX", String(CHECK_MIN_INTERVAL_S)]);
            if (locked !== "OK") {
                await logCheck(config, { at: Date.now(), source, locked: true });
                return res.status(200).json({ code: 200, message: "Vérification déjà faite récemment." });
            }
            const startedAt = Date.now();
            const keys = (await redis(config, ["SMEMBERS", SUBSCRIBERS_SET])) ?? [];
            // Ordre : ceux qui n'ont pas ete traites la derniere fois d'abord,
            // puis au hasard (personne n'est toujours en dernier).
            const leftovers = new Set((await redis(config, ["SMEMBERS", CHECK_LEFTOVER_SET])) ?? []);
            const queue = [...keys].sort(() => Math.random() - 0.5).sort((a, b) => Number(leftovers.has(b)) - Number(leftovers.has(a)));
            const results = {};
            const notDone = [];
            const run = { raw: new Map() };
            const worker = async () => {
                while (queue.length > 0) {
                    const redisKey = queue.shift();
                    if (Date.now() - startedAt > CHECK_BUDGET_MS) {
                        notDone.push(redisKey);
                        results["later"] = (results["later"] ?? 0) + 1;
                        continue;
                    }
                    let outcome;
                    try {
                        outcome = await checkSubscriber(config, key, redisKey, run);
                    } catch (error) {
                        outcome = `error-${safeErrorCode(error)}`;
                    }
                    results[outcome] = (results[outcome] ?? 0) + 1;
                }
            };
            await Promise.all(Array.from({ length: Math.min(CHECK_CONCURRENCY, keys.length) }, worker));
            await redis(config, ["DEL", CHECK_LEFTOVER_SET]);
            if (notDone.length > 0) await redis(config, ["SADD", CHECK_LEFTOVER_SET, ...notDone]);
            await logCheck(config, { at: startedAt, ms: Date.now() - startedAt, source, subscribers: keys.length, results });
            // Uniquement des compteurs : aucune donnee d'eleve dans la reponse.
            return res.status(200).json({ code: 200, subscribers: keys.length, results });
        }

        // Dernieres verifications (public : heures, durees, sources, compteurs).
        // ?limit=N pour seulement les N dernieres (secours declenche par l'appli).
        if (action === "history") {
            const limit = Math.min(CHECK_LOG_LENGTH, Math.max(1, parseInt(String(req.query?.limit ?? CHECK_LOG_LENGTH), 10) || CHECK_LOG_LENGTH));
            const entries = ((await redis(config, ["LRANGE", CHECK_LOG_KEY, "0", String(limit - 1)])) ?? [])
                .map((entry) => { try { return JSON.parse(entry); } catch { return null; } })
                .filter(Boolean)
                .map((entry) => ({ ...entry, at: new Date(entry.at).toISOString() }));
            return res.status(200).json({ code: 200, now: new Date().toISOString(), checks: entries });
        }

        // Etat des abonnements (administrateur, lecture seule, rien n'est envoye).
        if (action === "status") {
            if (!isAdmin(req)) {
                return res.status(403).json({ code: 403, message: "Accès refusé." });
            }
            const keys = (await redis(config, ["SMEMBERS", SUBSCRIBERS_SET])) ?? [];
            const devices = [];
            for (const redisKey of keys) {
                try {
                    const record = await readRecord(config, key, redisKey);
                    devices.push(record ? {
                        provider: providerOf(record.subscription.endpoint),
                        createdAt: record.createdAt ? new Date(record.createdAt).toISOString() : null,
                        lastCheck: record.lastCheck ? new Date(record.lastCheck).toISOString() : null,
                        status: record.status ?? null,
                        hasSnapshot: !!record.snapshot,
                        pending: Array.isArray(record.pending) ? record.pending.length : 0,
                        lastPush: record.lastPush ? { ...record.lastPush, at: new Date(record.lastPush.at).toISOString() } : null,
                    } : { missing: true });
                } catch (error) {
                    devices.push({ error: safeErrorCode(error) });
                }
            }
            const lockTtl = await redis(config, ["TTL", CHECK_LOCK_KEY]);
            return res.status(200).json({ code: 200, now: new Date().toISOString(), lockTtl, subscribers: keys.length, devices });
        }

        if (req.method !== "POST") {
            res.setHeader("Allow", "POST");
            return res.status(405).json({ code: 405, message: "Méthode non autorisée." });
        }
        if (action === "broadcast-test") {
            if (!isAdmin(req)) {
                return res.status(403).json({ code: 403, message: "Accès refusé." });
            }
            // ?provider=fcm.googleapis.com : n'envoyer qu'aux abonnements de ce service.
            const onlyProvider = String(req.query?.provider ?? "");
            const keys = (await redis(config, ["SMEMBERS", SUBSCRIBERS_SET])) ?? [];
            const results = {};
            // Aucune donnee personnelle : fournisseur du push et dates seulement.
            const devices = [];
            for (const redisKey of keys) {
                let outcome;
                try {
                    const record = await readRecord(config, key, redisKey);
                    if (!record) {
                        outcome = "missing";
                    } else if (onlyProvider && providerOf(record.subscription.endpoint) !== onlyProvider) {
                        outcome = "skipped";
                    } else {
                        devices.push({
                            provider: providerOf(record.subscription.endpoint),
                            createdAt: record.createdAt ? new Date(record.createdAt).toISOString() : null,
                            lastCheck: record.lastCheck ? new Date(record.lastCheck).toISOString() : null,
                            status: record.status ?? null,
                        });
                        // Comme une vraie notification : gardee pour le rattrapage,
                        // id unique (l'appli ne montre jamais deux fois le meme).
                        const payload = {
                            title: "Notification de test",
                            body: "Les notifications EDP marchent, même appli fermée.",
                            tag: `edp-broadcast-test-${Date.now()}`,
                            type: "test",
                            url: `/app/${record.accountIndex ?? 0}/dashboard`,
                        };
                        await rememberPush(config, key, redisKey, payload);
                        const result = await sendPush(record.subscription, payload, { dataOnly: await wantsDataOnly(config, redisKey) });
                        outcome = result === "gone" ? "gone" : result;
                    }
                } catch (error) {
                    outcome = `error-${safeErrorCode(error)}`;
                }
                results[outcome] = (results[outcome] ?? 0) + 1;
            }
            return res.status(200).json({ code: 200, subscribers: keys.length, results, devices });
        }

        // Actions de l'appli : uniquement depuis l'appli elle-meme.
        if (isForeignOrigin(req)) {
            return res.status(403).json({ code: 403, message: "Origine non autorisée." });
        }

        const body = await readBody(req);

        if (action === "subscribe") {
            const { subscription, username, password, cn, cv } = body ?? {};
            const accountId = String(body?.accountId ?? "");
            if (!validSubscription(subscription) || !validCredential(username) || !validCredential(password)
                || !optionalCredential(cn) || !optionalCredential(cv) || !/^\d{1,12}$/.test(accountId)) {
                return res.status(400).json({ code: 400, message: "Demande incomplète." });
            }
            // L'abonnement teste un mot de passe aupres d'EcoleDirecte : on
            // empeche de s'en servir pour essayer des mots de passe en serie.
            const tooMany = await isRateLimited(redis, config, "push-sub-ip", clientIp(req), SUBSCRIBE_LIMIT_PER_IP.limit, SUBSCRIBE_LIMIT_PER_IP.windowS)
                || await isRateLimited(redis, config, "push-sub-id", username.trim().toLowerCase(), SUBSCRIBE_LIMIT_PER_ACCOUNT.limit, SUBSCRIBE_LIMIT_PER_ACCOUNT.windowS);
            if (tooMany) {
                return res.status(429).json({ code: 429, message: "Trop de tentatives. Réessaie dans quelques minutes." });
            }
            // Verifie les identifiants et que le compte demande leur appartient.
            const result = await login({ username, password, cn, cv });
            if (result.error) {
                const message = result.error === "a2f"
                    ? "EcoleDirecte demande une double authentification : reconnecte-toi à EDP puis réessaie."
                    : "EcoleDirecte a refusé la connexion depuis le serveur.";
                return res.status(403).json({ code: 403, message });
            }
            if (!studentIdsOf(result.accounts).includes(accountId)) {
                return res.status(403).json({ code: 403, message: "Ce compte n'appartient pas à ces identifiants." });
            }

            const record = {
                // Appli Android : seulement l'adresse "fcm:<jeton>" (pas de cles web push).
                subscription: isFcmEndpoint(subscription.endpoint) ? { endpoint: subscription.endpoint } : subscription,
                username,
                password,
                cn: cn ?? "",
                cv: cv ?? "",
                accountId,
                familyId: familyIdFor(result.accounts, accountId),
                accountIndex: Number.isInteger(body.accountIndex) && body.accountIndex >= 0 && body.accountIndex <= MAX_ACCOUNT_INDEX ? body.accountIndex : 0,
                types: sanitizeTypes(body.types),
                knownTypes: [...VALID_TYPES],
                token: result.token,
                token2fa: result.token2fa,
                status: "active",
                createdAt: Date.now(),
            };
            // Premier instantane tout de suite : la prochaine verification ne
            // signalera que ce qui arrive apres l'activation.
            const session = { token: record.token, token2fa: record.token2fa };
            try {
                record.snapshot = buildSnapshot(await fetchRaw(session, record));
                record.token = session.token;
            } catch {
                record.snapshot = null;
            }

            const redisKey = subscriberKey(subscription.endpoint);
            await writeRecord(config, key, redisKey, record);
            await redis(config, ["SADD", SUBSCRIBERS_SET, redisKey]);
            return res.status(200).json({ code: 200 });
        }

        if (action === "test-self") {
            // L'adresse d'abonnement est secrete : la connaitre suffit a
            // prouver qu'on est l'appareil abonne. Une demande / 20 s.
            const endpoint = String(body?.endpoint ?? "");
            if (!validEndpoint(endpoint)) {
                return res.status(400).json({ code: 400, message: "Demande incomplète." });
            }
            const redisKey = subscriberKey(endpoint);
            const record = await readRecord(config, key, redisKey);
            if (!record) {
                return res.status(404).json({ code: 404, message: "Cet appareil n'est pas abonné : active « Même quand l'appli est fermée »." });
            }
            const allowed = await redis(config, ["SET", `${redisKey}:test`, "1", "NX", "EX", "20"]);
            if (allowed !== "OK") {
                return res.status(429).json({ code: 429, message: "Attends quelques secondes avant de réessayer." });
            }
            const payload = {
                title: "Notification de test",
                body: "Ça marche : tu recevras les nouveautés même appli fermée.",
                tag: `edp-self-test-${Date.now()}`,
                type: "test",
                url: `/app/${record.accountIndex ?? 0}/dashboard`,
            };
            await rememberPush(config, key, redisKey, payload);
            const alive = (await sendPush(record.subscription, payload, { dataOnly: await wantsDataOnly(config, redisKey) })) !== "gone";
            if (!alive) {
                await redis(config, ["DEL", redisKey]);
                await redis(config, ["SREM", SUBSCRIBERS_SET, redisKey]);
                return res.status(410).json({ code: 410, message: "L'abonnement de cet appareil a expiré : réactive « Même quand l'appli est fermée »." });
            }
            return res.status(200).json({ code: 200 });
        }

        if (action === "inbox") {
            // Rattrapage (appli Android) : l'adresse d'abonnement est secrete,
            // la connaitre prouve qu'on est l'appareil abonne.
            const endpoint = String(body?.endpoint ?? "");
            if (!validEndpoint(endpoint)) {
                return res.status(400).json({ code: 400, message: "Demande incomplète." });
            }
            const redisKey = subscriberKey(endpoint);
            if (await isRateLimited(redis, config, "push-inbox", redisKey, INBOX_LIMIT.limit, INBOX_LIMIT.windowS)) {
                return res.status(429).json({ code: 429, message: "Trop de demandes." });
            }
            if (!(await redis(config, ["GET", redisKey]))) {
                return res.status(404).json({ code: 404, message: "Cet appareil n'est pas abonné." });
            }
            // Cette appli affiche elle-meme les notifications (messages "donnees seules").
            if (body?.dataOnly === true && isFcmEndpoint(endpoint)) {
                await redis(config, ["SET", dataOnlyKey(redisKey), "1", "EX", String(30 * 86_400)]);
            }
            const since = Number.isFinite(body?.since) ? body.since : 0;
            const stored = (await redis(config, ["LRANGE", inboxKey(redisKey), "0", String(INBOX_MAX - 1)])) ?? [];
            const events = stored.flatMap((entry) => {
                try {
                    const event = decrypt(entry, key);
                    return event.at > since && Date.now() - event.at < INBOX_TTL_S * 1000 ? [event] : [];
                } catch {
                    return [];
                }
            }).sort((a, b) => a.at - b.at);
            return res.status(200).json({ code: 200, events, now: Date.now() });
        }

        if (action === "update" || action === "unsubscribe") {
            const endpoint = body?.endpoint;
            if (!validEndpoint(endpoint)) {
                return res.status(400).json({ code: 400, message: "Abonnement manquant." });
            }
            const redisKey = subscriberKey(endpoint);
            if (action === "unsubscribe") {
                await redis(config, ["DEL", redisKey]);
                await redis(config, ["DEL", inboxKey(redisKey)]);
                await redis(config, ["DEL", dataOnlyKey(redisKey)]);
                await redis(config, ["SREM", SUBSCRIBERS_SET, redisKey]);
                return res.status(200).json({ code: 200 });
            }
            const record = await readRecord(config, key, redisKey);
            if (!record) return res.status(404).json({ code: 404, message: "Abonnement introuvable." });
            record.types = sanitizeTypes(body.types);
            record.knownTypes = [...VALID_TYPES];
            await writeRecord(config, key, redisKey, record);
            return res.status(200).json({ code: 200 });
        }

        return res.status(400).json({ code: 400, message: "Action inconnue." });
    } catch (error) {
        // Seul le type d'erreur est journalise, jamais la requete.
        console.error("Erreur push:", safeErrorCode(error));
        return res.status(502).json({ code: 502, message: "Erreur du serveur de notifications." });
    }
}
