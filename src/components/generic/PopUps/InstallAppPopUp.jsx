import { useEffect, useState } from "react";
import { markInstallAccepted, markInstallSettled } from "../../../utils/launchFlow";
import { isOldAddress } from "./MovedPopUp";

import "./InstallAppPopUp.css";

/**
 * Pop-up "Installer EDP", sur telephone et sur ordinateur, sur toutes les
 * pages (avant : seulement / et /login, donc presque jamais vue avec la
 * connexion automatique).
 *
 * Aucune installation : c'est le raccourci "application web" du navigateur
 * (icone, fenetre a part, sans barre d'adresse).
 * - Navigateurs Chromium (Chrome, Edge, Samsung, Brave, Opera), telephone ou
 *   PC : bouton qui ouvre la fenetre d'installation du navigateur. On attend
 *   l'evenement "beforeinstallprompt" : sans lui, l'app est deja installee
 *   (ou pas installable) et on n'affiche rien.
 * - iPhone / iPad : Safari ne permet pas de le declencher, on montre les 3
 *   etapes du menu Partager.
 * - Safari sur Mac (17+) : Fichier > Ajouter au Dock.
 * - Autres navigateurs Android (Firefox...) : etapes via le menu.
 * - Firefox ordinateur : ne sait pas installer, rien.
 *
 * Jamais affichee : si l'app est deja ouverte en mode application, ou si
 * l'utilisateur l'a fermee recemment.
 */

const STORAGE_KEY = "edp-install-popup";
// Android : l'appli (APK) est proposee en premier, avec son propre "plus tard"
// (y compris a ceux qui ont deja le raccourci du site sur l'ecran d'accueil).
const APK_STORAGE_KEY = "edp-apk-popup";
const APK_URL = "https://github.com/Timeo37382/ecoledirectplusmobile/releases/latest/download/EDP-Mobile.apk";
const SNOOZE_DAYS = 3; // "Plus tard" : on repropose apres trois jours
const SHOW_DELAY_MS = 1200; // laisse la page apparaitre avant la pop-up

// En dev uniquement : ?install-platform=ios-safari | ios-other | android |
// android-chromium | desktop-chromium | desktop-safari pour tester chaque
// variante. Lu au chargement du module : la page d'accueil reecrit l'adresse.
const FORCED_PLATFORM = import.meta.env.DEV
    ? new URLSearchParams(window.location.search).get("install-platform")
    : null;
const PLATFORMS = ["ios-safari", "ios-other", "android", "android-chromium", "desktop-chromium", "desktop-safari"];

function isChromium() {
    const brands = navigator.userAgentData?.brands;
    if (Array.isArray(brands) && brands.some((brand) => /chromium/i.test(brand.brand))) return true;
    return /chrome|chromium|crios|edg\/|samsungbrowser|opr\//i.test(navigator.userAgent) && !/firefox|fxios/i.test(navigator.userAgent);
}

function detectPlatform() {
    if (PLATFORMS.includes(FORCED_PLATFORM)) return FORCED_PLATFORM;
    const ua = navigator.userAgent;
    // iPadOS se presente comme un Mac : on le reconnait a l'ecran tactile.
    const isIOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (isIOS) {
        const isSafari = !/crios|fxios|edgios|opios/i.test(ua);
        return isSafari ? "ios-safari" : "ios-other";
    }
    if (/android/i.test(ua)) {
        return isChromium() ? "android-chromium" : "android";
    }
    if (isChromium()) return "desktop-chromium";
    const safariVersion = parseInt(ua.match(/version\/(\d+)/i)?.[1] ?? "0", 10);
    if (/macintosh/i.test(ua) && /safari/i.test(ua) && safariVersion >= 17) return "desktop-safari";
    return "other";
}

// Ces navigateurs ont un vrai bouton d'installation : on ne montre la pop-up
// que lorsqu'ils le proposent.
const NEEDS_PROMPT = ["android-chromium", "desktop-chromium"];

function isNativeApk() {
    return Boolean(window.Capacitor?.isNativePlatform?.());
}

function isAlreadyInstalled() {
    return Boolean(
        window.navigator.standalone
        || window.matchMedia("(display-mode: standalone)").matches
        || window.Capacitor?.isNativePlatform?.(), // appli Android (APK)
    );
}

function isSnoozed(key = STORAGE_KEY) {
    try {
        const stored = JSON.parse(localStorage.getItem(key) ?? "null");
        if (!stored) return false;
        if (stored.never) return true;
        return Date.now() - stored.at < SNOOZE_DAYS * 24 * 60 * 60 * 1000;
    } catch {
        return false;
    }
}

function ShareIcon() {
    return (
        <svg className="install-step-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M8 10H6.5A1.5 1.5 0 0 0 5 11.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 17.5 10H16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
    );
}

