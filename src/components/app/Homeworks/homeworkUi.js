import { useEffect, useState } from "react";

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

/* Filtre "A faire seulement" : memorise et partage entre les vues. */
const ONLY_TODO_KEY = "edp-homeworks-only-todo";
const ONLY_TODO_EVENT = "edp-homeworks-only-todo-change";

export function useOnlyTodo() {
    const [onlyTodo, setOnlyTodoState] = useState(() => localStorage.getItem(ONLY_TODO_KEY) === "1");

    useEffect(() => {
        const sync = () => setOnlyTodoState(localStorage.getItem(ONLY_TODO_KEY) === "1");
        window.addEventListener(ONLY_TODO_EVENT, sync);
        return () => window.removeEventListener(ONLY_TODO_EVENT, sync);
    }, []);

    const setOnlyTodo = (value) => {
        localStorage.setItem(ONLY_TODO_KEY, value ? "1" : "0");
        window.dispatchEvent(new Event(ONLY_TODO_EVENT));
    };

    return [onlyTodo, setOnlyTodo];
}
