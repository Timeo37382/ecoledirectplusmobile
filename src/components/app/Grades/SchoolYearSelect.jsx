import { useContext } from "react";

import { AppContext } from "../../../App";
import { getCurrentSchoolYear } from "../../../utils/date";
import DropDownMenu from "../../generic/UserInputs/DropDownMenu";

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

    const options = years.map((start) => (start === currentStart ? "current" : String(start)));
    const labels = years.map((start) => `${start}-${start + 1}${start === currentStart ? " (en cours)" : ""}`);

    // Menu de l'appli (la liste systeme du <select> detonnait).
    const onChange = (next) => {
        if (!next || next === value) return;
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
        <div className={`school-year-select ${className}`.trim()}>
            <span className="school-year-select-label">Année scolaire</span>
            <DropDownMenu
                id={`${className || "school-year"}-ddm`}
                name="school-year"
                className="school-year-ddm"
                options={options}
                displayedOptions={labels}
                selected={value}
                onChange={onChange}
            />
        </div>
    );
}
