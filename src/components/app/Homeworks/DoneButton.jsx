import { forwardRef } from "react";

import "./DoneButton.css";

/**
 * Bouton "Fait" d'un devoir : rond qui se remplit de vert avec une coche
 * animee. Avec `label`, affiche aussi "Fait" / "A faire".
 * Le clic ne remonte pas a la carte (qui, elle, ouvre le devoir).
 */
const DoneButton = forwardRef(function DoneButton({ checked, onToggle, label = false, className = "", ...props }, ref) {
    return (
        <button
            ref={ref}
            type="button"
            role="checkbox"
            aria-checked={!!checked}
            aria-label={checked ? "Devoir fait (toucher pour annuler)" : "Marquer le devoir comme fait"}
            className={`done-button${checked ? " checked" : ""}${label ? " with-label" : ""} ${className}`.trim()}
            onClick={(event) => {
                event.stopPropagation();
                onToggle?.();
            }}
            onKeyDown={(event) => event.stopPropagation()}
            {...props}
        >
            <span className="done-button-circle" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none">
                    <path d="M6 12.5l4 4 8-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            </span>
            {label && <span className="done-button-label">{checked ? "Fait" : "À faire"}</span>}
        </button>
    );
});

export default DoneButton;
