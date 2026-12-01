import "./LineIcon.css";

/**
 * Petites icones au trait, dans le style des autres icones de l'appli
 * (contour arrondi, couleur du texte). Remplacent les emojis.
 *   <LineIcon name="trophy" />
 */

const PATHS = {
    // duels
    swords: <><path d="M14.5 17.5 3 6V3h3l11.5 11.5" /><path d="m13 19 6-6" /><path d="m16 16 4 4" /><path d="m19 21 2-2" /><path d="M9.5 6.5 14 2h3v3l-4.5 4.5" /><path d="m5 14 4 4" /><path d="m7 17-3 3" /><path d="m3 19 2 2" /></>,
    target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>,
    trophy: <><path d="M8 4h8v5a4 4 0 0 1-8 0z" /><path d="M8 6H5a1 1 0 0 0-1 1 3.5 3.5 0 0 0 4 3.5" /><path d="M16 6h3a1 1 0 0 1 1 1 3.5 3.5 0 0 1-4 3.5" /><path d="M12 13v4" /><path d="M8.5 20.5h7" /><path d="M10 17h4l.5 3.5h-5z" /></>,
    note: <><path d="M6 3h9l3 3v15H6z" /><path d="M15 3v3h3" /><path d="M9 11h6" /><path d="M9 15h4" /></>,
    hourglass: <><path d="M6 3h12" /><path d="M6 21h12" /><path d="M7 3c0 5 5 6 5 9s-5 4-5 9" /><path d="M17 3c0 5-5 6-5 9s5 4 5 9" /></>,
    // messages et etats
    party: <><path d="M4 20 8.5 8.5l7 7z" /><path d="M13 6.5c.5-1.5 2-2 3-1.5" /><path d="M17 11c1.2-.6 2.6-.2 3 1" /><path d="M14.5 3.5 15 2" /><path d="M20.5 8.5 22 8" /><path d="M18.5 4.5 20 3" /><path d="M8.5 8.5c2 .5 6.5 5 7 7" /></>,
    sparkles: <><path d="M12 3c.6 3.6 2.4 5.4 6 6-3.6.6-5.4 2.4-6 6-.6-3.6-2.4-5.4-6-6 3.6-.6 5.4-2.4 6-6z" /><path d="M19 14c.3 1.5 1 2.2 2.5 2.5-1.5.3-2.2 1-2.5 2.5-.3-1.5-1-2.2-2.5-2.5 1.5-.3 2.2-1 2.5-2.5z" /><path d="M5 2.5c.2 1 .8 1.6 1.8 1.8-1 .2-1.6.8-1.8 1.8-.2-1-.8-1.6-1.8-1.8 1-.2 1.6-.8 1.8-1.8z" /></>,
    check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
    checkCircle: <><circle cx="12" cy="12" r="9" /><path d="m8 12.5 3 3 5-6" /></>,
    alert: <><path d="M12 3.5 2.5 20h19z" /><path d="M12 10v4.5" /><path d="M12 17.5v.01" /></>,
    star: <path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" />,
    pencil: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></>,
    mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 6.5 8.5 6.5 8.5-6.5" /></>,
    document: <><path d="M6 3h9l3 3v15H6z" /><path d="M15 3v3h3" /><path d="M9 12h6" /><path d="M9 16h6" /></>,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><path d="M12 8v.01" /></>,
    // politique de confidentialite
    relay: <><path d="M4 9h13l-3-3" /><path d="M20 15H7l3 3" /></>,
    bell: <><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20.5a2.2 2.2 0 0 0 4 0" /></>,
    block: <><circle cx="12" cy="12" r="9" /><path d="m5.6 5.6 12.8 12.8" /></>,
    calculator: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 7h8" /><path d="M8 12h.01" /><path d="M12 12h.01" /><path d="M16 12h.01" /><path d="M8 16h.01" /><path d="M12 16h.01" /><path d="M16 16h.01" /></>,
    sad: <><circle cx="12" cy="12" r="9" /><path d="M8.5 16.5c1.8-1.8 5.2-1.8 7 0" /><path d="M9 10h.01" /><path d="M15 10h.01" /></>,
};

export default function LineIcon({ name, className = "", title, ...props }) {
    const path = PATHS[name];
    if (!path) return null;
    return (
        <svg
            className={`line-icon ${className}`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden={title ? undefined : "true"}
            role={title ? "img" : undefined}
            {...props}
        >
            {title && <title>{title}</title>}
            {path}
        </svg>
    );
}
