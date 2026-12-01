import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { AppContext } from "../../../App";
import { getISODate } from "../../../utils/utils";
import DetailedTask from "./DetailedTask";
import DetailedSessionContent from "./DetailedSessionContent";
import UpcomingAssignments from "./UpcomingAssignments";
import DateSelector from "./Calendar";
import { adjacentSchoolDate, dayProgress, firstUpcomingHomeworkDate } from "./homeworkUi";

import "./MobileHomeworks.css";
import LineIcon from "../../graphics/LineIcon";

/**
 * Cahier de texte sur telephone / tablette.
 *
 * Avant : les fenetres de l'ordinateur empilees (devoirs surveilles,
 * calendrier, puis le cahier tout en bas). Desormais les devoirs d'abord :
 *   - bande des 14 prochains jours (point : devoirs, rouge : controle,
 *     vert : tout est fait) ;
 *   - jour choisi : date et compteur "2 / 3 faits" ;
 *   - devoirs detailles du jour, puis contenus de seance ;
 *   - controles a venir et calendrier, en compact, en dessous.
 * Meme adresse (#AAAA-MM-JJ;id) que la vue ordinateur.
 */

const STRIP_DAYS = 14;

function capitalize(text) {
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

function localDate(iso) {
    const [year, month, day] = iso.split("-").map(Number);
    return new Date(year, month - 1, day);
}

export default function MobileHomeworks() {
    const { isLoggedIn, useUserData, fetchHomeworks } = useContext(AppContext);
    const userHomeworks = useUserData("sortedHomeworks");
    const homeworks = userHomeworks.get();
    const location = useLocation();
    const navigate = useNavigate();
    const stripRef = useRef(null);

    const hashParameters = location.hash.split(";");
    const selectedDate = hashParameters[0].slice(1);
    const today = getISODate(new Date());
    const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(selectedDate);

    // Jours de la bande : a partir d'aujourd'hui, dimanche seulement s'il y a des devoirs.
    const stripDays = useMemo(() => {
        const days = [];
        const start = localDate(today);
        for (let offset = 0; days.length < STRIP_DAYS && offset < STRIP_DAYS + 4; offset++) {
            const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
            const iso = getISODate(new Date(date.getTime() + 12 * 3600_000));
            if (date.getDay() === 0 && !homeworks?.[iso]?.length) continue;
            days.push({ iso, date });
        }
        // Le jour choisi (ex. via le calendrier) doit toujours etre visible.
        if (isValidDate && !days.some((day) => day.iso === selectedDate)) {
            days.push({ iso: selectedDate, date: localDate(selectedDate) });
            days.sort((a, b) => a.iso.localeCompare(b.iso));
        }
        return days;
    }, [today, homeworks, selectedDate, isValidDate]);

    // En arrivant (adresse sans date, ou date deja passee) : le jour a venir
    // le plus proche qui a des devoirs. Ensuite, l'eleve choisit librement.
    const startChecked = useRef(false);
    useEffect(() => {
        if (!homeworks) return;
        if (isValidDate && (startChecked.current || selectedDate >= today)) {
            startChecked.current = true;
            return;
        }
        startChecked.current = true;
        navigate(`#${firstUpcomingHomeworkDate(homeworks, today)};`, { replace: true });
    }, [isValidDate, homeworks, today]);

    // Glisser vers la gauche / droite : jour de classe suivant / precedent
    // (meme sans devoirs ; week-end saute sauf s'il a des devoirs).
    const [slide, setSlide] = useState("");
    const touchStart = useRef(null);
    const onTouchStart = (event) => {
        const touch = event.touches[0];
        touchStart.current = { x: touch.clientX, y: touch.clientY };
    };
    const onTouchEnd = (event) => {
        const start = touchStart.current;
        touchStart.current = null;
        if (!start || !isValidDate) return;
        const touch = event.changedTouches[0];
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        const dir = dx < 0 ? 1 : -1;
        const target = adjacentSchoolDate(homeworks, selectedDate, dir);
        if (!target) return;
        setSlide(dir > 0 ? "from-right" : "from-left");
        selectDay(target);
    };

    // Contenu detaille du jour choisi.
    useEffect(() => {
        if (!isLoggedIn || !homeworks || !isValidDate) return undefined;
        const day = homeworks[selectedDate];
        const needsDetails = day === undefined || (day.length > 0 && !day[0].content && !day[0].sessionContent);
        if (!needsDetails) return undefined;
        const controller = new AbortController();
        fetchHomeworks(controller, selectedDate);
        return () => controller.abort();
    }, [isLoggedIn, homeworks, selectedDate, isValidDate]);

    // Garde le jour choisi visible dans la bande.
    useEffect(() => {
        const chip = stripRef.current?.querySelector(".mhw-day.selected");
        chip?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
    }, [selectedDate, stripDays.length]);

    function selectDay(iso) {
        navigate(`#${iso};`, { replace: true });
    }

    const dayItems = isValidDate ? homeworks?.[selectedDate] : undefined;
    const tasks = (dayItems ?? []).filter((item) => item.type === "task");
    const visibleTasks = tasks;
    const sessionContents = (dayItems ?? []).filter((item) => item.type === "sessionContent");
    const progress = dayProgress(dayItems ?? []);
    const isLoadingDay = !homeworks || (isValidDate && dayItems === undefined);

    const dayTitle = isValidDate
        ? capitalize(localDate(selectedDate).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }))
        : "";
    const relative = selectedDate === today ? "Aujourd'hui" : (getISODate(new Date(Date.now() + 86400_000)) === selectedDate ? "Demain" : "");

    return (
        <div className="mobile-homeworks">
            {/* Bande des prochains jours */}
            <div className="mhw-strip" ref={stripRef} role="tablist" aria-label="Jours">
                {stripDays.map(({ iso, date }, index) => {
                    const items = homeworks?.[iso] ?? [];
                    const dayTasks = items.filter((item) => item.type === "task");
                    const hasTest = dayTasks.some((task) => task.isInterrogation);
                    const allDone = dayTasks.length > 0 && dayTasks.every((task) => task.isDone);
                    const dot = hasTest && !allDone ? "test" : allDone ? "done" : dayTasks.length ? "task" : "";
                    return (
                        <button
                            type="button"
                            role="tab"
                            key={iso}
                            aria-selected={iso === selectedDate}
                            className={`mhw-day${iso === selectedDate ? " selected" : ""}${iso === today ? " today" : ""}`}
                            style={{ "--order": index }}
                            onClick={() => selectDay(iso)}
                        >
                            <span className="mhw-day-name">{date.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "")}</span>
                            <span className="mhw-day-number">{date.getDate()}</span>
                            <span className={`mhw-day-dot ${dot}`} aria-hidden="true" />
                        </button>
                    );
                })}
            </div>

            {/* Jour choisi */}
            <section className={`mhw-card mhw-daycard ${slide}`} key={selectedDate} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onAnimationEnd={() => setSlide("")}>
                <div className="mhw-day-header">
                    <div className="mhw-day-title">
                        {relative && <span className="mhw-day-relative">{relative}</span>}
                        <h2>{dayTitle}</h2>
                    </div>
                    {progress.total > 0 && (
                        <span className={`mhw-progress${progress.done === progress.total ? " complete" : ""}`}>
                            {progress.done} / {progress.total} fait{progress.total > 1 ? "s" : ""}
                        </span>
                    )}
                </div>

                {isLoadingDay ? (
                    <div className="mhw-tasks">
                        {[0, 1].map((index) => <div key={index} className="mhw-task-card"><DetailedTask task={{}} userHomeworks={userHomeworks} day={selectedDate} /></div>)}
                    </div>
                ) : tasks.length === 0 && sessionContents.length === 0 ? (
                    <p className="mhw-empty">Rien à faire pour ce jour-là. <LineIcon name="party" /></p>
                ) : (
                    <>
                        {visibleTasks.length > 0 ? (
                            <div className="mhw-tasks">
                                {visibleTasks.map((task, index) => (
                                    <div className="mhw-task-card" key={task.id} style={{ "--order": index }}>
                                        <DetailedTask task={task} userHomeworks={userHomeworks} day={selectedDate} />
                                    </div>
                                ))}
                            </div>
                        ) : tasks.length > 0 && (
                            <p className="mhw-empty">Tout est fait pour ce jour-là. <LineIcon name="checkCircle" /></p>
                        )}

                        {sessionContents.length > 0 && (
                            <>
                                <h3 className="mhw-section-title">Contenus de séance</h3>
                                <div className="mhw-tasks">
                                    {sessionContents.map((sessionContent, index) => (
                                        <div className="mhw-task-card" key={sessionContent.id} style={{ "--order": index }}>
                                            <DetailedSessionContent sessionContent={sessionContent} userHomeworks={userHomeworks} sessionContentIndex={index} day={selectedDate} />
                                        </div>
                                    ))}
                                </div>
                            </>
                        )}
                    </>
                )}
            </section>

            {/* Controles a venir */}
            <section className="mhw-card mhw-upcoming">
                <h2 className="mhw-card-title">Prochains contrôles</h2>
                <div className="upcoming-assignments-container">
                    <UpcomingAssignments />
                </div>
            </section>

            {/* Calendrier (dates plus lointaines) */}
            <section className="mhw-card mhw-calendar">
                <h2 className="mhw-card-title">Calendrier</h2>
                <DateSelector defaultSelectedDate={selectedDate} />
            </section>
        </div>
    );
}
