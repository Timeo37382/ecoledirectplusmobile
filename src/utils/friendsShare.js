import { friendsClient, hasFriendsSession } from "./friends";
import { getPushSubscription, isServerPushActiveFor } from "./push";

/**
 * Amis : apercu de ce que l'on partage (serveur : api/friends.js, action
 * "publish"). L'appli l'envoie d'elle-meme, sans requete en plus a
 * EcoleDirecte pour les moyennes (deja chargees) et au plus une fois toutes
 * les 2 h pour l'emploi du temps (2 semaines).
 *
 * Contenu volontairement reduit : horaires, matiere, salle ; moyennes par
 * matiere de la periode en cours. Le serveur ignore de toute facon ce que
 * l'on ne partage pas, et ne montre a un ami que nos cours en commun.
 */

const TIMETABLE_EVERY_MS = 2 * 3600_000;
const SAME_CONTENT_EVERY_MS = 6 * 3600_000;
const LOOKAHEAD_DAYS = 13;

const lastKey = (accountId, part) => `edp-friends-pub-${accountId}-${part}`;

function isoDate(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function apiBoolean(value) {
    return value === true || value === 1 || value === "1" || value === "true";
}

function hashOf(value) {
    const text = JSON.stringify(value);
    let hash = 0;
    for (let index = 0; index < text.length; index++) hash = (hash * 31 + text.charCodeAt(index)) | 0;
    return String(hash);
}

function readLast(accountId, part) {
    try {
        return JSON.parse(localStorage.getItem(lastKey(accountId, part)) ?? "null");
    } catch {
        return null;
    }
}

/** Cours EcoleDirecte -> [{ date, start, end, subject, room, cancelled, color }] */
export function timetableForFriends(courses) {
    return (courses ?? []).flatMap((course) => {
        const start = String(course?.start_date ?? "").match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
        const end = String(course?.end_date ?? "").match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
        const subject = String(course?.matiere || course?.text || "").trim();
        if (!start || !end || !subject) return [];
        const color = String(course.color ?? "").trim();
        return [{
            date: start[1],
            start: start[2],
            end: end[2],
            subject,
            room: String(course.salle ?? "").trim(),
            cancelled: apiBoolean(course.isAnnule ?? course.annule),
            ...(/^#?[0-9a-f]{6}$/i.test(color) ? { color: color.startsWith("#") ? color : `#${color}` } : {}),
        }];
    }).sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`));
}

/**
 * Notes triees par EDP -> { periods: [{ name, general, classGeneral,
 * subjects: [{ name, average, classAverage, min, max, count, coef }] }], current }
 * Moyennes seulement : jamais les notes une par une.
 */
/**
 * Moyenne de classe, min et max TELS QUE PUBLIES par EcoleDirecte (reponse
 * brute des notes). EDP recalcule sinon une moyenne de classe a partir des
 * devoirs : un chiffre que l'etablissement ne publie pas, a ne pas partager.
 * { [codePeriode]: { classGeneral, subjects: { [code]: { classAverage, min, max } } } }
 */
export function publishedClassFigures(raw) {
    const settings = raw?.parametrage ?? {};
    const parse = (value, allowed) => {
        if (allowed === false) return null;
        const number = parseFloat(String(value ?? "").replace(",", "."));
        return Number.isFinite(number) && number >= 0 && number <= 20 ? Math.round(number * 100) / 100 : null;
    };
    const figures = {};
    for (const period of raw?.periodes ?? []) {
        if (!period?.codePeriode) continue;
        const subjects = {};
        for (const discipline of period.ensembleMatieres?.disciplines ?? []) {
            subjects[`${discipline.codeMatiere ?? ""}${discipline.codeSousMatiere ?? ""}`] = {
                classAverage: parse(discipline.moyenneClasse, settings.moyenneClasse),
                min: parse(discipline.moyenneMin, settings.moyenneMin),
                max: parse(discipline.moyenneMax, settings.moyenneMax),
            };
        }
        figures[period.codePeriode] = { classGeneral: parse(period.ensembleMatieres?.moyenneClasse, settings.moyenneClasse), subjects };
    }
    return figures;
}

export function gradesForFriends(sortedGrades, activePeriod, raw = null) {
    const entries = Object.entries(sortedGrades ?? {}).filter(([, period]) => period?.subjects);
    if (entries.length === 0) return null;
    const number = (value) => (typeof value === "number" && Number.isFinite(value) ? Math.round(value * 100) / 100 : null);
    const published = publishedClassFigures(raw);
    const periods = entries.map(([periodKey, period]) => ({
        name: String(period.name ?? ""),
        general: number(period.generalAverage),
        // Sans la reponse brute, on ne sait pas si c'est publie : rien.
        classGeneral: published[periodKey]?.classGeneral ?? null,
        subjects: Object.entries(period.subjects)
            .filter(([, subject]) => !subject.isCategory && !String(subject.code ?? "").startsWith("category"))
            .map(([code, subject]) => ({
                name: subject.name,
                average: number(subject.average),
                classAverage: published[periodKey]?.subjects?.[code]?.classAverage ?? null,
                min: published[periodKey]?.subjects?.[code]?.min ?? null,
                max: published[periodKey]?.subjects?.[code]?.max ?? null,
                count: Array.isArray(subject.grades) ? subject.grades.filter((grade) => grade?.isSignificant !== false).length : null,
                coef: number(subject.coef),
            })),
    }));
    const current = Math.max(0, entries.findIndex(([key]) => key === activePeriod));
    return { periods, current };
}

async function publish(account, session, part, data, force = false) {
    const last = readLast(account.id, part);
    const hash = hashOf(data);
    if (!force && last?.hash === hash && Date.now() - last.at < SAME_CONTENT_EVERY_MS) return;
    const result = await friendsClient(account, session).publish({ [part]: data });
    localStorage.setItem(lastKey(account.id, part), JSON.stringify({ hash, at: Date.now() }));
    if (result?.share) localStorage.setItem(`edp-friends-share-${account.id}`, JSON.stringify(result.share));
}

/** Partage choisi (dernier connu sur cet appareil). */
export function knownShare(accountId) {
    try {
        return JSON.parse(localStorage.getItem(`edp-friends-share-${accountId}`) ?? "null");
    } catch {
        return null;
    }
}

function canShare(account) {
    return account && account.firstName !== "Guest" && account.source !== "pronote" && hasFriendsSession(account.id);
}

/**
 * Emploi du temps des ~2 semaines a venir. fetchTimetable : celle d'App.jsx
 * ({ startDate, endDate }). Les cours en commun ne se voient que si les
 * deux amis partagent leur emploi du temps.
 */
/** Controles a venir rattaches aux cours (pour les duels). */
export function testsFromCourses(courses) {
    const seen = new Set();
    const tests = [];
    for (const course of courses ?? []) {
        const date = String(course?.start_date ?? "").slice(0, 10);
        for (const homework of course?.homeworkSummary ?? []) {
            if (!apiBoolean(homework?.interrogation)) continue;
            const subject = String(homework.matiere || course.matiere || "").trim();
            const key = `${date}|${subject}`;
            if (!date || !subject || seen.has(key)) continue;
            seen.add(key);
            tests.push({ date, subject, subjectCode: String(homework.codeMatiere || course.codeMatiere || "") });
        }
    }
    return tests;
}

export async function publishPart(account, session, part, data, force = false) {
    if (!canShare(account)) return;
    await publish(account, session, part, data, force);
}

export async function shareTimetableWithFriends(account, session, fetchTimetable, { force = false } = {}) {
    if (!canShare(account)) return;
    const last = readLast(account.id, "timetable-fetch");
    if (!force && last && Date.now() - last.at < TIMETABLE_EVERY_MS) return;
    localStorage.setItem(lastKey(account.id, "timetable-fetch"), JSON.stringify({ at: Date.now() }));

    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + LOOKAHEAD_DAYS);
    const courses = await fetchTimetable({ startDate: start, endDate: end });
    const today = isoDate(start);
    const upcoming = (courses ?? []).filter((course) => String(course?.start_date ?? "").slice(0, 10) >= today);
    if (knownShare(account.id)?.timetable !== false) {
        await publish(account, session, "timetable", timetableForFriends(upcoming), force);
    }
    // Controles a venir : jamais montres aux amis, servent aux duels.
    await publish(account, session, "tests", testsFromCourses(upcoming), force);
}

export async function shareGradesWithFriends(account, session, sortedGrades, activePeriod, { force = false, raw = null } = {}) {
    if (!canShare(account)) return;
    const share = knownShare(account.id);
    if (!share?.grades) return;
    const grades = gradesForFriends(sortedGrades, activePeriod, raw);
    if (grades) await publish(account, session, "grades", grades, force);
}

/**
 * Notifications des Amis (demande recue / acceptee) : envoyees aux appareils
 * deja abonnes aux notifications EDP de ce compte. Enregistre cet appareil
 * une fois (et de nouveau si son abonnement change).
 */
export async function registerFriendsDevice(account, session) {
    if (!canShare(account) || !(await isServerPushActiveFor(account.id))) return;
    const endpoint = (await getPushSubscription())?.endpoint;
    if (!endpoint) return;
    const storageKey = `edp-friends-device-${account.id}`;
    if (localStorage.getItem(storageKey) === endpoint) return;
    await friendsClient(account, session).device(endpoint);
    localStorage.setItem(storageKey, endpoint);
}
