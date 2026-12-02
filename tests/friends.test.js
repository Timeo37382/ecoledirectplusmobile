/**
 * Tests du serveur des amis (api/friends.js).
 *
 *   node --test tests/
 *
 * Aucun appel reseau reel : faux EcoleDirecte (timeline) et fausse base
 * Upstash en memoire.
 */

import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

import friendsHandler, { cleanScore, normalizeCode, sanitizeSnapshot, scoreDuel, subjectKey, syncFriendFromRaw, testsFromHomeworks, validDisplayName } from "../api/friends.js";

const REDIS_URL = "https://fake-redis.test";
const realFetch = globalThis.fetch;
const savedEnv = { ...process.env };

function makeRedis() {
    const data = new Map();
    const sets = new Map();
    const set = (key) => { if (!sets.has(key)) sets.set(key, new Set()); return sets.get(key); };
    return {
        dump: () => [...data, ...[...sets].map(([key, value]) => [key, [...value].join(",")])],
        run([cmd, ...args]) {
            switch (cmd) {
                case "GET": return data.get(args[0]) ?? null;
                case "SET":
                    if (args.includes("NX") && data.has(args[0])) return null;
                    data.set(args[0], args[1]);
                    return "OK";
                case "DEL": args.forEach((key) => { data.delete(key); sets.delete(key); }); return args.length;
                case "INCR": { const next = Number(data.get(args[0]) ?? 0) + 1; data.set(args[0], String(next)); return next; }
                case "EXPIRE": return 1;
                case "SADD": args.slice(1).forEach((value) => set(args[0]).add(value)); return 1;
                case "SREM": sets.get(args[0])?.delete(args[1]); return 1;
                case "SMEMBERS": return [...(sets.get(args[0]) ?? [])];
                case "SISMEMBER": return sets.get(args[0])?.has(args[1]) ? 1 : 0;
                case "SCARD": return sets.get(args[0])?.size ?? 0;
                default: throw new Error(`commande inattendue ${cmd}`);
            }
        },
    };
}

let redis;
const OWNERS = { "1001": "token-a", "1002": "token-b" };

beforeEach(() => {
    redis = makeRedis();
    process.env.UPSTASH_REDIS_REST_URL = REDIS_URL;
    process.env.UPSTASH_REDIS_REST_TOKEN = "test-redis-token";
    globalThis.fetch = async (url, init = {}) => {
        const href = String(url);
        if (href.startsWith(REDIS_URL)) {
            return new Response(JSON.stringify({ result: redis.run(JSON.parse(init.body)) }), { status: 200 });
        }
        const match = href.match(/eleves\/(\d+)\/timeline\.awp/);
        if (match) {
            const ok = OWNERS[match[1]] && init.headers["X-Token"] === OWNERS[match[1]];
            return new Response(JSON.stringify(ok ? { code: 200, token: init.headers["X-Token"] } : { code: 525 }), { status: 200 });
        }
        throw new Error(`appel reseau inattendu : ${href}`);
    };
});

afterEach(() => {
    globalThis.fetch = realFetch;
    process.env = { ...savedEnv };
});

async function call(action, { method = "POST", body, headers = {}, query = {} } = {}) {
    const req = {
        method,
        query: { action, ...query },
        headers: { origin: "https://ecoledirectplusmobile.vercel.app", host: "ecoledirectplusmobile.vercel.app", ...headers },
        // Vercel fournit toujours un corps (vide = {}) pour un POST JSON.
        body: body ?? (method === "POST" ? {} : undefined),
    };
    const res = {
        statusCode: 200,
        headers: {},
        payload: null,
        setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
        status(code) { this.statusCode = code; return this; },
        json(value) { this.payload = value; return this; },
    };
    await friendsHandler(req, res);
    return res;
}

async function register(accountId, name) {
    const res = await call("register", { headers: { "x-token": OWNERS[accountId] }, body: { accountId, displayName: name } });
    assert.equal(res.statusCode, 200, JSON.stringify(res.payload));
    return res.payload;
}

