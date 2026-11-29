/**
 * Outils de securite partages par les fonctions Vercel (api/*.js).
 *
 * Le dossier commence par "_" : Vercel n'en fait pas une route publique.
 *
 * Rien ici ne journalise de donnee personnelle : les cles de limitation sont
 * des hachages sales, jamais une IP ou un identifiant en clair.
 */

import { createHash, timingSafeEqual } from "node:crypto";

/* ---------- Comparaison de secrets ---------- */

/**
 * Compare un secret recu a un secret attendu en temps constant. Renvoie false
 * si l'un des deux est vide : un secret non configure ne laisse jamais passer.
 */
export function secretMatches(given, expected) {
    if (!given || !expected) return false;
    const a = createHash("sha256").update(String(given)).digest();
    const b = createHash("sha256").update(String(expected)).digest();
    return timingSafeEqual(a, b);
}

/* ---------- Origine des requetes ---------- */

/**
 * Le serveur n'est destine qu'a l'appli EDP Mobile, servie depuis le meme
 * domaine. Une requete de navigateur venant d'un autre site (en-tete Origin
 * different) est refusee. Les clients hors navigateur n'envoient pas
 * d'Origin : cette verification ne les arrete pas, c'est le role de la
 * limitation de debit.
 */
export function isForeignOrigin(req) {
    const origin = req.headers?.origin;
    if (!origin || origin === "null") return false;
    const host = req.headers["x-forwarded-host"] || req.headers.host;
    if (!host) return true;
    try {
        return new URL(origin).host !== String(host).split(",")[0].trim();
    } catch {
        return true;
    }
}

/* ---------- Limitation de debit (Upstash Redis) ---------- */

export function redisConfig() {
    const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
    return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

export async function redisCommand(config, command) {
    const response = await fetch(config.url, {
        method: "POST",
        headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
        body: JSON.stringify(command),
        signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error("REDIS_ERROR");
    return (await response.json()).result;
}

/** IP du client telle que Vercel la transmet (non falsifiable derriere Vercel). */
export function clientIp(req) {
    const header = req.headers?.["x-vercel-forwarded-for"]
        || req.headers?.["x-real-ip"]
        || req.headers?.["x-forwarded-for"]
        || "";
    return String(header).split(",")[0].trim() || "unknown";
}

function limiterSalt(config) {
    return process.env.RATE_LIMIT_SALT || process.env.PREFS_SALT || config?.token || "edp";
}

export function hashedId(config, value) {
    return createHash("sha256").update(`${limiterSalt(config)}:${value}`).digest("hex").slice(0, 32);
}

/**
 * Compte une tentative dans une fenetre fixe. Renvoie true si la limite est
 * depassee. En cas d'erreur Redis ou sans Redis, laisse passer (le service ne
 * doit pas tomber parce que la limitation est indisponible).
 */
export async function isRateLimited(redisCall, config, bucket, id, limit, windowSeconds) {
    if (!config || typeof redisCall !== "function") return false;
    const key = `edp:rl:${bucket}:${hashedId(config, id)}`;
    try {
        const count = Number(await redisCall(config, ["INCR", key]));
        if (count === 1) {
            await redisCall(config, ["EXPIRE", key, String(windowSeconds)]);
        }
        return count > limit;
    } catch {
        return false;
    }
}

/* ---------- Validation ---------- */

/**
 * Chemin EcoleDirecte relaye par /edp-api : uniquement l'API v3, caracteres
 * simples, aucun segment "." ou "..".
 */
export function isAllowedEdpPath(edpPath) {
    if (typeof edpPath !== "string" || edpPath.length === 0 || edpPath.length > 300) return false;
    if (!/^v3\/[A-Za-z0-9._\-/]+$/.test(edpPath)) return false;
    return !edpPath.split("/").some((segment) => segment === "" || segment === "." || segment === "..");
}

/**
 * Lit l'identifiant EcoleDirecte dans le corps `data=<json>` d'une connexion,
 * pour limiter les essais par compte. Renvoie null si illisible.
 */
export function loginIdentifier(rawBody) {
    if (typeof rawBody !== "string" || !rawBody.startsWith("data=")) return null;
    let json = rawBody.slice("data=".length);
    let payload = null;
    for (let attempt = 0; attempt < 2 && !payload; attempt++) {
        try {
            payload = JSON.parse(json);
        } catch {
            try {
                json = decodeURIComponent(json);
            } catch {
                return null;
            }
        }
    }
    const raw = payload?.identifiant;
    if (typeof raw !== "string" || !raw) return null;
    let id = raw;
    try {
        id = decodeURIComponent(raw);
    } catch {
        // identifiant deja decode
    }
    return id.trim().toLowerCase() || null;
}

/**
 * Message d'erreur sur pour un journal ou une reponse : seuls nos codes
 * internes (MAJUSCULES_ET_SOULIGNES) sortent tels quels, le reste devient
 * "internal" (un message de bibliotheque pourrait contenir une adresse).
 */
export function safeErrorCode(error) {
    const message = String(error?.message ?? "");
    return /^[A-Z][A-Z0-9_]{1,40}$/.test(message) ? message : (error?.name === "AbortError" ? "TIMEOUT" : "internal");
}

/* ---------- En-tetes ---------- */

/**
 * Reponses relayees (API EcoleDirecte, photos) : jamais interpretees comme
 * une page de notre domaine, meme si le type annonce est text/html. Un
 * fichier joint piege ne peut donc pas lire le stockage de l'appli.
 */
export function setRelayedContentHeaders(res) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'; frame-ancestors 'none'");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
}
