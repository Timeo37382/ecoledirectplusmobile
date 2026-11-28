import { useEffect, useRef, useContext, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import ContentLoader from "react-content-loader"
import EncodedHTMLDiv from "../../generic/CustomDivs/EncodedHTMLDiv"
import DoneButton from "./DoneButton"
import { readSubjectColors, subjectAccent } from "./homeworkUi"
import { AppContext } from "../../../App"
import { applyZoom, getZoomedBoudingClientRect } from "../../../utils/zoom";
import { Link, useLocation, useNavigate } from "react-router-dom"

import PatchNotesIcon from "../../graphics/PatchNotesIcon"
import DownloadIcon from "../../graphics/DownloadIcon"
import CopyButton from "../../generic/CopyButton"
import { clearHTML } from "../../../utils/html"

import "./DetailedTask.css"

const supposedNoSessionContent = [
    "PHAgc3R5bGU9Ii13ZWJraXQtdGFwLWhpZ2hsaWdodC1jb2xvcjogcmdiYSgwLCAwLCAwLCAwKTsiPjxicj48L3A+PHAgc3R5bGU9Ii13ZWJraXQtdGFwLWhpZ2hsaWdodC1jb2xvcjogcmdiYSgwLCAwLCAwLCAwKTsiPjxicj48L3A+",
    "",
]

export default function DetailedTask({ task, userHomeworks, day, ...props }) {
    const navigate = useNavigate()
    const [interrogationPopupOpen, setInterrogationPopupOpen] = useState(false);

    const isMouseInCheckBoxRef = useRef(false);
    const detailedTaskRef = useRef(null);
    const taskCheckboxRef = useRef(null);
    const { actualDisplayTheme, fetchHomeworksDone, useUserSettings, accountsListState, activeAccount } = useContext(AppContext)
    const accountId = accountsListState?.[activeAccount]?.id
    const subjectColors = useMemo(() => readSubjectColors(accountId), [accountId])
    const settings = useUserSettings();
    const homeworks = userHomeworks.get()

    const contentLoadersRandomValues = useRef({ labelWidth: Math.floor(Math.random() * 150) + 100, contentHeight: Math.floor(Math.random() * 200) + 50 })


    const location = useLocation();
    const oldLocationHash = useRef(null);

    function scrollIntoViewNearestParent(element) {
        const parent = element.parentElement;
        const parentBounds = getZoomedBoudingClientRect(parent.getBoundingClientRect());
        const bounds = getZoomedBoudingClientRect(element.getBoundingClientRect());
        
        parent.scrollTo(0, bounds.y - parentBounds.y + parent.scrollTop - 20)
    }

    useEffect(() => {
        if (oldLocationHash.current === location.hash) {
            return;
        }

        oldLocationHash.current = location.hash;
        
        if (["#patch-notes", "#policy", "#feedback"].includes(location.hash)) {
            return;
        }

        const anchors = location.hash.split(";");

        if (anchors.length < 2) {
            return;
        }

        const taskId = parseInt(anchors[1]);

        if (isNaN(taskId)) {
            return;
        }

        if (taskId === task.id && detailedTaskRef.current) {
            setTimeout(() => scrollIntoViewNearestParent(detailedTaskRef.current), 200);
        }

    }, [location, detailedTaskRef.current, homeworks])

    function completedTaskAnimation() {
        const bounds = getZoomedBoudingClientRect(taskCheckboxRef.current.getBoundingClientRect());
        const origin = {
            x: bounds.left + 15 / 2,
            y: bounds.top + 15 / 2
        }
        confetti({
            particleCount: 40,
            spread: 70,
            origin: {
                x: origin.x / applyZoom(window.innerWidth),
                y: origin.y / applyZoom(window.innerHeight)
            },
        });
    }

    function checkTask(date, task) {
        const tasksToUpdate = (task.isDone ? {
            tasksNotDone: [task.id],
        } : {
            tasksDone: [task.id],
        })
        fetchHomeworksDone(tasksToUpdate);
        if (tasksToUpdate.tasksDone !== undefined) {
            if (settings.get("isPartyModeEnabled") && settings.get("displayMode") === "quality") {
                completedTaskAnimation();
            }
        }
        homeworks[date].find((item) => item.id === task.id).isDone = !task.isDone;
        userHomeworks.set(homeworks);
    }

    return <>{(task?.content
        ? <div ref={detailedTaskRef} onClick={(e) => { e.stopPropagation(); setInterrogationPopupOpen(true); }} className={`detailed-task with-subject-color interrogation-alert-clickable ${task.isDone ? "done" : ""} ${task.isInterrogation ? "is-interrogation" : ""}`} id={"task-" + task.id} style={{ "--subject-color": subjectAccent(task, subjectColors) }} {...props} >
            <div className="task-header">
                <h4>
                    {task.subject.replace(". ", ".").replace(".", ". ")}
                </h4>
                <DoneButton ref={taskCheckboxRef} label checked={task.isDone} onToggle={(e) => { e && e.stopPropagation && e.stopPropagation(); checkTask(day, task); }} />
            </div>
            <div className="task-subtitle">
                {task.isInterrogation && <span className="interrogation-alert">Contrôle</span>}
                {task.addDate && <span className="add-date">Donné le {(new Date(task.addDate)).toLocaleDateString("fr-FR")} par {settings.get("isStreamerModeEnabled") ? task.teacher.split(" ")[0] + " " + "-".repeat(task.teacher.length) : task.teacher}</span>}
            </div>

            {/* Pop-up devoir / contrôle — rendu via portal pour être au-dessus de tout */}
            {interrogationPopupOpen && createPortal(
                <div className="interrogation-popup-overlay" onClick={(e) => { e.stopPropagation(); setInterrogationPopupOpen(false); }}>
                    <div className="interrogation-popup" onClick={(e) => e.stopPropagation()}>
                        <div className="interrogation-popup-header">
                            <span className="interrogation-popup-subject">{task.subject.replace(". ", ".").replace(".", ". ")}</span>
                            {task.isInterrogation && <span className="interrogation-alert">Contrôle</span>}
                            <div className="interrogation-popup-done">
                                <DoneButton ref={null} label checked={task.isDone} onToggle={(e) => { e && e.stopPropagation && e.stopPropagation(); checkTask(day, task); }} />
                            </div>
                            <button className="interrogation-popup-close" onClick={() => setInterrogationPopupOpen(false)} aria-label="Fermer">✕</button>
                        </div>
                        {task.addDate && <p className="interrogation-popup-date">Donné le {(new Date(task.addDate)).toLocaleDateString("fr-FR")} par {settings.get("isStreamerModeEnabled") ? task.teacher.split(" ")[0] + " " + "-".repeat(task.teacher.length) : task.teacher}</p>}
                        <EncodedHTMLDiv className="interrogation-popup-content" backgroundColor={actualDisplayTheme === "dark" ? "#40405b" : "#e4e4ff"}>{task.content}</EncodedHTMLDiv>
                        <div className="interrogation-popup-footer">
                            <Link to={`#${day};${task.id};s`} onClick={(e) => { e.stopPropagation(); setInterrogationPopupOpen(false); }} replace={true} className={`task-footer-button ${supposedNoSessionContent.includes(task.sessionContent) ? "disabled" : ""}`}><PatchNotesIcon className="session-content-icon" />Contenu de séance</Link>
                            <Link to={`#${day};${task.id};f`} onClick={(e) => { e.stopPropagation(); setInterrogationPopupOpen(false); }} replace={true} className={`task-footer-button ${task.files.length === 0 ? "disabled" : ""}`}><DownloadIcon className="download-icon" />Fichiers</Link>
                        </div>
                    </div>
                </div>,
                document.body
            )}
        </div>
        : <div className={`detailed-task`} {...props} >
            <div className="task-header">
                <h4>
                    <ContentLoader
                        animate={settings.get("displayMode") === "quality"}
                        speed={1}
                        backgroundColor={actualDisplayTheme === "dark" ? "#63638c" : "#9d9dbd"}
                        foregroundColor={actualDisplayTheme === "dark" ? "#7e7eb2" : "#bcbce3"}
                        style={{ width: contentLoadersRandomValues.current.labelWidth + "px", maxHeight: "30px" }}
                    >
                        <rect x="0" y="0" rx="10" ry="10" style={{ width: "100%", height: "100%" }} />
                    </ContentLoader>
                </h4>
            </div>
            <div className="task-subtitle">
                <ContentLoader
                    animate={settings.get("displayMode") === "quality"}
                    speed={1}
                    backgroundColor={'#7e7eab7F'}
                    foregroundColor={'#9a9ad17F'}
                    height="14"
                    style={{ width: contentLoadersRandomValues.current.labelWidth/1.5 + "px" }}
                >
                    <rect x="0" y="0" rx="5" ry="5" style={{ width: "100%", height: "100%" }} />
                </ContentLoader>
            </div>
        </div>
    )}
    </>
}
