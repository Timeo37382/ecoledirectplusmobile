import { useEffect, useMemo, useRef, useState } from "react";
import { differenceInCalendarDays, format, formatDistanceToNowStrict, parseISO } from "date-fns";
import { fr } from "date-fns/locale";

import { Avatar } from "./Avatar";
import LineIcon from "../../graphics/LineIcon";

/**
 * Fiche d'un ami : ce qu'il partage (emploi du temps, nos cours en commun
 * marques, moyennes de la periode). Les donnees viennent de
 * l'apercu que son appli publie (api/friends.js, action "friend").
 */

function dayLabel(iso, short = false) {
    const date = parseISO(iso);
    const delta = differenceInCalendarDays(date, new Date());
    if (delta === 0) return "Aujourd'hui";
    if (delta === 1) return "Demain";
    const label = format(date, short ? "EEE d" : "EEEE d MMMM", { locale: fr });
    return label.charAt(0).toUpperCase() + label.slice(1).replace(".", "");
}

function updatedLabel(at) {
    if (!at) return "";
    return `mis à jour il y a ${formatDistanceToNowStrict(new Date(at), { locale: fr })}`;
}

function formatAverage(value) {
    return typeof value === "number" ? Number(value.toFixed(2)).toLocaleString("fr-FR") : "–";
}

function averageTone(value) {
    if (typeof value !== "number") return "";
    if (value >= 15) return " good";
    if (value < 10) return " low";
    return "";
}

function Timetable({ part }) {
    const today = format(new Date(), "yyyy-MM-dd");
    const days = useMemo(() => {
        const map = new Map();
        for (const course of part.data) {
            if (course.date < today) continue;
            if (!map.has(course.date)) map.set(course.date, []);
            map.get(course.date).push(course);
        }
        return [...map.entries()];
    }, [part, today]);
    const [selected, setSelected] = useState(() => days[0]?.[0] ?? null);
    const courses = days.find(([date]) => date === selected)?.[1] ?? [];

    if (days.length === 0) return <p className="fr-empty">Pas de cours prévu dans les prochains jours.</p>;

    return (
        <>
            <div className="fr-days" role="tablist" aria-label="Jour">
                {days.map(([date]) => (
                    <button
                        key={date}
                        type="button"
                        role="tab"
                        aria-selected={date === selected}
                        className={`fr-day${date === selected ? " active" : ""}`}
                        onClick={() => setSelected(date)}
                    >
                        {dayLabel(date, true)}
                    </button>
                ))}
            </div>
            <ol className="fr-courses" key={selected}>
                {courses.map((course, index) => (
                    <li
                        key={`${course.start}-${index}`}
                        className={`fr-course${course.cancelled ? " cancelled" : ""}${course.common ? " common" : ""}`}
                        style={{ "--order": index, "--subject-color": course.color ?? "#5965d8" }}
                    >
                        <span className="fr-course-time">{course.start}<small>{course.end}</small></span>
                        <span className="fr-course-body">
                            <span className="fr-course-subject">{course.subject}</span>
                            <span className="fr-course-meta">
                                {course.cancelled ? "Annulé" : course.room}
                                {course.common && <span className="fr-pill">En commun</span>}
                            </span>
                        </span>
                    </li>
                ))}
            </ol>
        </>
    );
}

/** Ancien apercu (une seule periode) -> nouveau format. */
function gradePeriods(data) {
    if (Array.isArray(data?.periods)) return { periods: data.periods, current: data.current ?? 0 };
    return { periods: [{ name: data?.period ?? "", general: data?.general ?? null, subjects: data?.subjects ?? [] }], current: 0 };
}

/** Position de la moyenne entre le min et le max de la classe (0 a 100 %). */
function scalePosition(value, min, max) {
    if (typeof value !== "number") return null;
    const low = typeof min === "number" ? Math.min(min, value) : 0;
    const high = typeof max === "number" ? Math.max(max, value) : 20;
    return high > low ? ((value - low) / (high - low)) * 100 : 50;
}

