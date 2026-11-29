import { readDefaultSubjectColors, subjectKey } from "../../../utils/subjectColors";

/* Outils d'affichage communs au cahier de texte (telephone et ordinateur). */

const COLORS_PREFIX = "edp-subject-colors-";

/**
 * Couleurs des matieres : celles de l'emploi du temps (EcoleDirecte), puis
 * par-dessus celles choisies par l'eleve dans l'emploi du temps.
 */
export function readSubjectColors(accountId) {
    let custom = {};
    try {
        custom = JSON.parse(localStorage.getItem(COLORS_PREFIX + accountId) ?? "null")?.colors ?? {};
    } catch {
        custom = {};
    }
    return { ...readDefaultSubjectColors(accountId), ...custom };
}

/**
 * Couleur d'une matiere : celle choisie dans l'emploi du temps si elle existe,
 * sinon une teinte stable deduite du nom (meme matiere = meme couleur).
 */
export function subjectAccent(task, colors = {}) {
    const key = subjectKey({ codeMatiere: task?.subjectCode, subject: task?.subject });
    if (colors[key]) return colors[key];
    // Meme matiere sous un autre code (ex. notes) : par le nom.
    const nameKey = String(task?.subject ?? "").trim().toUpperCase();
    if (nameKey && colors[nameKey]) return colors[nameKey];
    let hue = 0;
    for (const char of key || "?") hue = (hue * 31 + char.charCodeAt(0)) % 360;
    return `hsl(${hue} 62% 62%)`;
}

/** Devoirs faits / a faire d'une journee (hors contenus de seance). */
export function dayProgress(items = []) {
    const tasks = items.filter((item) => item.type === "task");
    return { done: tasks.filter((task) => task.isDone).length, total: tasks.length };
}


/**
 * Jour a afficher en arrivant : le plus proche dans le futur qui a des
 * devoirs (sinon aujourd'hui s'il en a, sinon aujourd'hui).
 */
export function firstUpcomingHomeworkDate(homeworks, today) {
    const dates = Object.keys(homeworks ?? {}).filter((date) => homeworks[date]?.length).sort();
    return dates.find((date) => date > today) ?? dates.find((date) => date >= today) ?? today;
}

/**
 * Jour de classe suivant (dir = 1) ou precedent (dir = -1), avec ou sans
 * devoirs. Samedi et dimanche sont sautes, sauf s'ils ont des devoirs.
 */
export function adjacentSchoolDate(homeworks, date, dir) {
    const [year, month, day] = date.split("-").map(Number);
    for (let step = 1; step <= 7; step++) {
        const next = new Date(year, month - 1, day + dir * step, 12);
        const iso = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`;
        const weekend = next.getDay() === 0 || next.getDay() === 6;
        if (!weekend || homeworks?.[iso]?.length) return iso;
    }
    return undefined;
}
