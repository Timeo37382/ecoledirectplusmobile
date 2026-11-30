/**
 * Amis — Vercel Function (Node.js). Routage : vercel.json reecrit /edp-friends
 * vers /api/friends. Base : Upstash Redis (meme base que /edp-prefs et /edp-push).
 *
 * Identite :
 *   POST ?action=register  (X-Token, 2FA-Token, x-edp-identity)
 *        { accountId, displayName }  -> { session, profile }
 *   Le jeton EcoleDirecte est verifie une fois aupres d'EcoleDirecte (lecture
 *   legere, comme /edp-prefs) : l'appareil prouve qu'il a acces au compte. Il
 *   recoit une cle de session (aleatoire, seul son hachage est garde), envoyee
 *   ensuite dans l'en-tete x-edp-friends. Un profil par compte EcoleDirecte,
 *   partage par tous ses appareils.
 *
 * Avec la cle de session (en-tete x-edp-friends) :
 *   GET  ?action=me                 profil, code ami, amis, demandes recues / envoyees
 *   POST ?action=request  { code }  demande d'ami a partir d'un code (ou d'un lien)
 *   POST ?action=respond  { userId, accept }
 *   POST ?action=remove   { userId }        retire un ami ou annule / refuse une demande
 *   POST ?action=settings { share: { timetable, grades } }
 *   POST ?action=new-code                   nouveau code (l'ancien ne marche plus)
 *   POST ?action=publish  { timetable?, grades? }
 *        apercu de ce que je partage, envoye par mon appli (seulement les
 *        parties que j'ai choisi de partager ; le reste est ignore)
 *   POST ?action=device   { endpoint }      cet appareil recoit les notifications des
 *        Amis (demande recue, demande acceptee) ; il doit deja etre abonne aux
 *        notifications EDP pour ce meme compte
 *   GET  ?action=friend&userId=X            ce que cet ami partage (amis seulement),
 *        avec nos cours en commun marques
 *   POST ?action=delete                     supprime le profil et ses liens
 *
 * Confidentialite :
 * - aucun nom n'est cherchable : on ne s'ajoute qu'avec un code / un lien
 *   echange directement, et toute demande doit etre acceptee ;
 * - nom affiche : "Prenom N." seulement ;
 * - la base ne contient pas l'identifiant EcoleDirecte en clair (hachage sale),
 *   ni jeton, ni mot de passe ;
 * - rien n'est journalise ;
 * - l'apercu partage est reduit au strict necessaire (pas de profs, pas de
 *   notes une par une), n'est lu que par les amis, et une partie que l'on
 *   arrete de partager est effacee aussitot.
 */

import { createHash, randomBytes, randomInt } from "node:crypto";

import { clientIp, hashedId, isForeignOrigin, isRateLimited, redisCommand, redisConfig, safeErrorCode } from "./_lib/security.js";
import { notifySubscriber, pushSubscriberKey, readSubscriberAccount } from "./push.js";

const ED_ORIGIN = "https://api.ecoledirecte.com";
const WEB_HEADERS = {
    "Origin": "https://www.ecoledirecte.com",
    "Referer": "https://www.ecoledirecte.com/",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36",
};
const MOBILE_USER_AGENT = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 EDMOBILE v8.0.0";

const PREFIX = "edp:friends:";
const SESSION_TTL_S = 180 * 86_400; // renouvelee a chaque utilisation
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sans 0/O, 1/I/L
const CODE_LENGTH = 8;
const MAX_FRIENDS = 200;
const MAX_PENDING = 50;
const DEFAULT_SHARE = { timetable: true, grades: false };

const REGISTER_LIMIT = { limit: 20, windowS: 10 * 60 };
const REQUEST_LIMIT = { limit: 30, windowS: 10 * 60 };
// Par adresse : large (tout un lycee peut partager la meme) ; par utilisateur : la page
// Amis s'actualise toute seule toutes les 15 s.
const READ_LIMIT_IP = { limit: 2000, windowS: 10 * 60 };
const READ_LIMIT_USER = { limit: 300, windowS: 10 * 60 };

