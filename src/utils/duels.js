import { friendsClient, hasFriendsSession } from "./friends";
import { publishPart } from "./friendsShare";

/**
 * Duels de pronostics (serveur : api/friends.js). Chacun estime sa note d'un
 * controle ; quand la note arrive sur EcoleDirecte, l'appli l'envoie toute
 * seule (reportDuelGrades). Points virtuels uniquement.
 */

const REPORT_EVERY_MS = 20 * 60_000;

const normalize = (text) => String(text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

function dayDistance(a, b) {
    return Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000;
}

/** Note du controle (sur 20) parmi les notes EcoleDirecte, ou null. */
export function findDuelGrade(notes, duel) {
    const code = String(duel.subjectCode ?? "").toUpperCase();
    const subject = normalize(duel.subject);
    const candidates = (notes ?? []).flatMap((note) => {
        const sameSubject = (code && String(note?.codeMatiere ?? "").toUpperCase() === code)
            || (subject && normalize(note?.libelleMatiere) === subject);
        const date = String(note?.date ?? "").slice(0, 10);
        if (!sameSubject || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
        const distance = dayDistance(date, duel.date);
        if (distance > 3) return [];
        const value = parseFloat(String(note.valeur ?? "").replace(",", "."));
        const scale = parseFloat(String(note.noteSur ?? "20").replace(",", ".")) || 20;
        if (!Number.isFinite(value) || value < 0 || value > scale) return [];
        return [{ grade: Math.round((value / scale) * 20 * 4) / 4, distance }];
    });
    candidates.sort((a, b) => a.distance - b.distance);
    return candidates[0]?.grade ?? null;
}

/** Contrôles à venir (60 jours) du cahier de texte trie par EDP (sortedHomeworks). */
export function upcomingTests(sortedHomeworks) {
    const today = new Date();
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const seen = new Set();
    const tests = [];
    for (const [date, tasks] of Object.entries(sortedHomeworks ?? {})) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < todayIso || dayDistance(date, todayIso) > 60) continue;
        for (const task of tasks ?? []) {
            if (!task?.isInterrogation) continue;
            const key = `${date}|${task.subjectCode}`;
            if (seen.has(key)) continue;
            seen.add(key);
            tests.push({ date, subject: task.subject ?? "Contrôle", subjectCode: task.subjectCode ?? "" });
        }
    }
    return tests.sort((a, b) => a.date.localeCompare(b.date));
}

/** Mes controles a venir (cahier de texte) : envoyes pour trouver ceux en commun. */
export async function shareUpcomingTests(account, session, sortedHomeworks) {
    const tests = upcomingTests(sortedHomeworks);
    await publishPart(account, session, "tests", tests);
}

/** Envoie mes notes des duels en attente (au plus toutes les 20 min). */
export async function reportDuelGrades(account, session, notes, { force = false } = {}) {
    if (!account || account.firstName === "Guest" || account.source === "pronote" || !hasFriendsSession(account.id) || !Array.isArray(notes)) return;
    const lastKey = `edp-duels-report-${account.id}`;
    const last = Number(localStorage.getItem(lastKey) ?? 0);
    if (!force && Date.now() - last < REPORT_EVERY_MS) return;
    localStorage.setItem(lastKey, String(Date.now()));
    const client = friendsClient(account, session);
    const { duels } = await client.duels();
    for (const duel of duels ?? []) {
        const me = duel.players.find((player) => player.me);
        if (duel.status !== "open" || me?.status !== "accepted" || me.grade !== null) continue;
        const grade = findDuelGrade(notes, duel);
        if (grade !== null) await client.duelReport(duel.id, grade).catch(() => {});
    }
}
