import { useContext } from "react";

import { AppContext } from "../../../App";
import { getCurrentSchoolYear } from "../../../utils/date";

import "./SchoolYearSelect.css";

/**
 * Annee scolaire des notes (avant : Parametres > Avance, et elle changeait
 * aussi la vie scolaire, la messagerie, l'actualite et les documents).
 * N'agit plus que sur les notes : changer d'annee recharge uniquement elles.
 * Reglages utilises : isSchoolYearEnabled, schoolYear [debut, fin].
 */
const PAST_YEARS = 5;

export default function SchoolYearSelect({ resetGrades, className = "" }) {
    const { useUserSettings } = useContext(AppContext);
    const settings = useUserSettings();
    const [currentStart] = getCurrentSchoolYear();

    const enabled = settings.get("isSchoolYearEnabled");
    const chosen = settings.get("schoolYear");
    const value = enabled && Array.isArray(chosen) && chosen[0] !== currentStart ? String(chosen[0]) : "current";

    const years = Array.from({ length: PAST_YEARS + 1 }, (_, index) => currentStart - index);

    const onChange = (event) => {
        const next = event.target.value;
        if (next === value) return;
        if (next === "current") {
            settings.set("isSchoolYearEnabled", false);
        } else {
            const start = parseInt(next, 10);
            settings.set("schoolYear", [start, start + 1]);
            settings.set("isSchoolYearEnabled", true);
        }
        resetGrades?.();
    };

    return (
        <label className={`school-year-select ${className}`.trim()}>
            <span className="school-year-select-label">Année scolaire</span>
            <select value={value} onChange={onChange}>
                {years.map((start) => (
                    <option key={start} value={start === currentStart ? "current" : String(start)}>
                        {start}-{start + 1}{start === currentStart ? " (en cours)" : ""}
                    </option>
                ))}
            </select>
        </label>
    );
}