const NAME_PATTERN = /^[\p{L}][\p{L}' -]{0,29} \p{Lu}\.$/u;

const keys = {
    account: (hash) => `${PREFIX}acct:${hash}`,
    user: (id) => `${PREFIX}user:${id}`,
    code: (code) => `${PREFIX}code:${code}`,
    session: (hash) => `${PREFIX}sess:${hash}`,
    friends: (id) => `${PREFIX}friends:${id}`,
    incoming: (id) => `${PREFIX}in:${id}`,
    outgoing: (id) => `${PREFIX}out:${id}`,
    snapshot: (id) => `${PREFIX}snap:${id}`,
    devices: (id) => `${PREFIX}dev:${id}`,
};

const MAX_DEVICES = 8;

const SNAPSHOT_TTL_S = 30 * 86_400;
const SHARE_PARTS = ["timetable", "grades"];
const PUBLISH_LIMIT = { limit: 40, windowS: 10 * 60 };

const sha256 = (value) => createHash("sha256").update(value).digest("hex");

function newCode() {
    let code = "";
    for (let index = 0; index < CODE_LENGTH; index++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    return code;
}

/** "ab cd-EF23" -> "ABCDEF23" ; accepte aussi un lien d'invitation. */
export function normalizeCode(input) {
    const text = String(input ?? "");
    const fromLink = text.match(/[?&]ami=([A-Za-z0-9-]+)/);
    const raw = (fromLink ? fromLink[1] : text).toUpperCase().replace(/[^A-Z0-9]/g, "");
    return raw.length === CODE_LENGTH && [...raw].every((char) => CODE_ALPHABET.includes(char)) ? raw : null;
}

export function validDisplayName(name) {
    return typeof name === "string" && NAME_PATTERN.test(name.trim());
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^\d{2}:\d{2}$/;

function cleanText(value, max) {
    return String(value ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function cleanAverage(value) {
    const number = typeof value === "string" ? parseFloat(value.replace(",", ".")) : value;
    return typeof number === "number" && Number.isFinite(number) && number >= 0 && number <= 20 ? Math.round(number * 100) / 100 : null;
}

function cleanCount(value, max) {
    return Number.isInteger(value) && value >= 0 && value <= max ? value : null;
}

/** Moyennes d'une periode : par matiere, avec la classe (pas de notes une par une). */
function cleanPeriod(period) {
    return {
        name: cleanText(period?.name ?? period?.period, 40),
        general: cleanAverage(period?.general),
        classGeneral: cleanAverage(period?.classGeneral),
        subjects: (Array.isArray(period?.subjects) ? period.subjects : []).slice(0, 40).map((subject) => ({
            name: cleanText(subject?.name, 60) || "Matière",
            average: cleanAverage(subject?.average),
            classAverage: cleanAverage(subject?.classAverage),
            min: cleanAverage(subject?.min),
            max: cleanAverage(subject?.max),
            count: cleanCount(subject?.count, 500),
            coef: typeof subject?.coef === "number" && subject.coef >= 0 && subject.coef <= 100 ? Math.round(subject.coef * 100) / 100 : null,
        })),
    };
}

/**
 * Ne garde que les champs attendus, bornes en taille. Une partie absente ou
 * invalide reste undefined (elle n'est alors pas modifiee).
 */
export function sanitizeSnapshot(body) {
    const result = {};
    if (Array.isArray(body?.timetable)) {
        result.timetable = body.timetable.slice(0, 250).flatMap((course) => {
            const date = String(course?.date ?? "");
            const start = String(course?.start ?? "");
            const end = String(course?.end ?? "");
            if (!DATE_PATTERN.test(date) || !TIME_PATTERN.test(start) || !TIME_PATTERN.test(end)) return [];
            const color = String(course?.color ?? "");
            return [{
                date,
                start,
                end,
                subject: cleanText(course.subject, 60) || "Cours",
                room: cleanText(course.room, 30),
                cancelled: course.cancelled === true,
                ...(/^#[0-9a-f]{6}$/i.test(color) ? { color } : {}),
            }];
        });
    }
    if (body?.grades && typeof body.grades === "object") {
        // Nouveau format : { periods: [...], current } ; ancien : une periode.
        const periods = Array.isArray(body.grades.periods) ? body.grades.periods
            : Array.isArray(body.grades.subjects) ? [body.grades] : null;
        if (periods) {
            const cleaned = periods.slice(0, 6).map(cleanPeriod);
            const current = Number.isInteger(body.grades.current) ? body.grades.current : 0;
            result.grades = { periods: cleaned, current: Math.min(Math.max(current, 0), Math.max(cleaned.length - 1, 0)) };
        }
    }
    return result;
}

async function readSnapshot(config, id) {
    const raw = await redisCommand(config, ["GET", keys.snapshot(id)]);
    try {
        return raw ? JSON.parse(raw) : {};
    } catch {
        return {};
    }
}

async function writeSnapshot(config, id, snapshot) {
    delete snapshot.homework; // ancienne partie, plus partagee
    if (SHARE_PARTS.some((part) => snapshot[part])) {
        await redisCommand(config, ["SET", keys.snapshot(id), JSON.stringify(snapshot), "EX", String(SNAPSHOT_TTL_S)]);
    } else {
        await redisCommand(config, ["DEL", keys.snapshot(id)]);
    }
}

/** "Physique-Chimie" == "PHYSIQUE CHIMIE" == "physique chimie." */
export function subjectKey(subject) {
    return String(subject ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

const shareOf = (user) => ({
    timetable: user.share?.timetable ?? DEFAULT_SHARE.timetable,
    grades: user.share?.grades ?? DEFAULT_SHARE.grades,
});

/** Notification aux appareils d'un utilisateur (sans jamais faire echouer la requete). */
async function notifyUser(config, id, { title, body, tag }) {
    try {
        const devices = (await redisCommand(config, ["SMEMBERS", keys.devices(id)])) ?? [];
        await Promise.all(devices.map(async (device) => {
            const result = await notifySubscriber(device, (record) => ({
                title,
                body,
                tag,
                url: `/app/${record.accountIndex ?? 0}/friends`,
                type: "friends",
                path: "friends",
            }));
            if (result === "missing" || result === "gone") await redisCommand(config, ["SREM", keys.devices(id), device]);
        }));
    } catch (error) {
        console.error("Notification amis:", safeErrorCode(error));
    }
}

async function readBody(req) {
    if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
    if (typeof req.body === "string") return JSON.parse(req.body || "{}");
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

/** Le jeton donne-t-il acces a cet eleve ? Lecture legere (timeline). Renvoie le nouveau jeton ou null. */
async function verifyOwnership(req, accountId) {
    const token = req.headers["x-token"];
    if (!token || !/^\d{1,12}$/.test(accountId)) return null;
    const mobile = req.headers["x-edp-identity"] === "mobile";
    const headers = {
        ...(mobile ? { "User-Agent": MOBILE_USER_AGENT } : WEB_HEADERS),
        "Content-Type": "application/x-www-form-urlencoded",
        "X-Token": token,
    };
    if (req.headers["2fa-token"]) headers["2FA-Token"] = req.headers["2fa-token"];
    const version = mobile ? "8.0.0" : "4.69.1";
    const response = await fetch(`${ED_ORIGIN}/v3/eleves/${accountId}/timeline.awp?verbe=get&v=${version}`, {
        method: "POST",
        headers,
        body: "data={}",
        signal: AbortSignal.timeout(8000),
    });
    const payload = await response.json().catch(() => null);
    if (payload?.code !== 200) return null;
    return payload.token || response.headers.get("x-token") || token;
}

async function readUser(config, id) {
    const raw = await redisCommand(config, ["GET", keys.user(id)]);
    return raw ? JSON.parse(raw) : null;
}

async function writeUser(config, id, user) {
    await redisCommand(config, ["SET", keys.user(id), JSON.stringify(user)]);
}

async function sessionUser(config, req) {
    const secret = String(req.headers["x-edp-friends"] ?? "");
    if (!/^[A-Za-z0-9_-]{30,80}$/.test(secret)) return null;
    const sessionKey = keys.session(sha256(secret));
    const id = await redisCommand(config, ["GET", sessionKey]);
    if (!id) return null;
    await redisCommand(config, ["EXPIRE", sessionKey, String(SESSION_TTL_S)]);
    const user = await readUser(config, id);
    return user ? { id, user } : null;
}

function publicProfile(id, user) {
    return { userId: id, name: user.name };
}

async function profilesOf(config, ids) {
    const list = [];
    for (const id of ids ?? []) {
        const user = await readUser(config, id);
        if (user) list.push(publicProfile(id, user));
    }
    return list.sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

async function mePayload(config, id, user) {
    const [friends, incoming, outgoing] = await Promise.all([
        redisCommand(config, ["SMEMBERS", keys.friends(id)]),
        redisCommand(config, ["SMEMBERS", keys.incoming(id)]),
        redisCommand(config, ["SMEMBERS", keys.outgoing(id)]),
    ]);
    return {
        profile: { userId: id, name: user.name, code: user.code, share: shareOf(user) },
        friends: await profilesOf(config, friends),
        incoming: await profilesOf(config, incoming),
        outgoing: await profilesOf(config, outgoing),
    };
}

async function assignNewCode(config, id, user) {
    for (let attempt = 0; attempt < 5; attempt++) {
        const code = newCode();
        const taken = await redisCommand(config, ["SET", keys.code(code), id, "NX"]);
        if (taken === "OK") {
            if (user.code) await redisCommand(config, ["DEL", keys.code(user.code)]);
            user.code = code;
            return code;
        }
    }
    throw new Error("CODE_COLLISION");
}

async function link(config, a, b) {
    await Promise.all([
        redisCommand(config, ["SADD", keys.friends(a), b]),
        redisCommand(config, ["SADD", keys.friends(b), a]),
        redisCommand(config, ["SREM", keys.incoming(a), b]),
        redisCommand(config, ["SREM", keys.outgoing(a), b]),
        redisCommand(config, ["SREM", keys.incoming(b), a]),
        redisCommand(config, ["SREM", keys.outgoing(b), a]),
    ]);
}

async function unlink(config, a, b) {
    await Promise.all([
        redisCommand(config, ["SREM", keys.friends(a), b]),
        redisCommand(config, ["SREM", keys.friends(b), a]),
        redisCommand(config, ["SREM", keys.incoming(a), b]),
        redisCommand(config, ["SREM", keys.outgoing(a), b]),
        redisCommand(config, ["SREM", keys.incoming(b), a]),
        redisCommand(config, ["SREM", keys.outgoing(b), a]),
    ]);
}

export default async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");
    if (isForeignOrigin(req)) {
        return res.status(403).json({ code: 403, message: "Origine non autorisée." });
    }
    const config = redisConfig();
    if (!config) {
        return res.status(503).json({ code: 503, message: "Amis indisponibles sur ce serveur." });
    }
    const action = String(req.query?.action ?? "");
    const ip = clientIp(req);

    try {
        if (action === "register") {
            if (req.method !== "POST") return res.status(405).json({ code: 405, message: "Méthode non autorisée." });
            if (await isRateLimited(redisCommand, config, "friends-reg", ip, REGISTER_LIMIT.limit, REGISTER_LIMIT.windowS)) {
                return res.status(429).json({ code: 429, message: "Trop de tentatives. Réessaie dans quelques minutes." });
            }
            const body = await readBody(req);
            const accountId = String(body?.accountId ?? "");
            const name = String(body?.displayName ?? "").trim();
            if (!validDisplayName(name)) {
                return res.status(400).json({ code: 400, message: "Nom invalide." });
            }
            const newToken = await verifyOwnership(req, accountId);
            if (!newToken) {
                return res.status(403).json({ code: 403, message: "Session EcoleDirecte expirée : reconnecte-toi puis réessaie." });
            }
            res.setHeader("X-Token", newToken);

            const accountKey = keys.account(hashedId(config, `friends:${accountId}`));
            let id = await redisCommand(config, ["GET", accountKey]);
            let user = id ? await readUser(config, id) : null;
            if (!id || !user) {
                id = randomBytes(12).toString("base64url");
                user = { name, share: { ...DEFAULT_SHARE }, createdAt: Date.now() };
                await assignNewCode(config, id, user);
                await redisCommand(config, ["SET", accountKey, id]);
            }
            user.name = name;
            await writeUser(config, id, user);

            const secret = randomBytes(32).toString("base64url");
            await redisCommand(config, ["SET", keys.session(sha256(secret)), id, "EX", String(SESSION_TTL_S)]);
            return res.status(200).json({ code: 200, session: secret, token: newToken, ...(await mePayload(config, id, user)) });
        }

        if (await isRateLimited(redisCommand, config, "friends-read", ip, READ_LIMIT_IP.limit, READ_LIMIT_IP.windowS)) {
            return res.status(429).json({ code: 429, message: "Trop de requêtes. Réessaie plus tard." });
        }
        const me = await sessionUser(config, req);
        if (!me) {
            return res.status(401).json({ code: 401, message: "Session amis expirée." });
        }
        if (await isRateLimited(redisCommand, config, "friends-user", me.id, READ_LIMIT_USER.limit, READ_LIMIT_USER.windowS)) {
            return res.status(429).json({ code: 429, message: "Trop de requêtes. Réessaie plus tard." });
        }

        if (action === "me") {
            return res.status(200).json({ code: 200, ...(await mePayload(config, me.id, me.user)) });
        }

        if (action === "friend") {
            const other = String(req.query?.userId ?? "");
            if (!/^[A-Za-z0-9_-]{8,40}$/.test(other)) return res.status(400).json({ code: 400, message: "Demande incomplète." });
            if (!(await redisCommand(config, ["SISMEMBER", keys.friends(me.id), other]))) {
                return res.status(404).json({ code: 404, message: "Cette personne n'est pas dans tes amis." });
            }
            const friend = await readUser(config, other);
            if (!friend) return res.status(404).json({ code: 404, message: "Ce compte n'existe plus." });
            const share = shareOf(friend);
            const [theirs, mine] = await Promise.all([readSnapshot(config, other), readSnapshot(config, me.id)]);
            const payload = { code: 200, friend: publicProfile(other, friend), share };
            for (const part of SHARE_PARTS) {
                if (share[part] && theirs[part]) payload[part] = { ...theirs[part] };
            }
            // Cours en commun : meme jour, meme heure, meme matiere dans mon
            // propre emploi du temps (si je partage aussi le mien).
            if (payload.timetable && mine.timetable) {
                const slot = (course) => `${course.date} ${course.start} ${subjectKey(course.subject)}`;
                const own = new Set(mine.timetable.data.filter((course) => !course.cancelled).map(slot));
                payload.timetable.data = payload.timetable.data.map((course) => (
                    !course.cancelled && own.has(slot(course)) ? { ...course, common: true } : course
                ));
            }
            return res.status(200).json(payload);
        }

        if (req.method !== "POST") {
            res.setHeader("Allow", "POST");
            return res.status(405).json({ code: 405, message: "Méthode non autorisée." });
        }
        const body = await readBody(req);

        if (action === "request") {
            if (await isRateLimited(redisCommand, config, "friends-req", me.id, REQUEST_LIMIT.limit, REQUEST_LIMIT.windowS)) {
                return res.status(429).json({ code: 429, message: "Trop de demandes. Réessaie plus tard." });
            }
            const code = normalizeCode(body?.code);
            const target = code ? await redisCommand(config, ["GET", keys.code(code)]) : null;
            if (!target) return res.status(404).json({ code: 404, message: "Code inconnu ou expiré." });
            if (target === me.id) return res.status(400).json({ code: 400, message: "C'est ton propre code 🙂" });
            if (await redisCommand(config, ["SISMEMBER", keys.friends(me.id), target])) {
                return res.status(200).json({ code: 200, status: "already-friends", ...(await mePayload(config, me.id, me.user)) });
            }
            // L'autre m'a deja demande : on devient amis directement.
            if (await redisCommand(config, ["SISMEMBER", keys.incoming(me.id), target])) {
                await link(config, me.id, target);
                await notifyUser(config, target, { title: "Demande acceptée 🎉", body: `${me.user.name} est maintenant ton ami.`, tag: `friends-ok-${me.id}` });
                return res.status(200).json({ code: 200, status: "friends", ...(await mePayload(config, me.id, me.user)) });
            }
            const [friendCount, pending] = await Promise.all([
                redisCommand(config, ["SCARD", keys.friends(me.id)]),
                redisCommand(config, ["SCARD", keys.incoming(target)]),
            ]);
            if (Number(friendCount) >= MAX_FRIENDS || Number(pending) >= MAX_PENDING) {
                return res.status(409).json({ code: 409, message: "Trop d'amis ou de demandes en attente." });
            }
            const already = await redisCommand(config, ["SISMEMBER", keys.outgoing(me.id), target]);
            await Promise.all([
                redisCommand(config, ["SADD", keys.outgoing(me.id), target]),
                redisCommand(config, ["SADD", keys.incoming(target), me.id]),
            ]);
            if (!already) {
                await notifyUser(config, target, { title: "Nouvelle demande d'ami", body: `${me.user.name} veut t'ajouter en ami.`, tag: `friends-req-${me.id}` });
            }
            return res.status(200).json({ code: 200, status: "requested", ...(await mePayload(config, me.id, me.user)) });
        }

        if (action === "respond" || action === "remove") {
            const other = String(body?.userId ?? "");
            if (!/^[A-Za-z0-9_-]{8,40}$/.test(other)) return res.status(400).json({ code: 400, message: "Demande incomplète." });
            if (action === "respond" && body?.accept === true) {
                const asked = await redisCommand(config, ["SISMEMBER", keys.incoming(me.id), other]);
                if (!asked) return res.status(404).json({ code: 404, message: "Demande introuvable." });
                await link(config, me.id, other);
                await notifyUser(config, other, { title: "Demande acceptée 🎉", body: `${me.user.name} a accepté ta demande d'ami.`, tag: `friends-ok-${me.id}` });
            } else {
                await unlink(config, me.id, other);
            }
            return res.status(200).json({ code: 200, ...(await mePayload(config, me.id, me.user)) });
        }

        if (action === "settings") {
            const share = body?.share ?? {};
            me.user.share = {
                timetable: share.timetable !== false,
                grades: share.grades === true,
            };
            await writeUser(config, me.id, me.user);
            // Ce que l'on ne partage plus est efface tout de suite.
            const snapshot = await readSnapshot(config, me.id);
            let changed = false;
            for (const part of SHARE_PARTS) {
                if (!me.user.share[part] && snapshot[part]) {
                    delete snapshot[part];
                    changed = true;
                }
            }
            if (changed) await writeSnapshot(config, me.id, snapshot);
            return res.status(200).json({ code: 200, ...(await mePayload(config, me.id, me.user)) });
        }

        if (action === "publish") {
            if (await isRateLimited(redisCommand, config, "friends-pub", me.id, PUBLISH_LIMIT.limit, PUBLISH_LIMIT.windowS)) {
                return res.status(429).json({ code: 429, message: "Trop de mises à jour. Réessaie plus tard." });
            }
            const share = shareOf(me.user);
            const incoming = sanitizeSnapshot(body);
            const snapshot = await readSnapshot(config, me.id);
            for (const part of SHARE_PARTS) {
                if (!share[part]) {
                    delete snapshot[part];
                } else if (incoming[part] !== undefined) {
                    snapshot[part] = { data: incoming[part], at: Date.now() };
                }
            }
            await writeSnapshot(config, me.id, snapshot);
            return res.status(200).json({ code: 200, share });
        }

        if (action === "device") {
            const endpoint = String(body?.endpoint ?? "");
            if (!endpoint || endpoint.length > 2048) return res.status(400).json({ code: 400, message: "Demande incomplète." });
            const device = pushSubscriberKey(endpoint);
            const subscriber = await readSubscriberAccount(device);
            if (!subscriber) return res.status(404).json({ code: 404, message: "Notifications non activées sur cet appareil." });
            // L'abonnement doit suivre ce meme compte EcoleDirecte.
            const owner = await redisCommand(config, ["GET", keys.account(hashedId(config, `friends:${subscriber.accountId}`))]);
            if (owner !== me.id) return res.status(403).json({ code: 403, message: "Cet appareil suit un autre compte." });
            const count = Number(await redisCommand(config, ["SCARD", keys.devices(me.id)]));
            if (count >= MAX_DEVICES && !(await redisCommand(config, ["SISMEMBER", keys.devices(me.id), device]))) {
                return res.status(409).json({ code: 409, message: "Trop d'appareils." });
            }
            await redisCommand(config, ["SADD", keys.devices(me.id), device]);
            return res.status(200).json({ code: 200 });
        }

        if (action === "new-code") {
            await assignNewCode(config, me.id, me.user);
            await writeUser(config, me.id, me.user);
            return res.status(200).json({ code: 200, ...(await mePayload(config, me.id, me.user)) });
        }

        if (action === "delete") {
            const [friends, incoming, outgoing] = await Promise.all([
                redisCommand(config, ["SMEMBERS", keys.friends(me.id)]),
                redisCommand(config, ["SMEMBERS", keys.incoming(me.id)]),
                redisCommand(config, ["SMEMBERS", keys.outgoing(me.id)]),
            ]);
            for (const other of new Set([...(friends ?? []), ...(incoming ?? []), ...(outgoing ?? [])])) {
                await unlink(config, me.id, other);
            }
            await Promise.all([
                redisCommand(config, ["DEL", keys.user(me.id), keys.friends(me.id), keys.incoming(me.id), keys.outgoing(me.id), keys.snapshot(me.id), keys.devices(me.id)]),
                me.user.code ? redisCommand(config, ["DEL", keys.code(me.user.code)]) : null,
            ]);
            return res.status(200).json({ code: 200, deleted: true });
        }

        return res.status(400).json({ code: 400, message: "Action inconnue." });
    } catch (error) {
        console.error("Erreur amis:", safeErrorCode(error));
        return res.status(502).json({ code: 502, message: "Erreur du serveur des amis." });
    }
}