function SubjectRow({ subject, index, open, onToggle }) {
    const position = scalePosition(subject.average, subject.min, subject.max);
    const classPosition = scalePosition(subject.classAverage, subject.min, subject.max);
    const hasDetails = [subject.classAverage, subject.min, subject.max, subject.count, subject.coef].some((value) => value !== null && value !== undefined);
    return (
        <li className={`fr-subject${open ? " open" : ""}`} style={{ "--order": index }}>
            <button type="button" className="fr-subject-head" onClick={onToggle} disabled={!hasDetails} aria-expanded={open}>
                <span className="fr-average-name">{subject.name}</span>
                {typeof subject.classAverage === "number" && <span className="fr-subject-class">classe {formatAverage(subject.classAverage)}</span>}
                <span className={`fr-average-value${averageTone(subject.average)}`}>{formatAverage(subject.average)}</span>
            </button>
            {position !== null && typeof subject.min === "number" && typeof subject.max === "number" && (
                <span className="fr-subject-bar" aria-hidden="true">
                    {classPosition !== null && <span className="fr-subject-bar-class" style={{ left: `${classPosition}%` }} />}
                    <span className={`fr-subject-bar-dot${averageTone(subject.average)}`} style={{ left: `${position}%` }} />
                </span>
            )}
            {open && (
                <dl className="fr-subject-details">
                    {typeof subject.classAverage === "number" && <div><dt>Classe</dt><dd>{formatAverage(subject.classAverage)}</dd></div>}
                    {typeof subject.min === "number" && <div><dt>Min</dt><dd>{formatAverage(subject.min)}</dd></div>}
                    {typeof subject.max === "number" && <div><dt>Max</dt><dd>{formatAverage(subject.max)}</dd></div>}
                    {typeof subject.count === "number" && <div><dt>Notes</dt><dd>{subject.count}</dd></div>}
                    {typeof subject.coef === "number" && <div><dt>Coef</dt><dd>{formatAverage(subject.coef)}</dd></div>}
                </dl>
            )}
        </li>
    );
}

function Grades({ part }) {
    const { periods, current } = useMemo(() => gradePeriods(part.data), [part]);
    const [selected, setSelected] = useState(current);
    const [openSubject, setOpenSubject] = useState(null);
    const period = periods[selected] ?? periods[0];
    if (!period) return <p className="fr-empty">Pas encore de moyennes.</p>;
    const subjects = period.subjects ?? [];

    return (
        <>
            {periods.length > 1 && (
                <div className="fr-days" role="tablist" aria-label="Période">
                    {periods.map((item, index) => (
                        <button
                            key={`${item.name}-${index}`}
                            type="button"
                            role="tab"
                            aria-selected={index === selected}
                            className={`fr-day${index === selected ? " active" : ""}`}
                            onClick={() => { setSelected(index); setOpenSubject(null); }}
                        >
                            {item.name || `Période ${index + 1}`}
                        </button>
                    ))}
                </div>
            )}
            <div className="fr-general" key={selected}>
                <span className={`fr-general-value${averageTone(period.general)}`}>{formatAverage(period.general)}</span>
                <span className="fr-general-label">
                    Moyenne générale{periods.length === 1 && period.name ? ` · ${period.name}` : ""}
                    {typeof period.classGeneral === "number" && ` · classe ${formatAverage(period.classGeneral)}`}
                </span>
            </div>
            {subjects.length === 0
                ? <p className="fr-empty">Pas encore de moyennes sur cette période.</p>
                : (
                    <ul className="fr-averages" key={`list-${selected}`}>
                        {subjects.map((subject, index) => (
                            <SubjectRow
                                key={`${subject.name}-${index}`}
                                subject={subject}
                                index={index}
                                open={openSubject === index}
                                onToggle={() => setOpenSubject((value) => (value === index ? null : index))}
                            />
                        ))}
                    </ul>
                )}
        </>
    );
}