function AddSquareIcon() {
    return (
        <svg className="install-step-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M12 8.5v7M8.5 12h7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
    );
}

function MenuDotsIcon() {
    return (
        <svg className="install-step-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="12" cy="5" r="2" fill="currentColor" />
            <circle cx="12" cy="12" r="2" fill="currentColor" />
            <circle cx="12" cy="19" r="2" fill="currentColor" />
        </svg>
    );
}

export default function InstallAppPopUp({ blocked = false }) {
    const [platform] = useState(detectPlatform);
    const [installEvent, setInstallEvent] = useState(() => window.__edpInstallPrompt ?? null);
    const [isVisible, setIsVisible] = useState(false);
    const [isClosing, setIsClosing] = useState(false);
    // Chrome annonce un peu apres le chargement s'il peut installer : on lui
    // laisse ce temps avant de conclure "rien a proposer".
    const [waitedForPrompt, setWaitedForPrompt] = useState(false);
    useEffect(() => {
        const timer = setTimeout(() => setWaitedForPrompt(true), 2500);
        return () => clearTimeout(timer);
    }, []);

    useEffect(() => {
        const onAvailable = () => setInstallEvent(window.__edpInstallPrompt ?? null);
        const onInstalled = () => close(false);
        window.addEventListener("edp-install-available", onAvailable);
        window.addEventListener("edp-app-installed", onInstalled);
        return () => {
            window.removeEventListener("edp-install-available", onAvailable);
            window.removeEventListener("edp-app-installed", onInstalled);
        };
    }, []);

    const isDesktop = platform.startsWith("desktop");
    const isAndroid = platform === "android" || platform === "android-chromium";
    // "Juste un raccourci" : l'ancienne proposition (raccourci du site).
    const [useShortcut, setUseShortcut] = useState(false);
    const [apkDownloaded, setApkDownloaded] = useState(false);
    const apkMode = isAndroid && !useShortcut;
    const standalone = Boolean(window.matchMedia("(display-mode: standalone)").matches);
    const canShow = isAndroid
        ? !isNativeApk() && !isSnoozed(APK_STORAGE_KEY)
        : platform !== "other"
            && (!NEEDS_PROMPT.includes(platform) || Boolean(installEvent) || Boolean(FORCED_PLATFORM))
            && !isAlreadyInstalled()
            && !isSnoozed();
    // Ancienne adresse : c'est la fenetre "EDP Mobile demenage" qui parle.
    const willShow = canShow && !isOldAddress();
    const shouldShow = willShow && !blocked;
    // Premiere pop-up du site : "Avant de commencer" (et le guide des
    // notifications) attendent qu'elle soit reglee.
    useEffect(() => {
        window.__edpInstallPopUpActive = willShow;
        const undecided = NEEDS_PROMPT.includes(platform) && !installEvent && !waitedForPrompt && !isAlreadyInstalled() && !isNativeApk();
        if (!willShow && !undecided) {
            markInstallSettled();
            window.dispatchEvent(new Event("edp-install-popup-closed"));
        }
    }, [willShow, waitedForPrompt]);

    useEffect(() => {
        if (!shouldShow) return undefined;
        const timer = setTimeout(() => setIsVisible(true), SHOW_DELAY_MS);
        return () => clearTimeout(timer);
    }, [shouldShow]);

    function close(remember = true, never = false) {
        if (remember) {
            localStorage.setItem(isAndroid ? APK_STORAGE_KEY : STORAGE_KEY, JSON.stringify({ at: Date.now(), never }));
        }
        setIsClosing(true);
        setTimeout(() => {
            setIsVisible(false);
            setIsClosing(false);
            window.__edpInstallPopUpActive = false;
            markInstallSettled();
            window.dispatchEvent(new Event("edp-install-popup-closed"));
        }, 300);
    }

    async function install() {
        if (!installEvent) return;
        installEvent.prompt();
        const choice = await installEvent.userChoice.catch(() => null);
        window.__edpInstallPrompt = null;
        setInstallEvent(null);
        // Accepte : plus jamais (et plus d'autre pop-up). Refuse : comme "Plus tard".
        if (choice?.outcome === "accepted") markInstallAccepted();
        close(true, choice?.outcome === "accepted");
    }

    if (!isVisible) return null;

    const steps = platform === "desktop-safari"
        ? [
            <>Dans la barre de menus, ouvre <strong>Fichier</strong></>,
            <>Choisis <strong>Ajouter au Dock</strong></>,
            <>Confirme avec <strong>Ajouter</strong></>,
        ]
        : platform === "desktop-chromium"
        ? [
            <>Clique sur l'icône <strong>Installer</strong> à droite de la barre d'adresse</>,
            <>Ou ouvre le menu <MenuDotsIcon /> et cherche <strong>Installer</strong></>,
            <>Confirme avec <strong>Installer</strong></>,
        ]
        : platform === "ios-safari" || platform === "ios-other"
        ? [
            <>Touche <strong>Partager</strong> <ShareIcon /> {platform === "ios-safari" ? "en bas de Safari" : "dans le menu du navigateur"}</>,
            <>Choisis <strong>Sur l'écran d'accueil</strong> <AddSquareIcon /></>,
            <>Touche <strong>Ajouter</strong> en haut à droite</>,
        ]
        : [
            <>Ouvre le menu du navigateur <MenuDotsIcon /></>,
            <>Choisis <strong>Ajouter à l'écran d'accueil</strong> ou <strong>Installer</strong></>,
            <>Confirme avec <strong>Ajouter</strong></>,
        ];

    return (
        <div className={`install-popup-backdrop${isDesktop ? " desktop" : ""}${isClosing ? " closing" : ""}`} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
            <section className={`install-popup${isDesktop ? " desktop" : ""}${isClosing ? " closing" : ""}`} role="dialog" aria-modal="true" aria-labelledby="install-popup-title">
                <button type="button" className="install-popup-close" onClick={() => close()} aria-label="Fermer">✕</button>

                {apkMode ? (
                    <>
                        <div className="install-popup-header">
                            <img src="/images/EDP-logo-192.png" alt="" className="install-popup-icon" />
                            <div>
                                <h2 id="install-popup-title">{standalone ? "Passe à l'appli Android" : "Installe l'appli EDP Mobile"}</h2>
                                <p>Notifications plus fiables (reçues par l'appli, pas par Chrome) et réglages du téléphone en un toucher. Gratuit, sans Play Store.</p>
                            </div>
                        </div>

                        <a className="install-popup-primary install-popup-download" href={APK_URL} onClick={() => { setApkDownloaded(true); markInstallAccepted(); }}>
                            {apkDownloaded ? "Télécharger à nouveau" : "Télécharger l'appli Android"}
                        </a>

                        <ol className="install-popup-steps">
                            {[
                                <>Ouvre le fichier <strong>EDP-Mobile.apk</strong> téléchargé</>,
                                <>Si Android le demande, <strong>autorise l'installation</strong> depuis ton navigateur</>,
                                <>Ouvre <strong>EDP Mobile</strong> et connecte-toi</>,
                            ].map((step, index) => (
                                <li key={index} style={{ "--order": index }}>
                                    <span className="install-step-number">{index + 1}</span>
                                    <span className="install-step-text">{step}</span>
                                </li>
                            ))}
                        </ol>

                        {!standalone && (
                            <button type="button" className="install-popup-link" onClick={() => setUseShortcut(true)}>
                                Ou juste un raccourci du site, sans téléchargement
                            </button>
                        )}

                        <div className="install-popup-secondary">
                            <button type="button" onClick={() => close()}>Plus tard</button>
                            <button type="button" onClick={() => close(true, true)}>Ne plus afficher</button>
                        </div>
                    </>
                ) : (<>
                <div className="install-popup-header">
                    <img src="/images/EDP-logo-192.png" alt="" className="install-popup-icon" />
                    <div>
                        <h2 id="install-popup-title">{isDesktop ? "Installe EDP sur ton ordinateur" : "Mets EDP sur ton écran d'accueil"}</h2>
                        <p>{isDesktop
                            ? "Une vraie fenêtre d'app, lancée depuis le bureau ou la barre des tâches. Rien à télécharger."
                            : "Une icône comme une vraie app, en plein écran. Rien à télécharger, pas de store."}</p>
                    </div>
                </div>

                {installEvent ? (
                    <button type="button" className="install-popup-primary" onClick={install}>
                        {isDesktop ? "Installer l'application" : "Ajouter à l'écran d'accueil"}
                    </button>
                ) : (
                    <>
                        <ol className="install-popup-steps">
                            {steps.map((step, index) => (
                                <li key={index} style={{ "--order": index }}>
                                    <span className="install-step-number">{index + 1}</span>
                                    <span className="install-step-text">{step}</span>
                                </li>
                            ))}
                        </ol>
                        {platform === "ios-other" && <p className="install-popup-hint">Astuce : c'est plus simple depuis <strong>Safari</strong>.</p>}
                    </>
                )}

                <div className="install-popup-secondary">
                    <button type="button" onClick={() => close()}>Plus tard</button>
                    <button type="button" onClick={() => close(true, true)}>Ne plus afficher</button>
                </div>

                {platform === "ios-safari" && !installEvent && <span className="install-popup-arrow" aria-hidden="true" />}
                </>)}
            </section>
        </div>
    );
}
