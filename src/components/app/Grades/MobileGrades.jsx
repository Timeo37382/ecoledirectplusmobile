import { useContext, useMemo } from "react";
import { Link, useLocation } from "react-router-dom";

import { AppContext } from "../../../App";
import Grade from "./Grade";
import { GradeSimulationTrigger } from "./GradeSimulation";
import { readSubjectColors, subjectAccent } from "../Homeworks/homeworkUi";

import "./MobileGrades.css";

/**
 * Notes sur telephone / tablette.
 *
 * Avant : fenetres de l'ordinateur empilees (serie et points forts en
 * premier, tableau des resultats ensuite, graphiques "indisponibles").
 * Desormais :
 *   - choix de la periode ;
 *   - carte "Moyenne generale" : moyenne, moyenne de classe, ecart avec la
 *     periode precedente ;
 *   - evolution de la moyenne generale (courbe) ;
 *   - une carte par matiere : couleur, moyenne vs classe (barre), notes
 *     (pastilles colorees selon leur effet sur la moyenne) et simulateur "+".
 * Toucher une note ou une matiere ouvre ses details (ancre #id, panneau du bas).
 */

function toNumber(value) {
    const number = typeof value === "number" ? value : parseFloat(String(value ?? "").replace(",", "."));
    return Number.isFinite(number) ? number : null;
}

function formatAverage(value, scale) {
    const number = toNumber(value);
    if (number === null) return "–";
    return (number * scale / 20).toFixed(2).replace(".", ",");
}

/** Courbe de l'evolution de la moyenne generale (SVG, sans bibliotheque). */
function AverageChart({ history, classAverage }) {
    const points = (history?.generalAverages ?? []).map(toNumber).filter((value) => value !== null);
    if (points.length < 2) {
        return <p className="mgr-chart-empty">La courbe apparaîtra après quelques notes.</p>;
    }
    const classValue = toNumber(classAverage);
    const values = classValue !== null ? [...points, classValue] : points;
    const min = Math.max(0, Math.floor(Math.min(...values) - 1));
    const max = Math.min(20, Math.ceil(Math.max(...values) + 1));
    const width = 300;
    const height = 110;
    const pad = 6;
    const x = (index) => pad + (index / (points.length - 1)) * (width - 2 * pad);
    const y = (value) => pad + (1 - (value - min) / ((max - min) || 1)) * (height - 2 * pad);
    const line = points.map((value, index) => `${index ? "L" : "M"}${x(index).toFixed(1)} ${y(value).toFixed(1)}`).join(" ");
    const area = `${line} L${x(points.length - 1).toFixed(1)} ${height - pad} L${x(0).toFixed(1)} ${height - pad} Z`;
    const last = points[points.length - 1];

    return (
        <div className="mgr-chart">
            <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label="Évolution de la moyenne générale">
                <defs>
                    <linearGradient id="mgr-chart-fill" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="rgb(var(--border-color-0))" stopOpacity=".45" />
                        <stop offset="100%" stopColor="rgb(var(--border-color-0))" stopOpacity="0" />
                    </linearGradient>
                </defs>
                {classValue !== null && (
                    <line className="mgr-chart-class" x1={pad} x2={width - pad} y1={y(classValue)} y2={y(classValue)} />
                )}
                <path className="mgr-chart-area" d={area} fill="url(#mgr-chart-fill)" />
                <path className="mgr-chart-line" d={line} pathLength="1" />
                <circle className="mgr-chart-dot" cx={x(points.length - 1)} cy={y(last)} r="4" />
            </svg>
            <div className="mgr-chart-scale">
                <span>{max}</span>
                <span>{min}</span>
            </div>
            <div className="mgr-chart-legend">
                <span className="mine">Ta moyenne</span>
                {classValue !== null && <span className="class">Classe</span>}
            </div>
        </div>
    );
}

