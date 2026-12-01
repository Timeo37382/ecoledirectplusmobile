/**
 * Tests de securite du serveur (api/*.js) et du desabonnement push.
 *
 *   node --test tests/
 *
 * Aucun appel reseau reel : fetch est remplace par un faux EcoleDirecte et
 * une fausse base Upstash en memoire. Aucune vraie connexion EcoleDirecte.
 */

import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import webpush from "web-push";

import {
    isAllowedEdpPath,
    isForeignOrigin,
    isRateLimited,
    loginIdentifier,
    safeErrorCode,
    secretMatches,
} from "../api/_lib/security.js";
import proxyHandler from "../api/proxy.js";
import photoHandler, { isAllowedPhotoUrl } from "../api/photo.js";
import pushHandler, { notifySubscriber, pausedRecord, pushSubscriberKey } from "../api/push.js";
import { unsubscribePush } from "../src/utils/push.js";

/* ---------- Faux environnement ---------- */

const REDIS_URL = "https://fake-redis.test";
const realFetch = globalThis.fetch;
const savedEnv = { ...process.env };

function makeRedis() {
    const data = new Map();
    const sets = new Map();
    return {
        data,
        sets,
        run([cmd, ...args]) {
            switch (cmd) {
                case "GET": return data.get(args[0]) ?? null;
                case "SET": {
                    if (args.includes("NX") && data.has(args[0])) return null;
                    data.set(args[0], args[1]);
                    return "OK";
                }
                case "DEL": return data.delete(args[0]) ? 1 : 0;
                case "INCR": {
                    const next = Number(data.get(args[0]) ?? 0) + 1;
                    data.set(args[0], String(next));
                    return next;
                }
                case "EXPIRE": case "TTL": return 1;
                case "SADD": { const s = sets.get(args[0]) ?? new Set(); s.add(args[1]); sets.set(args[0], s); return 1; }
                case "SREM": { sets.get(args[0])?.delete(args[1]); return 1; }
                case "SMEMBERS": return [...(sets.get(args[0]) ?? [])];
                case "LPUSH": { const list = data.get(args[0]) ?? []; list.unshift(...args.slice(1)); data.set(args[0], list); return list.length; }
                case "LTRIM": { const list = data.get(args[0]) ?? []; data.set(args[0], list.slice(Number(args[1]), Number(args[2]) + 1)); return "OK"; }
                case "LRANGE": return (data.get(args[0]) ?? []).slice(Number(args[1]), Number(args[2]) + 1);
                default: throw new Error(`commande inattendue ${cmd}`);
            }
        },
    };
}

let redisDb;
let edCalls;
let edResponder;

function installFetch() {
    globalThis.fetch = async (url, init = {}) => {
        const href = String(url);
        if (href.startsWith(REDIS_URL)) {
            return new Response(JSON.stringify({ result: redisDb.run(JSON.parse(init.body)) }), { status: 200 });
        }
        const host = new URL(href).hostname;
        if (!/(^|\.)ecoledirecte\.com$/.test(host)) {
            throw new Error(`appel reseau interdit vers ${host}`);
        }
        edCalls.push({ url: href, init });
        return edResponder(href, init);
    };
}

function fakeReq({ method = "GET", query = {}, headers = {}, body } = {}) {
    return { method, query, headers: { host: "ecoledirectplusmobile.vercel.app", ...headers }, body };
}

function fakeRes() {
    const res = {
        statusCode: 200,
        headers: {},
        body: undefined,
        setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
        status(code) { this.statusCode = code; return this; },
        json(value) { this.body = value; return this; },
        send(value) { this.body = value; return this; },
    };
    return res;
}

beforeEach(() => {
    redisDb = makeRedis();
    edCalls = [];
    edResponder = () => new Response(JSON.stringify({ code: 200, data: {} }), { status: 200, headers: { "content-type": "application/json" } });
    process.env.UPSTASH_REDIS_REST_URL = REDIS_URL;
    process.env.UPSTASH_REDIS_REST_TOKEN = "test-redis-token";
    installFetch();
});

afterEach(() => {
    globalThis.fetch = realFetch;
    for (const key of Object.keys(process.env)) {
        if (!(key in savedEnv)) delete process.env[key];
    }
    Object.assign(process.env, savedEnv);
});

/* ---------- Outils ---------- */

