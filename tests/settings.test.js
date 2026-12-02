/**
 * Tests de la synchronisation des reglages (api/prefs.js, action settings).
 * Aucun appel reseau reel : faux EcoleDirecte et fausse base en memoire.
 */

import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

import prefsHandler, { sanitizeSettings } from "../api/prefs.js";

const REDIS_URL = "https://fake-redis.test";
const realFetch = globalThis.fetch;
const savedEnv = { ...process.env };
const OWNERS = { "1001": "token-a", "1002": "token-b" };
let data;
let verifications;

beforeEach(() => {
    data = new Map();
    verifications = 0;
    process.env.UPSTASH_REDIS_REST_URL = REDIS_URL;
    process.env.UPSTASH_REDIS_REST_TOKEN = "test-redis-token";
    process.env.PUSH_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
    globalThis.fetch = async (url, init = {}) => {
        const href = String(url);
        if (href.startsWith(REDIS_URL)) {
            const [cmd, ...args] = JSON.parse(init.body);
            let result = 1;
            if (cmd === "GET") result = data.get(args[0]) ?? null;
            else if (cmd === "SET") data.set(args[0], args[1]);
            else if (cmd === "INCR") { result = Number(data.get(args[0]) ?? 0) + 1; data.set(args[0], String(result)); }
            return new Response(JSON.stringify({ result }), { status: 200 });
        }
        const match = href.match(/eleves\/(\d+)\/timeline\.awp/);
        if (match) {
            verifications++;
            const ok = OWNERS[match[1]] === init.headers["X-Token"];
            return new Response(JSON.stringify(ok ? { code: 200, token: "token-renouvele" } : { code: 525 }), { status: 200 });
        }
        throw new Error(`appel reseau inattendu : ${href}`);
    };
});

afterEach(() => {
    globalThis.fetch = realFetch;
    process.env = { ...savedEnv };
});

async function call(account, headers, body = {}, method = "POST") {
    const res = {
        statusCode: 200, headers: {}, payload: null,
        setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
        status(code) { this.statusCode = code; return this; },
        json(value) { this.payload = value; return this; },
    };
    await prefsHandler({ method, query: { action: "settings", account }, headers: { origin: "https://www.edpmobile.fr", host: "www.edpmobile.fr", ...headers }, body }, res);
    return res;
}

describe("reglages synchronises", () => {
    test("deux appareils : le deuxieme recoit le theme saisonnier coupe", async () => {
        const phone = await call("1001", { "x-token": "token-a" }, { changes: { isPeriodEventEnabled: false } });
        assert.equal(phone.statusCode, 200);
        assert.equal(phone.payload.token, "token-renouvele");
        const pc = await call("1001", { "x-token": "token-a" });
        assert.equal(pc.payload.settings.isPeriodEventEnabled, false);
        // Ensuite : la cle de l'appareil suffit, sans EcoleDirecte.
        const before = verifications;
        await call("1001", { "x-edp-prefs": pc.payload.key }, { changes: { isPeriodEventEnabled: true } });
        const again = await call("1001", { "x-edp-prefs": phone.payload.key });
        assert.equal(again.payload.settings.isPeriodEventEnabled, true);
        assert.equal(verifications, before);
    });

    test("les valeurs d'avant ne remplacent jamais celles du compte", async () => {
        await call("1001", { "x-token": "token-a" }, { seed: { displayTheme: "dark" } });
        const other = await call("1001", { "x-token": "token-a" }, { seed: { displayTheme: "light", lucioleFont: true } });
        assert.deepEqual(other.payload.settings, { displayTheme: "dark", lucioleFont: true });
    });

    test("sans preuve d'acces, ni lecture ni ecriture", async () => {
        const owner = await call("1001", { "x-token": "token-a" }, { changes: { displayTheme: "dark" } });
        assert.equal((await call("1001", {})).statusCode, 401);
        assert.equal((await call("1001", { "x-token": "token-b" })).statusCode, 403);
        assert.equal((await call("1002", { "x-edp-prefs": owner.payload.key })).statusCode, 401);
        assert.equal((await call("1001", { "x-edp-prefs": "fausse" })).statusCode, 401);
        assert.equal((await call("1001", { "x-edp-prefs": owner.payload.key }, {}, "GET")).statusCode, 405);
    });

    test("stockage chiffre, valeurs inconnues ou invalides ignorees", async () => {
        await call("1001", { "x-token": "token-a" }, { changes: { displayTheme: "dark", gradeScale: 500, notifyGrades: false } });
        const stored = [...data].find(([key]) => key.startsWith("edp:prefs-settings:"))[1];
        assert.equal(stored.includes("dark"), false);
        assert.deepEqual(sanitizeSettings({ displayTheme: "rose", gradeScale: 40, lucioleFont: "oui", x: 1 }), { gradeScale: 40 });
        assert.deepEqual(sanitizeSettings(null), {});
    });
});
