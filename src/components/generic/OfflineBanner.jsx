import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { format, isToday, isYesterday } from "date-fns";
import { fr } from "date-fns/locale";

import EDPLogo from "../graphics/EDPLogo";

import "../app/Header/UpdatesIsland.css";
import "./OfflineBanner.css";

/**
 * Mode hors ligne, facon notification Xbox (meme style que UpdatesIsland) :
 * apparait environ 1 s apres le lancement quand l'appli affiche les donnees
 * gardees sur l'appareil (utils/offlineCache.js), reste ouverte jusqu'au
 * retour de la connexion, annonce "De retour en ligne" puis se referme.
 */

const TIMINGS = { firstShow: 1000, dot: 550, close: 500, gone: 350, backOnline: 2200 };

function dateLabel(at) {
    const date = new Date(at);
    const time = format(date, "HH:mm");
    if (isToday(date)) return `Données d'aujourd'hui, ${time}`;
    if (isYesterday(date)) return `Données d'hier, ${time}`;
    return `Données du ${format(date, "d MMMM", { locale: fr })}, ${time}`;
}

export default function OfflineBanner() {
    // hidden -> dot -> open -> (back) -> closing -> leaving -> hidden
    const [phase, setPhase] = useState("hidden");
    const [oldest, setOldest] = useState(null);
    const [back, setBack] = useState(false);
    const offline = useRef(false);
    const timers = useRef([]);

    const later = (callback, delay) => timers.current.push(setTimeout(callback, delay));
    const clearTimers = () => {
        timers.current.forEach(clearTimeout);
        timers.current = [];
    };

    useEffect(() => {
        const show = () => {
            if (offline.current) return;
            offline.current = true;
            clearTimers();
            setBack(false);
            // Jamais avant ~1 s apres le lancement (l'appli se met d'abord en place).
            const wait = Math.max(0, TIMINGS.firstShow - performance.now());
            later(() => setPhase("dot"), wait);
            later(() => setPhase("open"), wait + TIMINGS.dot);
        };
        const hide = () => {
            if (!offline.current) return;
            offline.current = false;
            clearTimers();
            setBack(true);
            setPhase("open");
            later(() => setPhase("closing"), TIMINGS.backOnline);
            later(() => setPhase("leaving"), TIMINGS.backOnline + TIMINGS.close);
            later(() => { setPhase("hidden"); setOldest(null); setBack(false); }, TIMINGS.backOnline + TIMINGS.close + TIMINGS.gone);
        };
        const onOfflineData = (event) => {
            const at = event.detail?.at;
            if (at) setOldest((value) => (value === null ? at : Math.min(value, at)));
            show();
        };
        if (navigator.onLine === false) show();
        window.addEventListener("edp-offline-data", onOfflineData);
        window.addEventListener("offline", show);
        window.addEventListener("edp-online-data", hide);
        return () => {
            window.removeEventListener("edp-offline-data", onOfflineData);
            window.removeEventListener("offline", show);
            window.removeEventListener("edp-online-data", hide);
            clearTimers();
        };
    }, []);

    if (phase === "hidden") return null;

    const caption = back ? "De retour en ligne" : "Hors ligne";
    const title = back ? "Données à jour" : (oldest ? dateLabel(oldest) : "Pas de connexion");
    const body = back ? "" : "Mise à jour dès le retour du réseau";

    return createPortal(
        <div className="updates-island-anchor offline-island-anchor" aria-live="polite">
            <div className={`updates-island ${phase} type-${back ? "online" : "offline"}`} role="status" aria-label={`${caption}. ${title}`}>
                <span className="updates-island-glow" aria-hidden="true" />
                <span className="updates-island-logo" aria-hidden="true">
                    <EDPLogo id="offline-island-logo" />
                </span>
                <span className="updates-island-content">
                    <span className="updates-island-caption">
                        <span className="offline-island-dot" aria-hidden="true" />
                        {caption}
                    </span>
                    <span className="updates-island-title">{title}</span>
                    {body && <span className="updates-island-body">{body}</span>}
                </span>
            </div>
        </div>,
        document.body,
    );
}