export default function MobileGrades({ sortedGrades, selectedPeriod, setSelectedPeriod }) {
    const { useUserData, useUserSettings, accountsListState, activeAccount } = useContext(AppContext);
    const userData = useUserData();
    const settings = useUserSettings();
    const location = useLocation();
    const accountId = accountsListState?.[activeAccount]?.id;
    const subjectColors = useMemo(() => readSubjectColors(accountId), [accountId]);

    const scale = settings.get("isGradeScaleEnabled") ? (toNumber(settings.get("gradeScale")) ?? 20) : 20;
    const history = userData.get("generalAverageHistory");
    const periodKeys = sortedGrades ? Object.keys(sortedGrades) : [];
    const period = sortedGrades?.[selectedPeriod];

    // Ecart avec la periode precedente (meme annee).
    const previousKey = periodKeys[periodKeys.indexOf(selectedPeriod) - 1];
    const previousAverage = toNumber(sortedGrades?.[previousKey]?.generalAverage);
    const currentAverage = toNumber(period?.generalAverage);
    const delta = previousAverage !== null && currentAverage !== null ? currentAverage - previousAverage : null;

    if (!sortedGrades) {
        return (
            <div className="mobile-grades-view">
                <section className="mgr-card mgr-hero skeleton" />
                {[0, 1, 2].map((index) => <section key={index} className="mgr-card mgr-subject skeleton" />)}
            </div>
        );
    }

    const subjects = Object.entries(period?.subjects ?? {});

    return (
        <div className="mobile-grades-view">
            {/* Periodes */}
            {periodKeys.length > 1 && (
                <div className="mgr-periods" role="tablist" aria-label="Période">
                    {periodKeys.map((key) => (
                        <button type="button" role="tab" key={key} aria-selected={key === selectedPeriod} className={key === selectedPeriod ? "active" : ""} onClick={() => setSelectedPeriod(key)}>
                            {sortedGrades[key].name}
                        </button>
                    ))}
                </div>
            )}

            {/* Moyenne generale */}
            <section className="mgr-card mgr-hero" key={`hero-${selectedPeriod}`}>
                <span className="mgr-card-title">Moyenne générale</span>
                <div className="mgr-hero-main">
                    <span className="mgr-hero-value">{formatAverage(period?.generalAverage, scale)}<small>/{scale}</small></span>
                    {delta !== null && Math.abs(delta) >= 0.01 && (
                        <span className={`mgr-delta ${delta > 0 ? "up" : "down"}`}>
                            {delta > 0 ? "▲" : "▼"} {formatAverage(Math.abs(delta), scale)}
                            <small> depuis {sortedGrades[previousKey].name.toLowerCase()}</small>
                        </span>
                    )}
                </div>
                {toNumber(period?.classGeneralAverage) !== null && (
                    <span className="mgr-hero-class">Moyenne de la classe : <strong>{formatAverage(period.classGeneralAverage, scale)}</strong></span>
                )}
            </section>

            {/* Evolution */}
            <section className="mgr-card mgr-evolution">
                <span className="mgr-card-title">Évolution</span>
                <AverageChart key={selectedPeriod} history={history?.[selectedPeriod]} classAverage={period?.classGeneralAverage} />
            </section>

            {/* Matieres */}
            {subjects.length === 0 && <p className="mgr-empty">Pas encore de note sur cette période.</p>}
            {subjects.map(([key, subject], index) => {
                if (subject.isCategory) {
                    return <h3 key={`cat-${key}`} className="mgr-category">{subject.name}</h3>;
                }
                const average = toNumber(subject.average);
                const classAverage = toNumber(subject.classAverage);
                const realGrades = (subject.grades ?? []).filter((grade) => grade.isReal);
                const simulated = (subject.grades ?? []).filter((grade) => !grade.isReal);
                const isSelected = subject.id && location.hash === `#${subject.id}`;
                return (
                    <section
                        key={`subject-${key}`}
                        className="mgr-card mgr-subject"
                        style={{ "--subject-color": subjectAccent({ subjectCode: String(subject.code ?? "").replace(/^category\d+$/, ""), subject: subject.name }, subjectColors), "--order": Math.min(index, 10) }}
                    >
                        <div className="mgr-subject-header">
                            <Link to={`#${subject.id ?? ""}`} replace={true} className={`mgr-subject-name${isSelected ? " selected" : ""}`}>{subject.name}</Link>
                            <span className="mgr-subject-average">
                                {average !== null ? <Grade grade={{ value: subject.average, subject }} /> : "–"}
                            </span>
                        </div>

                        {(average !== null || classAverage !== null) && (
                            <div className="mgr-compare" aria-label={`Ta moyenne ${formatAverage(average, scale)}, classe ${formatAverage(classAverage, scale)}`}>
                                <div className="mgr-compare-track">
                                    {average !== null && <span className="mgr-compare-fill" style={{ width: `${Math.min(100, (average / 20) * 100)}%` }} />}
                                    {classAverage !== null && <span className="mgr-compare-class" style={{ left: `${Math.min(100, (classAverage / 20) * 100)}%` }} />}
                                </div>
                                {classAverage !== null && <span className="mgr-compare-label">Classe {formatAverage(classAverage, scale)}</span>}
                            </div>
                        )}

                        <div className="mgr-grades">
                            {realGrades.map((grade) => (
                                <Grade grade={grade} key={grade.id} className={location.hash === `#${grade.id}` ? "selected" : ""} />
                            ))}
                            <GradeSimulationTrigger subjectKey={key} selectedPeriod={selectedPeriod} />
                            {simulated.map((grade) => (
                                <Grade grade={grade} key={grade.id} className={location.hash === `#${grade.id}` ? "selected" : ""} />
                            ))}
                        </div>
                    </section>
                );
            })}
        </div>
    );
}