describe("outils de securite", () => {
    test("chemins EcoleDirecte : seule l'API v3 passe", () => {
        assert.equal(isAllowedEdpPath("v3/eleves/123/notes.awp"), true);
        assert.equal(isAllowedEdpPath("v3/Eleves/1/cahierdetexte/2026-11-28.awp"), true);
        for (const bad of ["", "v3/../x", "v3//x", "../v3/x", "v2/x", "v3/x?y=1", "v3/x#a", "v3/@evil.com", "v3/a\\b", "http://evil.com", "v3/./x"]) {
            assert.equal(isAllowedEdpPath(bad), false, bad);
        }
    });

    test("identifiant lu dans le corps de connexion, encode ou non", () => {
        assert.equal(loginIdentifier('data={"identifiant":"Jean.Dupont","motdepasse":"x"}'), "jean.dupont");
        assert.equal(loginIdentifier(`data=${encodeURIComponent('{"identifiant":"a%40b","motdepasse":"x"}')}`), "a@b");
        assert.equal(loginIdentifier("data=pas du json"), null);
        assert.equal(loginIdentifier(undefined), null);
    });

    test("secret vide ou absent : jamais accepte", () => {
        assert.equal(secretMatches("", ""), false);
        assert.equal(secretMatches("abc", undefined), false);
        assert.equal(secretMatches(undefined, "abc"), false);
        assert.equal(secretMatches("abc", "abd"), false);
        assert.equal(secretMatches("abc", "abc"), true);
    });

    test("origine etrangere detectee, meme domaine accepte", () => {
        assert.equal(isForeignOrigin(fakeReq()), false);
        assert.equal(isForeignOrigin(fakeReq({ headers: { origin: "https://ecoledirectplusmobile.vercel.app" } })), false);
        assert.equal(isForeignOrigin(fakeReq({ headers: { origin: "https://evil.example" } })), true);
        assert.equal(isForeignOrigin(fakeReq({ headers: { origin: "pas une url" } })), true);
    });

    test("messages d'erreur : seuls nos codes internes sortent", () => {
        assert.equal(safeErrorCode(new Error("TOKEN_EXPIRED")), "TOKEN_EXPIRED");
        assert.equal(safeErrorCode(new Error("connect ECONNREFUSED https://x/?token=abc")), "internal");
        assert.equal(safeErrorCode(null), "internal");
    });

    test("limitation de debit : bloque au-dela du seuil, laisse passer si Redis tombe", async () => {
        const config = { url: REDIS_URL, token: "t" };
        const call = async (cfg, cmd) => redisDb.run(cmd);
        for (let i = 0; i < 3; i++) {
            assert.equal(await isRateLimited(call, config, "b", "id", 3, 60), false);
        }
        assert.equal(await isRateLimited(call, config, "b", "id", 3, 60), true);
        assert.equal(await isRateLimited(call, config, "b", "autre", 3, 60), false);
        const broken = async () => { throw new Error("REDIS_ERROR"); };
        assert.equal(await isRateLimited(broken, config, "b", "id", 0, 60), false);
        // La cle stockee ne contient pas l'identifiant en clair.
        assert.ok([...redisDb.data.keys()].every((key) => !key.includes("id") || key.startsWith("edp:rl:b:")));
        assert.ok([...redisDb.data.keys()].every((key) => !key.endsWith(":id") && !key.endsWith(":autre")));
    });
});

/* ---------- Proxy ---------- */

