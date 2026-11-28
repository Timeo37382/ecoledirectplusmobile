import { useRef, useContext, useMemo } from "react"
import { useLocation, useNavigate } from "react-router-dom";
import DoneButton from "./DoneButton";
import { readSubjectColors, subjectAccent } from "./homeworkUi";
import { AppContext } from "../../../App";
import { applyZoom, getZoomedBoudingClientRect } from "../../../utils/zoom";

import "./Task.css";
import ContentLoader from "react-content-loader";

export default function Task({ day, task, userHomeworks, ...props }) {
    const { actualDisplayTheme, fetchHomeworksDone, useUserSettings, accountsListState, activeAccount } = useContext(AppContext)
    const accountId = accountsListState?.[activeAccount]?.id
    const subjectColors = useMemo(() => readSubjectColors(accountId), [accountId])
    const settings = useUserSettings();
    const isMouseInCheckBoxRef = useRef(false);
    const taskCheckboxRef = useRef(null);

    const homeworks = userHomeworks.get()
    const navigate = useNavigate();
    const location = useLocation();

    function completedTaskAnimation() {
        const bounds = getZoomedBoudingClientRect(taskCheckboxRef.current.getBoundingClientRect());
        const origin = {
            x: bounds.left + bounds.width / 2,
            y: bounds.top + bounds.height / 2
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

    function handleTaskClick(event) {
        if (event) {
            event.stopPropagation();
        }
        const notebookContainer = document.getElementsByClassName("notebook-container")[0];
        if (!isMouseInCheckBoxRef.current && !notebookContainer.classList.contains("mouse-moved")) {
            navigate(`#${day};${task.id}${location.hash.split(";").length === 3 ? ";" + location.hash.split(";")[2] : ""}`, { replace: true });
        }
    }

    const handleKeyDown = (event) => {
        if (event.key === "Enter" || event.key === " ") {
            handleTaskClick()
        }
    }

    return (
        task?.id
            ? <div className={`task with-subject-color ${task.isDone ? "done" : ""} ${task.isInterrogation ? "is-interrogation" : ""}`} id={"task-" + task.id} onClick={handleTaskClick} onKeyDown={handleKeyDown} tabIndex={0} style={{ "--subject-color": subjectAccent(task, subjectColors) }} {...props} >
                <DoneButton ref={taskCheckboxRef} checked={task.isDone} onToggle={() => checkTask(day, task)} />
                <div className="task-title">
                    <h4>
                        {task.subject.replace(". ", ".").replace(".", ". ")}
                    </h4>
                    {task.addDate && <span className="add-date">Donné le {(new Date(task.addDate)).toLocaleDateString("fr-FR")}</span>}
                    {task.isInterrogation && <span className="interrogation-alert">Contrôle</span>}
                </div>
            </div>
            : <ContentLoader
                animate={settings.get("displayMode") === "quality"}
                speed={1}
                backgroundColor={actualDisplayTheme === "dark" ? "#63638c" : "#9d9dbd"}
                foregroundColor={actualDisplayTheme === "dark" ? "#7e7eb2" : "#bcbce3"}
                style={{ width: `100%`, maxHeight: "50px" }}
            >
                <rect x="0" y="0" rx="10" ry="10" style={{ width: "100%", height: "100%" }} />
            </ContentLoader>
    )
}