export default function FriendSheet({ friend, client, busy, onRemove, onClose, onChallenge }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [confirmRemove, setConfirmRemove] = useState(false);
    const [closing, setClosing] = useState(false);
    const sheetRef = useRef(null);
    const contentRef = useRef(null);
    const drag = useRef(null);

    const close = () => {
        if (closing) return;
        setClosing(true);
        setTimeout(onClose, 230);
    };

    // Glisser la fiche vers le bas pour la fermer (depuis le haut de la fiche,
    // ou depuis le contenu quand il est deja tout en haut).
    const onTouchStart = (event) => {
        if (contentRef.current?.contains(event.target) && contentRef.current.scrollTop > 0) return;
        drag.current = { y: event.touches[0].clientY, dy: 0, at: Date.now() };
    };
    const onTouchMove = (event) => {
        if (!drag.current) return;
        const dy = Math.max(0, event.touches[0].clientY - drag.current.y);
        drag.current.dy = dy;
        if (sheetRef.current) {
            sheetRef.current.style.transition = "none";
            sheetRef.current.style.translate = `0 ${dy}px`;
        }
    };
    const onTouchEnd = () => {
        if (!drag.current) return;
        const { dy, at } = drag.current;
        drag.current = null;
        const fast = dy > 40 && dy / Math.max(1, Date.now() - at) > 0.5;
        if (sheetRef.current) {
            sheetRef.current.style.transition = "";
            sheetRef.current.style.translate = "";
        }
        if (dy > 120 || fast) close();
    };

    useEffect(() => {
        let cancelled = false;
        client.friend(friend.userId)
            .then((result) => { if (!cancelled) setData(result); })
            .catch((failure) => { if (!cancelled) setError(failure.message); });
        return () => { cancelled = true; };
    }, [friend.userId]);

    const sections = data ? [
        data.share.timetable && { key: "timetable", title: "Emploi du temps", part: data.timetable, Component: Timetable },
        data.share.grades && { key: "grades", title: "Moyennes", part: data.grades, Component: Grades },
    ].filter(Boolean) : [];

    return (
        <div className={`fr-sheet-backdrop${closing ? " closing" : ""}`} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
            <section
                ref={sheetRef}
                className={`fr-sheet${closing ? " closing" : ""}`}
                role="dialog"
                aria-modal="true"
                aria-labelledby="fr-sheet-title"
                onTouchStart={onTouchStart}
                onTouchMove={onTouchMove}
                onTouchEnd={onTouchEnd}
                onTouchCancel={onTouchEnd}
            >
                <span className="fr-sheet-handle" aria-hidden="true" />
                <header className="fr-sheet-header">
                    <Avatar name={friend.name} />
                    <h2 id="fr-sheet-title">{friend.name}</h2>
                    <button type="button" className="fr-sheet-close" onClick={close} aria-label="Fermer">✕</button>
                </header>

                <div className="fr-sheet-content" ref={contentRef}>
                    {error && <p className="fr-message error">{error}</p>}
                    {!data && !error && (
                        <>
                            <div className="fr-sheet-skeleton" />
                            <div className="fr-sheet-skeleton short" />
                        </>
                    )}
                    {data && sections.length === 0 && (
                        <p className="fr-empty">{friend.name} ne partage rien pour l'instant.</p>
                    )}
                    {sections.map(({ key, title, part, Component }, index) => (
                        <section key={key} className="fr-share-block" style={{ "--order": index }}>
                            <h3 className="fr-share-title">
                                {title}
                                {part?.at && <small>{updatedLabel(part.at)}</small>}
                            </h3>
                            {part ? <Component part={part} /> : <p className="fr-empty">Rien reçu pour l'instant : {friend.name} doit avoir la dernière version d'EDP Mobile et l'ouvrir une fois.</p>}
                        </section>
                    ))}

                    {onChallenge && (
                        <button type="button" className="fr-button primary fr-challenge" onClick={onChallenge}>
                            <LineIcon name="swords" /> Défier {friend.name}
                        </button>
                    )}

                    {confirmRemove ? (
                        <div className="fr-actions fr-remove-confirm">
                            <button type="button" className="fr-button" onClick={() => setConfirmRemove(false)}>Annuler</button>
                            <button type="button" className="fr-button danger-solid" disabled={busy} onClick={onRemove}>Retirer {friend.name}</button>
                        </div>
                    ) : (
                        <button type="button" className="fr-button danger" disabled={busy} onClick={() => setConfirmRemove(true)}>
                            Retirer de mes amis
                        </button>
                    )}
                </div>
            </section>
        </div>
    );
}