describe("proxy /edp-api", () => {
    test("refuse un chemin hors API v3 sans rien appeler", async () => {
        const res = fakeRes();
        await proxyHandler(fakeReq({ query: { edpPath: "../../etc" } }), res);
        assert.equal(res.statusCode, 400);
        assert.equal(edCalls.length, 0);
    });

    test("refuse un autre site (Origin etrangere)", async () => {
        const res = fakeRes();
        await proxyHandler(fakeReq({ query: { edpPath: "v3/eleves/1/notes.awp" }, headers: { origin: "https://evil.example" } }), res);
        assert.equal(res.statusCode, 403);
        assert.equal(edCalls.length, 0);
    });

    test("relaie vers api.ecoledirecte.com avec des en-tetes anti-XSS", async () => {
        edResponder = () => new Response("<script>alert(1)</script>", { status: 200, headers: { "content-type": "text/html" } });
        const res = fakeRes();
        await proxyHandler(fakeReq({ method: "POST", query: { edpPath: "v3/telechargement.awp", leTypeDeFichier: "PIECE_JOINTE" }, body: "data={}" }), res);
        assert.equal(res.statusCode, 200);
        assert.equal(edCalls.length, 1);
        assert.equal(new URL(edCalls[0].url).origin, "https://api.ecoledirecte.com");
        assert.match(res.headers["content-security-policy"], /sandbox/);
        assert.equal(res.headers["x-content-type-options"], "nosniff");
        assert.equal(res.headers["cache-control"], "no-store");
    });

    test("seuls x-token et 2fa-token sont transmis a EcoleDirecte", async () => {
        const res = fakeRes();
        await proxyHandler(fakeReq({
            method: "POST",
            query: { edpPath: "v3/eleves/1/notes.awp" },
            headers: { "x-token": "jeton-session", cookie: "secret-vercel=1", authorization: "Bearer x" },
            body: "data={}",
        }), res);
        const sent = edCalls[0].init.headers;
        assert.equal(sent["x-token"], "jeton-session");
        assert.equal(sent.cookie, undefined);
        assert.equal(sent.authorization, undefined);
    });

    test("bloque la force brute sur un meme compte (429)", async () => {
        const body = 'data={"identifiant":"victime","motdepasse":"essai"}';
        let last;
        for (let i = 0; i < 11; i++) {
            last = fakeRes();
            await proxyHandler(fakeReq({
                method: "POST",
                query: { edpPath: "v3/login.awp", v: "8.0.0" },
                headers: { "x-edp-identity": "mobile", "x-real-ip": `10.0.0.${i}` },
                body,
            }), last);
        }
        assert.equal(last.statusCode, 429);
        assert.equal(edCalls.length, 10);
        // Aucun identifiant en clair dans la base.
        assert.ok([...redisDb.data.keys()].every((key) => !key.includes("victime")));
    });

    test("en cas d'erreur, ne renvoie rien de la requete", async () => {
        edResponder = () => { throw new Error("boom https://api.ecoledirecte.com/?token=secret"); };
        const res = fakeRes();
        await proxyHandler(fakeReq({ query: { edpPath: "v3/eleves/1/notes.awp" }, headers: { "x-token": "secret" } }), res);
        assert.equal(res.statusCode, 502);
        assert.doesNotMatch(JSON.stringify(res.body), /secret/);
    });
});

/* ---------- Photos ---------- */

describe("relais photo /edp-photo", () => {
    test("adresses acceptees et refusees", () => {
        assert.equal(isAllowedPhotoUrl(new URL("https://doc1.ecoledirecte.com/PhotoEleves/x.jpg")), true);
        for (const bad of [
            "http://doc1.ecoledirecte.com/x.jpg",
            "https://doc1.ecoledirecte.com:8443/x.jpg",
            "https://user:pass@doc1.ecoledirecte.com/x.jpg",
            "https://ecoledirecte.com.evil.example/x.jpg",
            "https://evil.example/ecoledirecte.com",
        ]) {
            assert.equal(isAllowedPhotoUrl(new URL(bad)), false, bad);
        }
    });

    test("une redirection vers un autre site n'est pas suivie", async () => {
        edResponder = () => new Response(null, { status: 302, headers: { location: "https://evil.example/steal" } });
        const res = fakeRes();
        await photoHandler(fakeReq({ query: { u: "https://doc1.ecoledirecte.com/x.jpg" } }), res);
        assert.equal(res.statusCode, 502);
        assert.equal(edCalls.length, 1);
    });

    test("une image valide est relayee en cache prive", async () => {
        edResponder = () => new Response(Buffer.from([1, 2, 3]), { status: 200, headers: { "content-type": "image/jpeg" } });
        const res = fakeRes();
        await photoHandler(fakeReq({ query: { u: "https://doc1.ecoledirecte.com/x.jpg" } }), res);
        assert.equal(res.statusCode, 200);
        assert.match(res.headers["cache-control"], /^private/);
        assert.match(res.headers["content-security-policy"], /sandbox/);
    });
});

/* ---------- Notifications ---------- */

function configurePush() {
    const vapid = webpush.generateVAPIDKeys();
    process.env.VAPID_PUBLIC_KEY = vapid.publicKey;
    process.env.VAPID_PRIVATE_KEY = vapid.privateKey;
    process.env.PUSH_ENCRYPTION_KEY = randomBytes(32).toString("base64");
}

