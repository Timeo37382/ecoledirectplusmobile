/**
 * Preferences synchronisees entre appareils — Vercel Function (Node.js).
 *
 * Stocke les couleurs personnalisees des matieres de l'emploi du temps et les
 * reglages de l'appli (theme, theme saisonnier...). Base : Upstash Redis (API REST), creee depuis l'onglet Storage de
 * Vercel. Variables d'environnement acceptees (injectees par Vercel) :
 *   UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN
 *   ou KV_REST_API_URL / KV_REST_API_TOKEN
 *
 * Routage : vercel.json reecrit /edp-prefs vers /api/prefs.
 *
 *   GET  /edp-prefs?account=<id>               -> { code: 200, data: { colors, updatedAt } }
 *   POST /edp-prefs?account=<id>  (X-Token)    corps JSON { colors: { "MATHS": "#4f7cff", ... } }
 *
 *   POST /edp-prefs?action=settings&account=<id>   corps JSON { changes, seed }
 *        -> { code: 200, settings, key?, token? }
 *        Envoie les reglages changes et renvoie ceux du compte. `seed` :
 *        valeurs personnalisees de l'appareil, gardees seulement si le compte
 *        n'a pas encore ce reglage. Premiere fois : X-Token (verifie aupres
 *        d'EcoleDirecte), l'appareil recoit une cle ; ensuite : x-edp-prefs.
 *        Contrairement aux couleurs, la lecture demande aussi cette preuve, et
 *        les reglages sont chiffres (PUSH_ENCRYPTION_KEY).
 *
 * Confidentialite :
 * - la cle Redis est un hachage de l'identifiant du compte : la base ne
 *   contient ni nom, ni identifiant EcoleDirecte en clair, seulement des
 *   couleurs ;
 * - une ecriture n'est acceptee qu'apres verification aupres d'EcoleDirecte
 *   que le jeton de session fourni donne bien acces a ce compte. Le nouveau
 *   jeton renvoye par EcoleDirecte est retransmis au client (en-tete
 *   X-Token) pour que sa session continue de fonctionner ;
 * - rien n'est journalise (ni jeton, ni identifiant).
 */

import { createHash, randomBytes } from "node:crypto";

import { clientIp, isForeignOrigin, isRateLimited, safeErrorCode } from "./_lib/security.js";
import { decrypt, encrypt, encryptionKey } from "./push.js";

// Lecture sans session : on freine le balayage des numeros de compte.
const READ_LIMIT_PER_IP = { limit: 120, windowS: 10 * 60 };
const WRITE_LIMIT_PER_IP = { limit: 60, windowS: 10 * 60 };

// Par adresse : large (tout un lycee peut partager la meme) ; la verification
// aupres d'EcoleDirecte est limitee par compte.
const SETTINGS_LIMIT_PER_IP = { limit: 1500, windowS: 10 * 60 };
const VERIFY_LIMIT_PER_ACCOUNT = { limit: 20, windowS: 10 * 60 };
const SETTINGS_TTL_S = 400 * 86_400; // renouvelee a chaque utilisation
const DEVICE_KEY_TTL_S = 180 * 86_400;

const isBoolean = (value) => typeof value === "boolean";
/** Reglages acceptes (memes noms que src/utils/settingsSync.js). */
const SETTINGS = {
    displayTheme: (value) => ["light", "auto", "dark"].includes(value),
    isSepiaEnabled: isBoolean,
    isHighContrastEnabled: isBoolean,
    isGrayscaleEnabled: isBoolean,
    isPhotoBlurEnabled: isBoolean,
    isPartyModeEnabled: isBoolean,
    isPeriodEventEnabled: isBoolean,
    isStreamerModeEnabled: isBoolean,
    gradeScale: (value) => Number.isInteger(value) && value >= 1 && value <= 100,
    isGradeScaleEnabled: isBoolean,
    lucioleFont: isBoolean,
    negativeBadges: isBoolean,
};

const ED_ORIGIN = "https://api.ecoledirecte.com";
const ED_API_VERSION = "4.69.1";
const MOBILE_USER_AGENT = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 EDMOBILE v8.0.0";
const SPOOFED_HEADERS = {
    "Origin": "https://www.ecoledirecte.com",
    "Referer": "https://www.ecoledirecte.com/",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36",
    "Content-Type": "application/x-www-form-urlencoded",
};

