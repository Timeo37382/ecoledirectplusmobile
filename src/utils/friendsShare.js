import { friendsClient, hasFriendsSession } from "./friends";

/**
 * Amis : apercu de ce que l'on partage (serveur : api/friends.js, action
 * "publish"). L'appli l'envoie d'elle-meme, sans requete en plus a
 * EcoleDirecte pour les moyennes (deja chargees) et au plus une fois toutes
 * les 2 h pour l'emploi du temps et les devoirs (une semaine et demie).
 *
 * Contenu volontairement reduit : horaires, matiere, salle ; devoirs = jour,
 * matiere, controle ou non ; moyennes par matiere de la periode en cours.
 * Le serveur ignore de toute facon ce que l'on ne partage pas.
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

/** Devoirs rattaches aux cours (enrichTimetableWithHomework) -> [{ date, subject, test }] */
export function homeworkForFriends(courses) {
    const seen = new Set();
    const list = [];
    for (const course of courses ?? []) {
        const date = String(course?.start_date ?? "").slice(0, 10);
        for (const homework of course?.homeworkSummary ?? []) {
            const subject = String(homework?.matiere || course.matiere || "").trim();
            const key = `${date}|${subject}`;
            if (!date || !subject || seen.has(key)) continue;
            seen.add(key);
            list.push({ date, subject, test: apiBoolean(homework.interrogation) });
        }
    }
    return list.sort((a, b) => a.date.localeCompare(b.date));
}

/** Notes triees par EDP -> { period, general, subjects: [{ name, average }] } */
export function gradesForFriends(sortedGrades, activePeriod) {
    const period = sortedGrades?.[activePeriod] ?? Object.values(sortedGrades ?? {})[0];
    if (!period?.subjects) return null;
    const number = (value) => (typeof value === "number" && Number.isFinite(value) ? Math.round(value * 100) / 100 : null);
    return {
        period: String(period.name ?? ""),
        general: number(period.generalAverage),
        subjects: Object.values(period.subjects)
            .filter((subject) => !subject.isCategory && !String(subject.code ?? "").startsWith("category"))
            .map((subject) => ({ name: subject.name, average: number(subject.average) })),
    };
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
 * Emploi du temps + devoirs des ~2 semaines a venir. fetchTimetable : celle
 * d'App.jsx ({ startDate, endDate }).
 */
export async function shareTimetableWithFriends(account, session, fetchTimetable, { force = false } = {}) {
    if (!canShare(account)) return;
    const share = knownShare(account.id);
    if (share && !share.timetable && !share.homework) return;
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
    if (!share || share.timetable) await publish(account, session, "timetable", timetableForFriends(upcoming), force);
    if (!share || share.homework) await publish(account, session, "homework", homeworkForFriends(upcoming), force);
}

export async function shareGradesWithFriends(account, session, sortedGrades, activePeriod, { force = false } = {}) {
    if (!canShare(account)) return;
    const share = knownShare(account.id);
    if (!share?.grades) return;
    const grades = gradesForFriends(sortedGrades, activePeriod);
    if (grades) await publish(account, session, "grades", grades, force);
}