describe("notifications /edp-push", () => {
    test("la cle de chiffrement n'ouvre plus l'administration", async () => {
        configurePush();
        const res = fakeRes();
        await pushHandler(fakeReq({ method: "GET", query: { action: "status" }, headers: { "x-edp-admin": process.env.PUSH_ENCRYPTION_KEY } }), res);
        assert.equal(res.statusCode, 403);
    });

    test("administration desactivee sans PUSH_ADMIN_KEY, active avec", async () => {
        configurePush();
        let res = fakeRes();
        await pushHandler(fakeReq({ method: "GET", query: { action: "status" }, headers: { "x-edp-admin": "" } }), res);
        assert.equal(res.statusCode, 403);

        process.env.PUSH_ADMIN_KEY = "cle-admin-de-test";
        res = fakeRes();
        await pushHandler(fakeReq({ method: "GET", query: { action: "status" }, headers: { "x-edp-admin": "cle-admin-de-test" } }), res);
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.subscribers, 0);
    });

    test("verification periodique : protegee si PUSH_CHECK_SECRET est defini", async () => {
        configurePush();
        let res = fakeRes();
        await pushHandler(fakeReq({ query: { action: "check" } }), res);
        assert.equal(res.statusCode, 200, "sans secret configure, l'action reste ouverte");

        redisDb = makeRedis();
        process.env.PUSH_CHECK_SECRET = "secret-cron";
        res = fakeRes();
        await pushHandler(fakeReq({ query: { action: "check" } }), res);
        assert.equal(res.statusCode, 403);
        res = fakeRes();
        await pushHandler(fakeReq({ query: { action: "check" }, headers: { "x-edp-cron": "secret-cron" } }), res);
        assert.equal(res.statusCode, 200);
    });

    test("abonnement : entrees trop longues refusees, et limite d'essais", async () => {
        configurePush();
        const subscription = { endpoint: "https://127.0.0.1:1/push/abc", keys: { p256dh: "x", auth: "y" } };
        let res = fakeRes();
        await pushHandler(fakeReq({ method: "POST", query: { action: "subscribe" }, body: { subscription, username: "u", password: "p".repeat(5000), accountId: "1" } }), res);
        assert.equal(res.statusCode, 400);

        // Faux EcoleDirecte qui refuse toujours le mot de passe.
        edResponder = (url) => url.includes("gtk=1")
            ? new Response("{}", { status: 200, headers: [["set-cookie", "GTK=abc; Path=/"]] })
            : new Response(JSON.stringify({ code: 505 }), { status: 200 });
        for (let i = 0; i < 6; i++) {
            res = fakeRes();
            await pushHandler(fakeReq({ method: "POST", query: { action: "subscribe" }, headers: { "x-real-ip": `10.1.0.${i}` }, body: { subscription, username: "victime", password: `essai${i}`, accountId: "1" } }), res);
        }
        assert.equal(res.statusCode, 429);
    });

    test("abonnement refuse depuis un autre site", async () => {
        configurePush();
        const res = fakeRes();
        await pushHandler(fakeReq({ method: "POST", query: { action: "unsubscribe" }, headers: { origin: "https://evil.example" }, body: { endpoint: "https://x/y" } }), res);
        assert.equal(res.statusCode, 403);
    });

    test("reconnexion refusee : identifiants et jetons effaces du serveur", async () => {
        const record = {
            subscription: { endpoint: "https://127.0.0.1:1/x", keys: {} },
            username: "eleve", password: "mdp", cn: "c", cv: "v",
            token: "jeton", token2fa: "jeton2", accountId: "1", snapshot: { grades: ["1"] },
            accountIndex: 0, types: ["grade"], status: "active", createdAt: 1,
        };
        const paused = pausedRecord(record);
        for (const secret of ["username", "password", "cn", "cv", "token", "token2fa", "snapshot", "accountId"]) {
            assert.equal(paused[secret], undefined, secret);
        }
        assert.equal(paused.status, "needs-login");
        assert.ok(paused.pausedAt > 0);
    });

    test("bout a bout : jeton expire + mot de passe refuse => plus aucun secret stocke", async () => {
        configurePush();
        // 1) abonnement accepte
        edResponder = (url) => {
            if (url.includes("gtk=1")) return new Response("{}", { status: 200, headers: [["set-cookie", "GTK=abc; Path=/"]] });
            if (url.includes("login.awp")) return new Response(JSON.stringify({ code: 200, token: "jeton-1", data: { accounts: [{ id: 1, typeCompte: "E" }] } }), { status: 200 });
            return new Response(JSON.stringify({ code: 200, data: {} }), { status: 200 });
        };
        const subscription = { endpoint: "https://127.0.0.1:1/push/e2e", keys: { p256dh: "x", auth: "y" } };
        let res = fakeRes();
        await pushHandler(fakeReq({ method: "POST", query: { action: "subscribe" }, body: { subscription, username: "eleve", password: "motdepasse-test", accountId: "1" } }), res);
        assert.equal(res.statusCode, 200);
        const [subKey] = [...redisDb.sets.get("edp:push:subscribers")];
        // Chiffre au repos : rien de lisible dans la base.
        assert.doesNotMatch(redisDb.data.get(subKey), /motdepasse-test|eleve|jeton-1/);

        // 2) EcoleDirecte : jeton expire, puis mot de passe refuse
        edResponder = (url) => {
            if (url.includes("gtk=1")) return new Response("{}", { status: 200, headers: [["set-cookie", "GTK=abc; Path=/"]] });
            if (url.includes("login.awp")) return new Response(JSON.stringify({ code: 505 }), { status: 200 });
            return new Response(JSON.stringify({ code: 525 }), { status: 200 });
        };
        res = fakeRes();
        await pushHandler(fakeReq({ query: { action: "check" } }), res);
        assert.equal(res.statusCode, 200);
        assert.deepEqual(res.body.results, { "login-credentials": 1 });

        process.env.PUSH_ADMIN_KEY = "admin";
        res = fakeRes();
        await pushHandler(fakeReq({ query: { action: "status" }, headers: { "x-edp-admin": "admin" } }), res);
        assert.equal(res.body.devices[0].status, "needs-login");
        assert.equal(JSON.stringify(res.body).includes("eleve"), false);

        // 3) desabonnement : plus rien sur le serveur
        res = fakeRes();
        await pushHandler(fakeReq({ method: "POST", query: { action: "unsubscribe" }, body: { endpoint: subscription.endpoint } }), res);
        assert.equal(res.statusCode, 200);
        assert.equal(redisDb.data.has(subKey), false);
        assert.equal(redisDb.sets.get("edp:push:subscribers").size, 0);
    });

    test("boite de rattrapage : la notification se relit apres coup", async () => {
        configurePush();
        const { createCipheriv } = await import("node:crypto");
        const key = Buffer.from(process.env.PUSH_ENCRYPTION_KEY, "base64");
        const iv = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm", key, iv);
        const endpoint = "fcm:jeton-de-test-firebase-123456";
        const record = { subscription: { endpoint }, status: "active", accountId: "1", accountIndex: 0 };
        const data = Buffer.concat([cipher.update(JSON.stringify(record), "utf8"), cipher.final()]);
        const redisKey = pushSubscriberKey(endpoint);
        redisDb.data.set(redisKey, [iv, cipher.getAuthTag(), data].map((p) => p.toString("base64")).join("."));

        // envoi (FCM non configure ici : l'envoi echoue, mais la notification est gardee)
        await notifySubscriber(redisKey, () => ({ title: "Nouvelle note", body: "Maths : 15/20", tag: "grade-1", url: "/app/0/grades", type: "grade" }));
        assert.doesNotMatch(JSON.stringify(redisDb.data.get(`${redisKey}:inbox`)), /Maths/);

        let res = fakeRes();
        await pushHandler(fakeReq({ method: "POST", query: { action: "inbox" }, body: { endpoint, since: 0, dataOnly: true } }), res);
        assert.equal(res.statusCode, 200, JSON.stringify(res.body));
        assert.deepEqual(res.body.events.map((event) => [event.id, event.title, event.url]), [["grade-1", "Nouvelle note", "/app/0/grades"]]);
        assert.equal(redisDb.data.get(`${redisKey}:dataonly`), "1");

        res = fakeRes();
        await pushHandler(fakeReq({ method: "POST", query: { action: "inbox" }, body: { endpoint, since: res.body?.now ?? Date.now() + 1 } }), res);
        assert.equal(res.body.events.length, 0);

        res = fakeRes();
        await pushHandler(fakeReq({ method: "POST", query: { action: "inbox" }, body: { endpoint: "fcm:jeton-inconnu-firebase-654321" } }), res);
        assert.equal(res.statusCode, 404);
    });

    test("abonnement en pause depuis plus de 30 jours : supprime", async () => {
        configurePush();
        const { createCipheriv } = await import("node:crypto");
        const key = Buffer.from(process.env.PUSH_ENCRYPTION_KEY, "base64");
        const iv = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm", key, iv);
        const record = { subscription: { endpoint: "https://127.0.0.1:1/old", keys: {} }, status: "needs-login", pausedAt: Date.now() - 31 * 86_400_000 };
        const data = Buffer.concat([cipher.update(JSON.stringify(record), "utf8"), cipher.final()]);
        redisDb.data.set("edp:push:sub:old", [iv, cipher.getAuthTag(), data].map((p) => p.toString("base64")).join("."));
        redisDb.sets.set("edp:push:subscribers", new Set(["edp:push:sub:old"]));

        const res = fakeRes();
        await pushHandler(fakeReq({ query: { action: "check" } }), res);
        assert.deepEqual(res.body.results, { expired: 1 });
        assert.equal(redisDb.data.has("edp:push:sub:old"), false);
    });
});