const MAX_SUBJECTS = 80;
const MAX_KEY_LENGTH = 60;
const COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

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
    if (!response.ok) {
        throw new Error("REDIS_ERROR");
    }
    return (await response.json()).result;
}

function storageKey(config, accountId) {
    // Sel : variable dediee si presente, sinon le jeton Redis (secret serveur).
    const salt = process.env.PREFS_SALT || config.token;
    const digest = createHash("sha256").update(`${salt}:${accountId}`).digest("hex");
    return `edp:prefs:${digest}`;
}

function sanitizeColors(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
        return null;
    }
    const entries = Object.entries(input);
    if (entries.length > MAX_SUBJECTS) {
        return null;
    }
    const colors = {};
    for (const [key, value] of entries) {
        if (typeof key !== "string" || !key.trim() || key.length > MAX_KEY_LENGTH) return null;
        if (typeof value !== "string" || !COLOR_PATTERN.test(value)) return null;
        colors[key.trim()] = value.toLowerCase();
    }
    // Regle produit : deux matieres ne partagent jamais la meme couleur.
    const used = Object.values(colors);
    if (new Set(used).size !== used.length) {
        return null;
    }
    return colors;
}

async function readBody(req) {
    if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
        return req.body;
    }
    if (typeof req.body === "string") {
        return JSON.parse(req.body);
    }
    const chunks = [];
    for await (const chunk of req) {
        chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

/**
 * Verifie aupres d'EcoleDirecte que le jeton donne acces a l'eleve demande, via
 * un appel en lecture tres leger (timeline). Renvoie le nouveau jeton ou null.
 */
async function verifyOwnership(accountId, token, token2fa, mobile = false) {
    const headers = mobile
        ? { "User-Agent": MOBILE_USER_AGENT, "Content-Type": "application/x-www-form-urlencoded", "X-Token": token }
        : { ...SPOOFED_HEADERS, "X-Token": token };
    if (token2fa) {
        headers["2FA-Token"] = token2fa;
    }
    const response = await fetch(
        `${ED_ORIGIN}/v3/eleves/${encodeURIComponent(accountId)}/timeline.awp?verbe=get&v=${mobile ? "8.0.0" : ED_API_VERSION}`,
        { method: "POST", headers, body: "data={}" },
    );
    const payload = await response.json().catch(() => null);
    if (!payload || payload.code !== 200) {
        return null;
    }
    return payload.token || response.headers.get("x-token") || token;
}

/** Ne garde que les reglages connus, avec une valeur valide. */
export function sanitizeSettings(input) {
    const settings = {};
    if (!input || typeof input !== "object" || Array.isArray(input)) return settings;
    for (const [name, isValid] of Object.entries(SETTINGS)) {
        if (Object.hasOwn(input, name) && isValid(input[name])) settings[name] = input[name];
    }
    return settings;
}

async function handleSettings(req, res, config, accountId) {
    if (req.method !== "POST") {
        res.setHeader("Allow", "POST");
        return res.status(405).json({ code: 405, message: "Méthode non autorisée." });
    }
    const secret = encryptionKey();
    if (!secret) {
        return res.status(503).json({ code: 503, message: "Synchronisation non configurée sur ce serveur." });
    }
    if (await isRateLimited(redis, config, "prefs-settings", clientIp(req), SETTINGS_LIMIT_PER_IP.limit, SETTINGS_LIMIT_PER_IP.windowS)) {
        return res.status(429).json({ code: 429, message: "Trop de requêtes. Réessaie plus tard." });
    }

    const account = storageKey(config, accountId);
    const deviceKey = (key) => `edp:prefs-key:${createHash("sha256").update(key).digest("hex")}`;
    const given = req.headers["x-edp-prefs"];
    const answer = {};
    if (given) {
        const owner = await redis(config, ["GET", deviceKey(String(given))]);
        if (owner !== account) {
            return res.status(401).json({ code: 401, message: "Clé de l'appareil expirée." });
        }
        await redis(config, ["EXPIRE", deviceKey(String(given)), String(DEVICE_KEY_TTL_S)]);
    } else {
        const token = req.headers["x-token"];
        if (!token) {
            return res.status(401).json({ code: 401, message: "Session manquante." });
        }
        if (await isRateLimited(redis, config, "prefs-verify", accountId, VERIFY_LIMIT_PER_ACCOUNT.limit, VERIFY_LIMIT_PER_ACCOUNT.windowS)) {
            return res.status(429).json({ code: 429, message: "Trop de requêtes. Réessaie plus tard." });
        }
        const newToken = await verifyOwnership(accountId, token, req.headers["2fa-token"], req.headers["x-edp-identity"] === "mobile");
        if (!newToken) {
            return res.status(403).json({ code: 403, message: "Session EcoleDirecte expirée ou compte non autorisé." });
        }
        res.setHeader("X-Token", newToken);
        answer.token = newToken;
        answer.key = randomBytes(32).toString("base64url");
        await redis(config, ["SET", deviceKey(answer.key), account, "EX", String(DEVICE_KEY_TTL_S)]);
    }

    const body = await readBody(req);
    const settingsKey = account.replace("edp:prefs:", "edp:prefs-settings:");
    const stored = await redis(config, ["GET", settingsKey]);
    let current = {};
    if (stored) {
        try {
            current = sanitizeSettings(decrypt(stored, secret));
        } catch {
            current = {}; // cle de chiffrement changee : on repart de zero
        }
    }
    const settings = { ...sanitizeSettings(body?.seed), ...current, ...sanitizeSettings(body?.changes) };
    if (JSON.stringify(settings) !== JSON.stringify(current)) {
        await redis(config, ["SET", settingsKey, encrypt(settings, secret), "EX", String(SETTINGS_TTL_S)]);
    } else if (stored) {
        await redis(config, ["EXPIRE", settingsKey, String(SETTINGS_TTL_S)]);
    }
    return res.status(200).json({ code: 200, settings, ...answer });
}

export default async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");

    if (isForeignOrigin(req)) {
        return res.status(403).json({ code: 403, message: "Origine non autorisée." });
    }

    const config = redisConfig();
    if (!config) {
        return res.status(503).json({ code: 503, message: "Synchronisation non configurée sur ce serveur." });
    }

    const accountId = String(req.query?.account ?? "");
    if (!/^\d{1,12}$/.test(accountId)) {
        return res.status(400).json({ code: 400, message: "Compte invalide." });
    }
    const key = storageKey(config, accountId);

    try {
        if (req.query?.action === "settings") {
            return await handleSettings(req, res, config, accountId);
        }

        const limit = req.method === "POST" ? WRITE_LIMIT_PER_IP : READ_LIMIT_PER_IP;
        if (await isRateLimited(redis, config, `prefs-${req.method === "POST" ? "w" : "r"}`, clientIp(req), limit.limit, limit.windowS)) {
            return res.status(429).json({ code: 429, message: "Trop de requêtes. Réessaie plus tard." });
        }

        if (req.method === "GET") {
            const stored = await redis(config, ["GET", key]);
            const data = stored ? JSON.parse(stored) : { colors: {}, updatedAt: 0 };
            return res.status(200).json({ code: 200, data });
        }

        if (req.method === "POST") {
            const token = req.headers["x-token"];
            if (!token) {
                return res.status(401).json({ code: 401, message: "Session manquante." });
            }
            const body = await readBody(req);
            const colors = sanitizeColors(body?.colors);
            if (!colors) {
                return res.status(400).json({ code: 400, message: "Couleurs invalides (format, nombre ou doublon)." });
            }

            const newToken = await verifyOwnership(accountId, token, req.headers["2fa-token"]);
            if (!newToken) {
                return res.status(403).json({ code: 403, message: "Session EcoleDirecte expirée ou compte non autorisé." });
            }
            res.setHeader("X-Token", newToken);

            const data = { colors, updatedAt: Date.now() };
            await redis(config, ["SET", key, JSON.stringify(data)]);
            return res.status(200).json({ code: 200, data, token: newToken });
        }

        res.setHeader("Allow", "GET, POST");
        return res.status(405).json({ code: 405, message: "Méthode non autorisée." });
    } catch (error) {
        // Seul le type d'erreur est journalise, jamais la requete.
        console.error("Erreur prefs:", safeErrorCode(error));
        return res.status(502).json({ code: 502, message: "Erreur du serveur de synchronisation." });
    }
}