describe("amis : formats", () => {
    test("nom affiche : Prénom N. seulement", () => {
        assert.equal(validDisplayName("Timéo C."), true);
        assert.equal(validDisplayName("Jean-Paul É."), true);
        assert.equal(validDisplayName("Timéo COUSSEGAL"), false);
        assert.equal(validDisplayName("<b>x</b> Y."), false);
    });

    test("code : formats acceptes, lien d'invitation", () => {
        assert.equal(normalizeCode("abcd-2345"), "ABCD2345");
        assert.equal(normalizeCode("https://x.app/app/friends?ami=ABCD-2345"), "ABCD2345");
        assert.equal(normalizeCode("ABCD-0000"), null); // 0 exclu de l'alphabet
        assert.equal(normalizeCode("ABC"), null);
    });
});

describe("amis : serveur", () => {
    test("inscription refusee sans session EcoleDirecte valide", async () => {
        const res = await call("register", { headers: { "x-token": "faux" }, body: { accountId: "1001", displayName: "Tim C." } });
        assert.equal(res.statusCode, 403);
    });

    test("nom refuse s'il n'est pas au format Prénom N.", async () => {
        const res = await call("register", { headers: { "x-token": OWNERS["1001"] }, body: { accountId: "1001", displayName: "Tim COUSSEGAL" } });
        assert.equal(res.statusCode, 400);
    });

    test("origine etrangere refusee", async () => {
        const res = await call("me", { method: "GET", headers: { origin: "https://evil.example" } });
        assert.equal(res.statusCode, 403);
    });

    test("sans cle de session : 401", async () => {
        const res = await call("me", { method: "GET" });
        assert.equal(res.statusCode, 401);
    });

    test("parcours complet : demande, acceptation, retrait", async () => {
        const a = await register("1001", "Tim C.");
        const b = await register("1002", "Léa M.");
        assert.match(a.profile.code, /^[A-Z2-9]{8}$/);
        assert.deepEqual(a.profile.share, { timetable: true, grades: false });

        // propre code refuse, code inconnu refuse
        assert.equal((await call("request", { headers: { "x-edp-friends": a.session }, body: { code: a.profile.code } })).statusCode, 400);
        assert.equal((await call("request", { headers: { "x-edp-friends": a.session }, body: { code: "ZZZZ-ZZZZ" } })).statusCode, 404);

        // B demande A avec un lien
        const asked = await call("request", { headers: { "x-edp-friends": b.session }, body: { code: `https://x/app/friends?ami=${a.profile.code}` } });
        assert.equal(asked.payload.status, "requested");
        assert.deepEqual(asked.payload.outgoing.map((p) => p.name), ["Tim C."]);

        const seen = await call("me", { method: "GET", headers: { "x-edp-friends": a.session } });
        assert.deepEqual(seen.payload.incoming.map((p) => p.name), ["Léa M."]);
        // seul le nom "Prénom N." est expose
        assert.deepEqual(Object.keys(seen.payload.incoming[0]).sort(), ["name", "points", "userId"]);

        const accepted = await call("respond", { headers: { "x-edp-friends": a.session }, body: { userId: seen.payload.incoming[0].userId, accept: true } });
        assert.deepEqual(accepted.payload.friends.map((p) => p.name), ["Léa M."]);
        assert.equal(accepted.payload.incoming.length, 0);
        const bSide = await call("me", { method: "GET", headers: { "x-edp-friends": b.session } });
        assert.deepEqual(bSide.payload.friends.map((p) => p.name), ["Tim C."]);
        assert.equal(bSide.payload.outgoing.length, 0);

        // A retire B : plus amis des deux cotes
        await call("remove", { headers: { "x-edp-friends": a.session }, body: { userId: seen.payload.incoming[0].userId } });
        const after = await call("me", { method: "GET", headers: { "x-edp-friends": b.session } });
        assert.equal(after.payload.friends.length, 0);
    });

    test("accepter une demande qui n'existe pas : refuse", async () => {
        const a = await register("1001", "Tim C.");
        const b = await register("1002", "Léa M.");
        const res = await call("respond", { headers: { "x-edp-friends": a.session }, body: { userId: b.profile.userId, accept: true } });
        assert.equal(res.statusCode, 404);
    });

    test("nouveau code : l'ancien ne marche plus", async () => {
        const a = await register("1001", "Tim C.");
        const b = await register("1002", "Léa M.");
        const renewed = await call("new-code", { headers: { "x-edp-friends": a.session } });
        assert.notEqual(renewed.payload.profile.code, a.profile.code);
        const old = await call("request", { headers: { "x-edp-friends": b.session }, body: { code: a.profile.code } });
        assert.equal(old.statusCode, 404);
    });

    test("meme compte sur deux appareils : meme profil", async () => {
        const first = await register("1001", "Tim C.");
        const second = await register("1001", "Tim C.");
        assert.equal(second.profile.userId, first.profile.userId);
        assert.notEqual(second.session, first.session);
    });

    test("reglages de partage", async () => {
        const a = await register("1001", "Tim C.");
        const res = await call("settings", { headers: { "x-edp-friends": a.session }, body: { share: { timetable: false, grades: true } } });
        assert.deepEqual(res.payload.profile.share, { timetable: false, grades: true });
    });
});