/* ---------- Client : chiffrement local ---------- */

describe("chiffrement des identifiants sur l'appareil", () => {
    function fakeLocalStorage() {
        const store = new Map();
        return {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
            removeItem: (k) => store.delete(k),
            store,
        };
    }

    test("cle propre a l'appareil, anciennes valeurs encore lisibles", async () => {
        const CryptoJS = (await import("crypto-js")).default;
        globalThis.localStorage = fakeLocalStorage();
        const { encrypt, decrypt, resetDeviceKeyCache } = await import("../src/utils/utils.js");
        resetDeviceKeyCache();

        const secret = JSON.stringify({ username: "eleve", password: "mdp-test" });
        const sealed = encrypt(secret);
        assert.match(sealed, /^edp2:/);
        assert.equal(decrypt(sealed), secret);
        // L'ancienne cle publique du depot ne suffit plus.
        let withOldKey = null;
        try {
            withOldKey = CryptoJS.AES.decrypt(sealed.slice(5), "THIS_IS_A_PLACEHOLDER_FOR_YOUR_OWN_SECURITY").toString(CryptoJS.enc.Utf8);
        } catch {
            // illisible : c'est le but
        }
        assert.notEqual(withOldKey, secret);
        assert.match(globalThis.localStorage.getItem("edp-device-key"), /^[0-9a-f]{64}$/);

        // Migration : une valeur ecrite par l'ancienne version reste lisible.
        const legacy = CryptoJS.AES.encrypt(secret, "THIS_IS_A_PLACEHOLDER_FOR_YOUR_OWN_SECURITY").toString();
        assert.equal(decrypt(legacy), secret);

        // Autre appareil (autre cle) : illisible, et null plutot qu'une exception.
        globalThis.localStorage = fakeLocalStorage();
        resetDeviceKeyCache();
        assert.equal(decrypt(sealed), null);
        assert.equal(decrypt("n'importe quoi"), null);
        assert.equal(decrypt(null), null);
        delete globalThis.localStorage;
    });
});

/* ---------- Client : desactivation ---------- */

describe("desactivation des notifications (appli)", () => {
    test("serveur injoignable : l'abonnement local est garde pour reessayer", async () => {
        let localRemoved = false;
        const subscription = { endpoint: "https://push/x", unsubscribe: async () => { localRemoved = true; } };
        await assert.rejects(unsubscribePush({
            getSubscription: async () => subscription,
            send: async () => { throw new Error("Le serveur de notifications ne répond pas."); },
        }));
        assert.equal(localRemoved, false);
    });

    test("serveur OK : suppression serveur puis locale", async () => {
        const order = [];
        const subscription = { endpoint: "https://push/x", unsubscribe: async () => { order.push("local"); } };
        await unsubscribePush({
            getSubscription: async () => subscription,
            send: async (action, body) => { order.push(`${action}:${body.endpoint}`); },
        });
        assert.deepEqual(order, ["unsubscribe:https://push/x", "local"]);
    });
});
