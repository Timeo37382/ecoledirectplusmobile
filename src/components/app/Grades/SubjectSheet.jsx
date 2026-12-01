import { useContext, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";

import { AppContext } from "../../../App";
import { decodeBase64 } from "../../../utils/utils";
import Grade from "./Grade";
import SubjectFriends from "./SubjectFriends";

/**
 * Fenetre d'une matiere (toucher son nom dans les Notes, ancre #<id>) :
 *   - moyenne de l'eleve et de la classe, plus basse / plus haute moyenne de
 *     la classe, coefficient, rang ;
 *   - courbe de la moyenne de la matiere, recalculee note apres note (notes
 *     reelles et significatives, ponderees par leur coefficient) ;
 *   - liste des notes, de la plus recente a la plus ancienne ;
 *   - professeurs et appreciations s'il y en a.
 */

function toNumber(value) {
    const number = typeof value === "number" ? value : parseFloat(String(value ?? "").replace(",", "."));
    return Number.isFinite(number) ? number : null;
}

function onScale(value, scale) {
    return (value * scale / 20).toFixed(2).replace(".", ",");
}

/** Moyenne (sur 20) apres chaque note, dans l'ordre chronologique. */
function averageSteps(grades) {
    const steps = [];
    let sum = 0;
    let weights = 0;
    [...grades]
        .filter((grade) => grade.isReal !== false && grade.isSignificant !== false)
        .sort((a, b) => new Date(a.date) - new Date(b.date))
        .forEach((grade) => {
            const value = toNumber(grade.value);
            const gradeScale = toNumber(grade.scale) || 20;
            const coef = toNumber(grade.coef) ?? 1;
            if (value === null || coef <= 0) return;
            sum += (value / gradeScale) * 20 * coef;
            weights += coef;
            steps.push({ average: sum / weights, date: new Date(grade.date), grade });
        });
    return steps;
}

function SubjectChart({ steps, classAverage, scale }) {
    if (steps.length < 2) {
        return <p className="mgr-chart-empty">La courbe apparaîtra à partir de la 2ᵉ note.</p>;
    }
    const points = steps.map((step) => step.average);
    const classValue = toNumber(classAverage);
    const values = classValue !== null ? [...points, classValue] : points;
    const min = Math.max(0, Math.floor(Math.min(...values) - 1));
    const max = Math.min(20, Math.ceil(Math.max(...values) + 1));
    const width = 300;
    const height = 120;
    const pad = 8;
    const x = (index) => pad + (index / (points.length - 1)) * (width - 2 * pad);
    const y = (value) => pad + (1 - (value - min) / ((max - min) || 1)) * (height - 2 * pad);
    const line = points.map((value, index) => `${index ? "L" : "M"}${x(index).toFixed(1)} ${y(value).toFixed(1)}`).join(" ");
    const area = `${line} L${x(points.length - 1).toFixed(1)} ${height - pad} L${x(0).toFixed(1)} ${height - pad} Z`;
    const formatDate = (date) => date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

    return (
        <div className="mgr-chart mgr-subject-chart">
            <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label="Évolution de la moyenne de la matière">
                <defs>
                    <linearGradient id="mgr-subject-fill" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="var(--subject-color)" stopOpacity=".45" />
                        <stop offset="100%" stopColor="var(--subject-color)" stopOpacity="0" />
                    </linearGradient>
                </defs>
                {classValue !== null && (
                    <line className="mgr-chart-class" x1={pad} x2={width - pad} y1={y(classValue)} y2={y(classValue)} />
                )}
                <path className="mgr-chart-area" d={area} fill="url(#mgr-subject-fill)" />
                <path className="mgr-chart-line mgr-subject-line" d={line} pathLength="1" />
                {points.map((value, index) => (
                    <circle key={index} className="mgr-chart-dot mgr-subject-dot" cx={x(index)} cy={y(value)} r={index === points.length - 1 ? 4 : 2.5} style={{ "--dot-order": index }} />
                ))}
            </svg>
            <div className="mgr-chart-scale">
                <span>{Math.round(max * scale / 20)}</span>
                <span>{Math.round(min * scale / 20)}</span>
            </div>
            <div className="mgr-subject-chart-dates">
                <span>{formatDate(steps[0].date)}</span>
                <span>{formatDate(steps[steps.length - 1].date)}</span>
            </div>
            <div className="mgr-chart-legend">
                <span className="mine">Ta moyenne</span>
                {classValue !== null && <span className="class">Classe</span>}
            </div>
        </div>
    );
}

export default function SubjectSheet({ subject, scale, accent, periodName }) {
    const { useUserSettings } = useContext(AppContext);
    const settings = useUserSettings();
    const navigate = useNavigate();
    const [isClosing, setIsClosing] = useState(false);

    const steps = useMemo(() => averageSteps(subject.grades ?? []), [subject]);
    const realGrades = useMemo(
        () => [...(subject.grades ?? [])].filter((grade) => grade.isReal !== false).sort((a, b) => new Date(b.date) - new Date(a.date)),
        [subject],
    );

    const close = () => {
        setIsClosing(true);
        setTimeout(() => navigate("#", { replace: true }), 260);
    };

    useEffect(() => {
        const onKey = (event) => { if (event.key === "Escape") close(); };
        document.addEventListener("keydown", onKey);
        document.body.style.overflow = "hidden";
        return () => {
            document.removeEventListener("keydown", onKey);
            document.body.style.overflow = "";
        };
    }, []);

    const average = toNumber(subject.average);
    const classAverage = toNumber(subject.classAverage);
    const minAverage = toNumber(subject.minAverage);
    const maxAverage = toNumber(subject.maxAverage);
    const streamer = settings.get("isStreamerModeEnabled");
    const teachers = (subject.teachers ?? []).map((teacher) => teacher?.nom).filter(Boolean);
    const appreciations = (subject.appreciations ?? []).filter((text) => text && text.length > 0);
    const trend = steps.length >= 2 ? steps[steps.length - 1].average - steps[steps.length - 2].average : null;

    const stats = [
        classAverage !== null && ["Classe", onScale(classAverage, scale)],
        minAverage !== null && ["Plus basse", onScale(minAverage, scale)],
        maxAverage !== null && ["Plus haute", onScale(maxAverage, scale)],
        subject.coef !== undefined && subject.coef !== null && subject.coef !== "" && ["Coefficient", String(subject.coef).replace(".", ",")],
        subject.rank && ["Rang", `${subject.rank}${subject.size ? ` / ${subject.size}` : ""}`],
    ].filter(Boolean);

    return createPortal(
        <div className={`mgr-sheet-backdrop${isClosing ? " closing" : ""}`} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
            <section className={`mgr-sheet${isClosing ? " closing" : ""}`} role="dialog" aria-modal="true" aria-labelledby="mgr-sheet-title" style={{ "--subject-color": accent }}>
                <span className="mgr-sheet-handle" aria-hidden="true" />
                <header className="mgr-sheet-header">
                    <h2 id="mgr-sheet-title">{subject.name}</h2>
                    <button type="button" className="mgr-sheet-close" onClick={close} aria-label="Fermer">✕</button>
                </header>

                <div className="mgr-sheet-scroll">
                    <div className="mgr-sheet-average">
                        <span className="mgr-sheet-average-value">
                            {average !== null ? onScale(average, scale) : "–"}<small>/{scale}</small>
                        </span>
                        {trend !== null && Math.abs(trend) >= 0.01 && (
                            <span className={`mgr-delta ${trend > 0 ? "up" : "down"}`}>
                                {trend > 0 ? "▲" : "▼"} {onScale(Math.abs(trend), scale)}<small> à la dernière note</small>
                            </span>
                        )}
                    </div>

                    {stats.length > 0 && (
                        <dl className="mgr-sheet-stats">
                            {stats.map(([label, value], index) => (
                                <div key={label} style={{ "--order": index }}>
                                    <dt>{label}</dt>
                                    <dd>{value}</dd>
                                </div>
                            ))}
                        </dl>
                    )}

                    <SubjectFriends subjectName={subject.name} periodName={periodName} mine={average} scale={scale} />

                    <h3 className="mgr-sheet-heading">Évolution</h3>
                    <SubjectChart steps={steps} classAverage={classAverage} scale={scale} />

                    <h3 className="mgr-sheet-heading">Notes ({realGrades.length})</h3>
                    {realGrades.length === 0
                        ? <p className="mgr-chart-empty">Pas encore de note.</p>
                        : (
                            <ul className="mgr-sheet-grades">
                                {realGrades.map((grade, index) => (
                                    <li key={grade.id} style={{ "--order": Math.min(index, 12) }}>
                                        <Grade grade={grade} />
                                        <div className="mgr-sheet-grade-text">
                                            <span className="mgr-sheet-grade-name">{grade.name || "Note"}</span>
                                            <span className="mgr-sheet-grade-meta">
                                                {grade.date ? new Date(grade.date).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) : ""}
                                                {toNumber(grade.coef) !== null && toNumber(grade.coef) !== 1 ? ` · coef ${String(grade.coef).replace(".", ",")}` : ""}
                                                {toNumber(grade.classAverage) !== null ? ` · classe ${String(grade.classAverage).replace(".", ",")}` : ""}
                                                {grade.isSignificant === false ? " · non significative" : ""}
                                            </span>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}

                    {(teachers.length > 0 || appreciations.length > 0) && (
                        <>
                            <h3 className="mgr-sheet-heading">{teachers.length > 1 ? "Professeurs" : "Professeur"}</h3>
                            {teachers.length > 0 && <p className="mgr-sheet-teachers">{streamer ? "M. -------" : teachers.join(", ")}</p>}
                            {appreciations.map((text, index) => (
                                <p className="mgr-sheet-appreciation" key={index}>{streamer ? "*Appréciation masquée*" : decodeBase64(text)}</p>
                            ))}
                        </>
                    )}
                </div>
            </section>
        </div>,
        document.body,
    );
}