describe("amis : partage", () => {
    const TIMETABLE = [
        { date: "2026-12-01", start: "08:00", end: "09:00", subject: "Maths", room: "B12", color: "#ff8800", teacher: "M. X" },
        { date: "2026-12-01", start: "09:00", end: "10:00", subject: "Anglais", room: "C3" },
    ];

    async function friendsPair() {
        const a = await register("1001", "Tim C.");
        const b = await register("1002", "Léa M.");
        await call("request", { headers: { "x-edp-friends": b.session }, body: { code: a.profile.code } });
        await call("respond", { headers: { "x-edp-friends": a.session }, body: { userId: b.profile.userId, accept: true } });
        return { a, b };
    }

    test("nettoyage : champs inattendus retires, valeurs bornees", () => {
        const clean = sanitizeSnapshot({
            timetable: [...TIMETABLE, { date: "hier", start: "8h", end: "9h", subject: "x" }],
            homework: [{ date: "2026-12-02", subject: "<b>SVT</b>", test: true, content: "secret" }],
            grades: { period: "Trimestre 1", general: "14,5", subjects: [{ name: "Maths", average: 25, grades: [1, 2] }] },
            password: "non",
        });
        assert.equal(clean.timetable.length, 2);
        assert.equal(clean.timetable[0].teacher, undefined);
        assert.equal(clean.homework, undefined);
        // ancien format (une periode) accepte et converti
        assert.equal(clean.grades.periods[0].general, 14.5);
        assert.equal(clean.grades.periods[0].subjects[0].average, null);
        assert.equal(clean.grades.periods[0].subjects[0].grades, undefined);

        const detailed = sanitizeSnapshot({ grades: { current: 9, periods: [
            { name: "T1", general: 12, classGeneral: "11,2", subjects: [{ name: "Maths", average: 15, classAverage: 11, min: 4, max: 19, count: 6, coef: 3, grades: [15] }] },
            { name: "T2", general: null, subjects: [] },
        ] } });
        assert.equal(detailed.grades.current, 1);
        assert.equal(detailed.grades.periods[0].classGeneral, 11.2);
        assert.deepEqual(detailed.grades.periods[0].subjects[0], { name: "Maths", average: 15, classAverage: 11, min: 4, max: 19, count: 6, coef: 3 });
        assert.equal(clean.password, undefined);
    });

    test("un ami voit tous les cours, ceux en commun marques", async () => {
        const { a, b } = await friendsPair();
        await call("publish", { headers: { "x-edp-friends": a.session }, body: { timetable: TIMETABLE, grades: { period: "T1", general: 15, subjects: [] } } });

        // B n'a pas encore publie son emploi du temps : tout, rien de marque
        const before = await call("friend", { method: "GET", headers: { "x-edp-friends": b.session }, query: { userId: a.profile.userId } });
        assert.equal(before.payload.timetable.data.length, 2);
        assert.equal(before.payload.timetable.data.some((course) => course.common), false);

        await call("publish", { headers: { "x-edp-friends": b.session }, body: { timetable: [TIMETABLE[0]] } });
        const seen = await call("friend", { method: "GET", headers: { "x-edp-friends": b.session }, query: { userId: a.profile.userId } });
        assert.equal(seen.statusCode, 200, JSON.stringify(seen.payload));
        assert.equal(seen.payload.friend.name, "Tim C.");
        assert.deepEqual(seen.payload.timetable.data.map((course) => course.common === true), [true, false]);
        assert.equal(seen.payload.homework, undefined);
        // moyennes non partagees par defaut : ni stockees ni renvoyees
        assert.equal(seen.payload.grades, undefined);
    });

    test("arreter de partager efface la partie", async () => {
        const { a, b } = await friendsPair();
        await call("publish", { headers: { "x-edp-friends": a.session }, body: { timetable: TIMETABLE } });
        await call("settings", { headers: { "x-edp-friends": a.session }, body: { share: { timetable: false, grades: false } } });
        const seen = await call("friend", { method: "GET", headers: { "x-edp-friends": b.session }, query: { userId: a.profile.userId } });
        assert.equal(seen.payload.timetable, undefined);
        // reactiver ne fait pas revenir l'ancien apercu
        await call("settings", { headers: { "x-edp-friends": a.session }, body: { share: { timetable: true, grades: false } } });
        const again = await call("friend", { method: "GET", headers: { "x-edp-friends": b.session }, query: { userId: a.profile.userId } });
        assert.equal(again.payload.timetable, undefined);
    });

    test("matieres comparees sans accents ni ponctuation", () => {
        assert.equal(subjectKey("Physique-Chimie"), subjectKey("PHYSIQUE CHIMIE"));
        assert.equal(subjectKey("Éducation musicale"), subjectKey("EDUCATION MUSICALE."));
        assert.notEqual(subjectKey("Maths"), subjectKey("SVT"));
    });

    test("appareil pour les notifications : refuse s'il n'est pas abonne", async () => {
        const a = await register("1001", "Tim C.");
        const res = await call("device", { headers: { "x-edp-friends": a.session }, body: { endpoint: "https://push.example/abc" } });
        assert.equal(res.statusCode, 404);
    });

    test("moyennes de tous mes amis : seulement ceux qui les partagent", async () => {
        const { a, b } = await friendsPair();
        const grades = { periods: [{ name: "T1", general: 14, subjects: [{ name: "Maths", average: 15 }] }], current: 0 };
        await call("settings", { headers: { "x-edp-friends": a.session }, body: { share: { timetable: true, grades: true } } });
        await call("publish", { headers: { "x-edp-friends": a.session }, body: { grades } });
        const seen = await call("friends-grades", { method: "GET", headers: { "x-edp-friends": b.session } });
        assert.deepEqual(seen.payload.friends.map((f) => [f.name, f.grades.periods[0].subjects[0].average]), [["Tim C.", 15]]);
        // A arrete de partager : plus rien
        await call("settings", { headers: { "x-edp-friends": a.session }, body: { share: { timetable: true, grades: false } } });
        const after = await call("friends-grades", { method: "GET", headers: { "x-edp-friends": b.session } });
        assert.equal(after.payload.friends.length, 0);
    });

    test("un inconnu ne peut pas lire l'apercu", async () => {
        const a = await register("1001", "Tim C.");
        const b = await register("1002", "Léa M.");
        await call("publish", { headers: { "x-edp-friends": a.session }, body: { timetable: TIMETABLE } });
        const res = await call("friend", { method: "GET", headers: { "x-edp-friends": b.session }, query: { userId: a.profile.userId } });
        assert.equal(res.statusCode, 404);
        assert.equal(res.payload.timetable, undefined);
    });
});

