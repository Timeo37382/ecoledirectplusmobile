import { useEffect, useState } from "react";

import "./InstallAppPopUp.css";

/**
 * EDP Mobile a demenage sur www.edpmobile.fr. Sur l'ancienne adresse (site
 * ou raccourci installe), on le dit et on propose d'y aller. Pas dans l'APK :
 * elle passe a la nouvelle adresse avec sa mise a jour.
 */

export const NEW_ORIGIN = "https://www.edpmobile.fr";
const OLD_HOSTS = ["ecoledirectplusmobile.vercel.app"];
const SNOOZE_KEY = "edp-moved-snooze";
const SNOOZE_MS = 24 * 3600_000;

export function isOldAddress() {
    return OLD_HOSTS.includes(window.location.hostname) && !window.Capacitor?.isNativePlatform?.();
}

export default function MovedPopUp() {
    const [isVisible, setIsVisible] = useState(false);
    const [isClosing, setIsClosing] = useState(false);

    useEffect(() => {
        if (!isOldAddress()) return undefined;
        const snoozed = Number(localStorage.getItem(SNOOZE_KEY) ?? 0);
        if (Date.now() - snoozed < SNOOZE_MS) return undefined;
        const timer = setTimeout(() => setIsVisible(true), 1200);
        return () => clearTimeout(timer);
    }, []);

    if (!isVisible) return null;

    const close = () => {
        localStorage.setItem(SNOOZE_KEY, String(Date.now()));
        setIsClosing(true);
        setTimeout(() => setIsVisible(false), 300);
    };
    const target = `${NEW_ORIGIN}${window.location.pathname.startsWith("/app") ? "/app" : "/"}`;

    return (
        <div className={`install-popup-backdrop${isClosing ? " closing" : ""}`} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
            <section className={`install-popup${isClosing ? " closing" : ""}`} role="dialog" aria-modal="true" aria-labelledby="moved-title">
                <button type="button" className="install-popup-close" onClick={close} aria-label="Fermer">✕</button>
                <div className="install-popup-header">
                    <img src="/images/EDP-logo-192.png" alt="" className="install-popup-icon" />
                    <div>
                        <h2 id="moved-title">EDP Mobile déménage</h2>
                        <p>Nouvelle adresse : <strong>edpmobile.fr</strong></p>
                    </div>
                </div>
                <ol className="install-popup-steps">
                    {[
                        <>Ouvre <strong>edpmobile.fr</strong> et reconnecte-toi (une seule fois)</>,
                        <>Si tu avais un raccourci sur l'écran d'accueil, ajoute celui de la nouvelle adresse et supprime l'ancien</>,
                        <>Réactive <strong>« Recevoir même appli fermée »</strong> dans les paramètres</>,
                    ].map((step, index) => (
                        <li key={index} style={{ "--order": index }}>
                            <span className="install-step-number">{index + 1}</span>
                            <span className="install-step-text">{step}</span>
                        </li>
                    ))}
                </ol>
                <a className="install-popup-primary" href={target}>Aller sur edpmobile.fr</a>
                <div className="install-popup-secondary">
                    <button type="button" onClick={close}>Plus tard</button>
                </div>
            </section>
        </div>
    );
}
