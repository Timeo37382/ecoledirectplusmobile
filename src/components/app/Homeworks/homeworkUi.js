import { subjectKey } from "../../../utils/subjectColors";

/* Outils d'affichage communs au cahier de texte (telephone et ordinateur). */

const COLORS_PREFIX = "edp-subject-colors-";

/** Couleurs personnalisees des matieres (choisies dans l'emploi du temps). */
export function readSubjectColors(accountId) {
    try {
        return JSON.parse(localStorage.getItem(COLORS_PREFIX + accountId) ?? "null")?.colors ?? {};
    } catch {
        return {};
    }
}

/**
 * Couleur d'une matiere : celle choisie dans l'emploi du temps si elle existe,
 * sinon une teinte stable deduite du nom (meme matiere = meme couleur).
 */
export function subjectAccent(task, colors = {}) {
    const key = subjectKey({ codeMatiere: task?.subjectCode, subject: task?.subject });
    if (colors[key]) return colors[key];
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

/** Jour suivant (dir = 1) ou precedent (dir = -1) qui a des devoirs. */
export function adjacentHomeworkDate(homeworks, date, dir) {
    const dates = Object.keys(homeworks ?? {}).filter((day) => homeworks[day]?.length).sort();
    return dir > 0 ? dates.find((day) => day > date) : dates.reverse().find((day) => day < date);
}