describe("amis : duels", () => {
    const inDays = (days) => {
        const date = new Date();
        date.setUTCDate(date.getUTCDate() + days);
        return date.toISOString().slice(0, 10);
    };

    async function trio() {
        const a = await register("1001", "Tim C.");
        const b = await register("1002", "Léa M.");
        OWNERS["1003"] = "token-c";
        const c = await register("1003", "Hugo B.");
        for (const other of [b, c]) {
            await call("request", { headers: { "x-edp-friends": other.session }, body: { code: a.profile.code } });
            await call("respond", { headers: { "x-edp-friends": a.session }, body: { userId: other.profile.userId, accept: true } });
        }
        // controles a venir : tous ont Maths (J0) et SVT (J3, J5) ; seul A a l'Anglais
        const tests = [
            { date: inDays(0), subject: "Maths", subjectCode: "MATHS" },
            { date: inDays(3), subject: "SVT", subjectCode: "SVT" },
            { date: inDays(5), subject: "SVT", subjectCode: "SVT" },
        ];
        await call("publish", { headers: { "x-edp-friends": a.session }, body: { tests: [...tests, { date: inDays(4), subject: "Anglais", subjectCode: "AGL" }] } });
        await call("publish", { headers: { "x-edp-friends": b.session }, body: { tests } });
        await call("publish", { headers: { "x-edp-friends": c.session }, body: { tests: [tests[0], { date: inDays(3), subject: "S.V.T.", subjectCode: "" }] } });
        return { a, b, c };
    }

    test("controles en commun : seulement ceux que tous ont", async () => {
        const { a, b, c } = await trio();
        const withB = await call("duel-tests", { headers: { "x-edp-friends": a.session }, body: { friends: [b.profile.userId] } });
        assert.deepEqual(withB.payload.tests.map((t) => t.subject), ["Maths", "SVT", "SVT"]);
        const withBoth = await call("duel-tests", { headers: { "x-edp-friends": a.session }, body: { friends: [b.profile.userId, c.profile.userId] } });
        assert.deepEqual(withBoth.payload.tests.map((t) => `${t.subject}@${t.date}`), [`Maths@${inDays(0)}`, `SVT@${inDays(3)}`]);
        // le controle d'anglais (seul A l'a) : duel refuse
        const refused = await call("duel-create", { headers: { "x-edp-friends": a.session }, body: { subject: "Anglais", subjectCode: "AGL", date: inDays(4), estimate: 12, friends: [b.profile.userId] } });
        assert.equal(refused.statusCode, 400);
        assert.match(refused.payload.message, /n'a pas ce contrôle/);
        // un ami qui n'a encore rien envoye
        OWNERS["1004"] = "token-d";
        const d = await register("1004", "Zoé R.");
        await call("request", { headers: { "x-edp-friends": d.session }, body: { code: a.profile.code } });
        await call("respond", { headers: { "x-edp-friends": a.session }, body: { userId: d.profile.userId, accept: true } });
        const unknown = await call("duel-tests", { headers: { "x-edp-friends": a.session }, body: { friends: [d.profile.userId] } });
        assert.deepEqual(unknown.payload.unknown, ["Zoé R."]);
        assert.equal(unknown.payload.tests.length, 0);
        // les controles ne sont jamais montres aux amis
        const seen = await call("friend", { method: "GET", headers: { "x-edp-friends": b.session }, query: { userId: a.profile.userId } });
        assert.equal(seen.payload.tests, undefined);
    });

    test("points : le plus proche gagne, bonus a la meilleure note, egalites partagees", () => {
        const result = scoreDuel({
            a: { status: "accepted", estimate: 14, grade: 15 },
            b: { status: "accepted", estimate: 12, grade: 12.5 },
            c: { status: "accepted", estimate: 18, grade: 15 },
            d: { status: "declined", estimate: null, grade: null },
        });
        assert.deepEqual(result.closest, ["b"]);
        assert.deepEqual(result.best.sort(), ["a", "c"]);
        assert.deepEqual(result.points, { a: 5, b: 10, c: 5 });
        assert.equal(scoreDuel({ a: { status: "accepted", estimate: 10, grade: 10 } }), null);
        assert.equal(cleanScore("14,3"), 14.25);
        assert.equal(cleanScore(21), null);
    });

    test("parcours complet : defi, acceptation, notes, points", async () => {
        const { a, b, c } = await trio();
        const created = await call("duel-create", { headers: { "x-edp-friends": a.session }, body: { subject: "Maths", subjectCode: "MATHS", date: inDays(0), estimate: 14, friends: [b.profile.userId, c.profile.userId] } });
        assert.equal(created.statusCode, 200, JSON.stringify(created.payload));
        const id = created.payload.duel.id;

        // B accepte (estime 12), C refuse
        assert.equal((await call("duel-respond", { headers: { "x-edp-friends": b.session }, body: { id, accept: true, estimate: 12 } })).statusCode, 200);
        await call("duel-respond", { headers: { "x-edp-friends": c.session }, body: { id, accept: false } });

        // notes : A 15 (ecart 1), B 12.5 (ecart 0.5) -> B plus proche, A meilleure note
        await call("duel-report", { headers: { "x-edp-friends": a.session }, body: { id, grade: 15 } });
        // note de A pas encore visible pour B
        const during = await call("duels", { method: "GET", headers: { "x-edp-friends": b.session } });
        assert.equal(during.payload.duels[0].players.find((p) => p.name === "Tim C.").grade, "hidden");
        const done = await call("duel-report", { headers: { "x-edp-friends": b.session }, body: { id, grade: 12.5 } });
        assert.equal(done.payload.duel.status, "done");

        const listA = await call("duels", { method: "GET", headers: { "x-edp-friends": a.session } });
        const listB = await call("duels", { method: "GET", headers: { "x-edp-friends": b.session } });
        assert.equal(listA.payload.points, 5);
        assert.equal(listB.payload.points, 10);
        assert.equal(listB.payload.duels[0].players.find((p) => p.name === "Tim C.").grade, 15);
    });

    test("refus de tous : duel annule ; seuls des amis ; 5 amis au plus", async () => {
        const { a, b } = await trio();
        const created = await call("duel-create", { headers: { "x-edp-friends": a.session }, body: { subject: "SVT", subjectCode: "SVT", date: inDays(3), estimate: 10, friends: [b.profile.userId] } });
        const id = created.payload.duel.id;
        const declined = await call("duel-respond", { headers: { "x-edp-friends": b.session }, body: { id, accept: false } });
        assert.equal(declined.payload.duel.status, "cancelled");

        const stranger = await call("duel-create", { headers: { "x-edp-friends": a.session }, body: { subject: "SVT", subjectCode: "SVT", date: inDays(3), estimate: 10, friends: ["inconnu12345"] } });
        assert.equal(stranger.statusCode, 400);
        const tooMany = await call("duel-create", { headers: { "x-edp-friends": a.session }, body: { subject: "SVT", subjectCode: "SVT", date: inDays(3), estimate: 10, friends: ["a1234567", "b1234567", "c1234567", "d1234567", "e1234567", "f1234567"] } });
        assert.equal(tooMany.statusCode, 400);
        const past = await call("duel-create", { headers: { "x-edp-friends": a.session }, body: { subject: "SVT", subjectCode: "SVT", date: inDays(-2), estimate: 10, friends: [b.profile.userId] } });
        assert.equal(past.statusCode, 400);
    });

    test("automatique (serveur des notifications) : controles et notes sans ouvrir l'appli", async () => {
        const { a, b } = await trio();
        // duel sur un controle passe (aujourd'hui), notes arrivees sur EcoleDirecte
        const created = await call("duel-create", { headers: { "x-edp-friends": a.session }, body: { subject: "Maths", subjectCode: "MATHS", date: inDays(0), estimate: 14, friends: [b.profile.userId] } });
        const id = created.payload.duel.id;
        await call("duel-respond", { headers: { "x-edp-friends": b.session }, body: { id, accept: true, estimate: 11 } });
        // cahier de texte brut d'EcoleDirecte : un controle de physique dans 2 jours
        const homeworks = { [inDays(2)]: [{ matiere: "PHYSIQUE-CHIMIE", codeMatiere: "PHYCH", interrogation: true }, { matiere: "FRANCAIS", codeMatiere: "FRANC", interrogation: false }] };
        assert.deepEqual(testsFromHomeworks(homeworks), [{ date: inDays(2), subject: "PHYSIQUE-CHIMIE", subjectCode: "PHYCH" }]);
        await syncFriendFromRaw("1001", { homeworks });
        await syncFriendFromRaw("1002", { homeworks });
        const common = await call("duel-tests", { headers: { "x-edp-friends": a.session }, body: { friends: [b.profile.userId] } });
        assert.deepEqual(common.payload.tests.map((t) => t.subject), ["PHYSIQUE-CHIMIE"]);

        await syncFriendFromRaw("1001", { grades: [{ codeMatiere: "MATHS", libelleMatiere: "MATHEMATIQUES", date: inDays(0), valeur: "7,5", noteSur: "10" }] });
        await syncFriendFromRaw("1002", { grades: [{ codeMatiere: "MATHS", libelleMatiere: "MATHEMATIQUES", date: inDays(-1), valeur: "11", noteSur: "20" }] });
        const list = await call("duels", { method: "GET", headers: { "x-edp-friends": b.session } });
        const duel = list.payload.duels.find((item) => item.id === id);
        assert.equal(duel.status, "done");
        assert.deepEqual(duel.players.map((p) => p.grade).sort(), [11, 15]);
        assert.equal(list.payload.points, 10); // B : estimation exacte
        // compte sans profil Amis : rien
        await syncFriendFromRaw("9999", { homeworks });
    });

    test("suppression du profil : plus rien sur le serveur, duels vides de ses donnees", async () => {
        const { a, b, c } = await trio();
        const duelOf = async (date, friends) => (await call("duel-create", { headers: { "x-edp-friends": a.session }, body: { subject: "SVT", subjectCode: "SVT", date, estimate: 13.25, friends } })).payload.duel.id;
        await duelOf(inDays(5), [b.profile.userId]);
        const second = await duelOf(inDays(3), [b.profile.userId, c.profile.userId]);
        await call("duel-respond", { headers: { "x-edp-friends": b.session }, body: { id: second, accept: true, estimate: 9 } });
        const other = await register("1001", "Tim C."); // deuxieme appareil

        // mauvais compte : rien n'est efface
        assert.equal((await call("delete", { headers: { "x-edp-friends": a.session }, body: { accountId: "1002" } })).statusCode, 400);
        assert.equal((await call("me", { method: "GET", headers: { "x-edp-friends": a.session } })).statusCode, 200);

        const deleted = await call("delete", { headers: { "x-edp-friends": a.session }, body: { accountId: "1001" } });
        assert.equal(deleted.statusCode, 200);
        assert.equal((await call("me", { method: "GET", headers: { "x-edp-friends": a.session } })).statusCode, 401);
        assert.equal((await call("me", { method: "GET", headers: { "x-edp-friends": other.session } })).statusCode, 401);
        const left = redis.dump();
        // seul son numero aleatoire reste, dans les duels des autres (hors compteurs anti-abus)
        assert.deepEqual(left.filter(([key, value]) => !key.includes(":rl:") && !key.includes(":duel:") && (key + value).includes(a.profile.userId)), []);
        assert.equal(left.some(([, value]) => /Tim C\.|13\.25/.test(String(value))), false);

        const list = (await call("duels", { method: "GET", headers: { "x-edp-friends": b.session } })).payload.duels;
        assert.deepEqual(list.map((duel) => duel.status).sort(), ["cancelled", "open"]);
        assert.ok(list.every((duel) => duel.players.some((player) => player.name === "Ancien ami" && player.estimate === null)));
        // se reinscrire donne un profil neuf
        assert.notEqual((await register("1001", "Tim C.")).profile.userId, a.profile.userId);
    });

    test("pas de note avant le controle", async () => {
        const { a, b } = await trio();
        const created = await call("duel-create", { headers: { "x-edp-friends": a.session }, body: { subject: "SVT", subjectCode: "SVT", date: inDays(5), estimate: 10, friends: [b.profile.userId] } });
        const early = await call("duel-report", { headers: { "x-edp-friends": a.session }, body: { id: created.payload.duel.id, grade: 12 } });
        assert.equal(early.statusCode, 409);
    });
});
