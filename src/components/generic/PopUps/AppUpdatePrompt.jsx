import { useEffect, useState } from "react";

import { checkForAppUpdate, installAppUpdate, snoozeAppUpdate } from "../../../utils/appUpdate";

import "./InstallAppPopUp.css";

/**
 * Appli Android : "Nouvelle version disponible" au lancement (voir
 * utils/appUpdate.js). Un toucher : telechargement avec progression, puis la
 * fenetre d'installation d'Android (seule etape qu'Android impose).
 */
export default function AppUpdatePrompt({ blocked = false }) {
    const [update, setUpdate] = useState(null);
    const [isVisible, setIsVisible] = useState(false);
    const [isClosing, setIsClosing] = useState(false);
    const [state, setState] = useState("idle"); // idle | downloading | permission | installing | error
    const [percent, setPercent] = useState(0);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;
        const timer = setTimeout(() => {
            checkForAppUpdate().then((result) => {
                if (!cancelled && result) setUpdate(result);
            });
        }, 2500);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, []);

    useEffect(() => {
        if (update && !blocked) setIsVisible(true);
    }, [update, blocked]);

    // Parametres > "Rechercher une mise a jour" : sans cache ni "plus tard".
    useEffect(() => {
        const onManualCheck = () => {
            checkForAppUpdate({ ignoreSnooze: true, fresh: true }).then((result) => {
                window.dispatchEvent(new CustomEvent("edp-app-update-result", { detail: result }));
                if (result) {
                    setState("idle");
                    setUpdate(result);
                    setIsClosing(false);
                    setIsVisible(true);
                }
            });
        };
        window.addEventListener("edp-check-app-update", onManualCheck);
        return () => window.removeEventListener("edp-check-app-update", onManualCheck);
    }, []);

    // Retour des reglages "installer des applis" : on reprend l'installation.
    useEffect(() => {
        if (state !== "permission") return undefined;
        const onVisible = () => {
            if (document.visibilityState === "visible") start();
        };
        document.addEventListener("visibilitychange", onVisible);
        return () => document.removeEventListener("visibilitychange", onVisible);
    }, [state]);

    function close(snooze = true) {
        if (snooze && update) snoozeAppUpdate(update.latest.version);
        setIsClosing(true);
        setTimeout(() => {
            setIsVisible(false);
            setIsClosing(false);
        }, 300);
    }

    async function start() {
        if (!update) return;
        setError("");
        setState("downloading");
        try {
            const status = await installAppUpdate(update.latest.url, setPercent);
            setState(status === "needs-permission" ? "permission" : "installing");
        } catch (failure) {
            setError(failure?.message || "Mise à jour impossible.");
            setState("error");
        }
    }

    if (!isVisible || !update) return null;

    const busy = state === "downloading";
    const label = {
        idle: "Mettre à jour",
        downloading: `Téléchargement… ${percent} %`,
        permission: "Autorise EDP Mobile, puis reviens ici",
        installing: "Touche « Mettre à jour » dans la fenêtre d'Android",
        error: "Réessayer",
    }[state];

    return (
        <div className={`install-popup-backdrop${isClosing ? " closing" : ""}`} onClick={(event) => { if (event.target === event.currentTarget && !busy) close(); }}>
            <section className={`install-popup${isClosing ? " closing" : ""}`} role="dialog" aria-modal="true" aria-labelledby="app-update-title">
                {!busy && <button type="button" className="install-popup-close" onClick={() => close()} aria-label="Fermer">✕</button>}

                <div className="install-popup-header">
                    <img src="/images/EDP-logo-192.png" alt="" className="install-popup-icon" />
                    <div>
                        <h2 id="app-update-title">Nouvelle version {update.latest.version}</h2>
                        <p>{update.latest.notes || "Une mise à jour de l'appli est disponible."} (tu as la {update.current})</p>
                    </div>
                </div>

                <button
                    type="button"
                    className="install-popup-primary app-update-button"
                    onClick={start}
                    disabled={busy}
                    style={{ "--progress": `${state === "downloading" ? percent : 0}%` }}
                >
                    {label}
                </button>

                {state === "permission" && (
                    <p className="install-popup-hint">Android demande, une seule fois, d'autoriser EDP Mobile à installer ses mises à jour. Active l'option, puis reviens : l'installation reprend toute seule.</p>
                )}
                {error && <p className="install-popup-hint app-update-error">{error}</p>}

                {!busy && (
                    <div className="install-popup-secondary">
                        <button type="button" onClick={() => close()}>Plus tard</button>
                    </div>
                )}
            </section>
        </div>
    );
}
