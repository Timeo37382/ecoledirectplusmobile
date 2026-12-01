import { StrictMode } from "react";
import { createRoot } from "react-dom/client"
import DOMNotification from "./components/generic/PopUps/Notification";
import App from "./App";
import { getOS } from "./utils/utils";
import { installIosTapFix } from "./utils/iosTapFix";
import { announceOfflineData, announceOnlineData, cachedResponse, offlineKey, rememberResponse } from "./utils/offlineCache";
import OfflineBanner from "./components/generic/OfflineBanner";

// iPhone : un toucher net produit toujours un clic (voir utils/iosTapFix.js).
installIosTapFix();

// Lien d'invitation d'un ami (?ami=CODE) : garde jusqu'a la page Amis, meme
// s'il faut d'abord se connecter (voir components/app/Friends).
try {
    const pendingFriendCode = new URLSearchParams(window.location.search).get("ami");
    if (pendingFriendCode && /^[A-Za-z0-9-]{6,12}$/.test(pendingFriendCode)) {
        localStorage.setItem("edp-pending-friend-code", pendingFriendCode);
    }
} catch {
    // stockage indisponible : le lien marchera seulement si deja connecte
}

// Appli Android (APK) : pas de zoom a deux doigts, comme une appli native.
// (Le site dans un navigateur garde le zoom, utile pour l'accessibilite.)
if (window.Capacitor?.isNativePlatform?.()) {
    document.querySelector('meta[name="viewport"]')?.setAttribute(
        "content",
        "width=device-width, initial-scale=1.0, maximum-scale=1.0, minimum-scale=1.0, user-scalable=no, viewport-fit=cover",
    );
}
// import reportWebVitals from './reportWebVitals';

// import { HelmetProvider } from 'react-helmet';

/*
 * NOTE : un <iframe> cache (srcDoc + IframeRequestLinker) etait monte ici.
 *
 * Il n'etait plus utilise nulle part : edpFetch ci-dessous fait un fetch()
 * classique, et rien dans le projet ne se servait de `iframeRequest` en dehors
 * de sa propre instanciation. C'etait un vestige d'un ancien mecanisme de
 * requetes.
 *
 * Il faisait en outre planter l'ancienne coquille Android (Tauri), retiree
 * depuis le passage en PWA.
 */

const splashScreen = document.getElementById("loading-start");

// Jeton du compte de demonstration (voir fakeLogin dans App.jsx).
const GUEST_TOKEN = "thisisafaketoken";

function isGuestRequest(fetchParams) {
    const headers = fetchParams?.headers;
    if (!headers) {
        return false;
    }
    const token = headers instanceof Headers ? headers.get("X-Token") : headers["X-Token"];
    return token === GUEST_TOKEN;
}

function requestToken(fetchParams) {
    const headers = fetchParams?.headers;
    if (!headers) return undefined;
    return headers instanceof Headers ? headers.get("X-Token") : headers["X-Token"];
}

/** Copie gardee sur l'appareil, au format attendu par l'appli (jeton actuel garde). */
async function offlineCopy(key, fetchParams, dataType) {
    const entry = await cachedResponse(key);
    if (!entry) return null;
    announceOfflineData(entry.at);
    const json = { ...entry.json, token: requestToken(fetchParams) || entry.json.token };
    return dataType === "json" ? json : JSON.stringify(json);
}

async function edpFetch(url, fetchParams, dataType) {
    // Le compte invite lit ses donnees dans src/data : inutile (et nuisible) de
    // contacter EcoleDirecte avec un faux jeton. Sans ce court-circuit, l'echec
    // de la requete laissait les pages en squelette de chargement et declenchait
    // la banniere "Installez EDP Unblock". Le code 49969 est celui que les
    // fonctions de fetch d'App.jsx reconnaissent comme "donnees invite".
    if (isGuestRequest(fetchParams)) {
        const fakeResponse = { code: 49969, token: GUEST_TOKEN, data: {} };
        return dataType === "json" ? fakeResponse : JSON.stringify(fakeResponse);
    }
    // Mode hors ligne (utils/offlineCache.js) : les lectures reussies sont
    // gardees ; sans reseau, on relit la derniere copie.
    const key = offlineKey(url, fetchParams);
    if (key && navigator.onLine === false) {
        const copy = await offlineCopy(key, fetchParams, dataType);
        if (copy !== null) return copy;
    }
    try {
        const response = await fetch(url, fetchParams);
        const value = await response[dataType]();
        if (key) {
            let json = value;
            if (dataType !== "json") {
                try {
                    json = JSON.parse(value);
                } catch {
                    json = null;
                }
            }
            if (json?.code === 200) {
                announceOnlineData();
                rememberResponse(key, json).catch(() => {});
            }
        }
        return value;
    } catch (error) {
        if (key && error?.name !== "AbortError") {
            const copy = await offlineCopy(key, fetchParams, dataType);
            if (copy !== null) return copy;
            if (error instanceof TypeError) {
                announceOfflineData(null);
                throw new Error("Hors ligne : pas encore enregistré sur ce téléphone. Ce sera fait à ta prochaine connexion.");
            }
        }
        throw error;
    }
}

// L'ecran de lancement reste jusqu'a ce que l'appli ait vraiment quelque chose
// a l'ecran (avant : retire avant meme le premier rendu, on voyait un fond vide
// puis le contenu apparaitre d'un coup). 3 s au plus.
function hideSplashWhenReady() {
    if (!splashScreen) return;
    const startedAt = performance.now();
    const root = document.getElementById("root");
    const isReady = () => {
        const content = root?.querySelector("main, form, #login, .login, #landing-page, #pop-up, h1");
        return Boolean(content && content.getBoundingClientRect().height > 0);
    };
    const check = () => {
        if (isReady() || performance.now() - startedAt > 3000) {
            // Deux images d'avance : le contenu est peint avant le fondu.
            requestAnimationFrame(() => requestAnimationFrame(() => {
                splashScreen.classList.add("fade-out");
                setTimeout(() => splashScreen.remove(), 500);
            }));
            return;
        }
        requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
}
hideSplashWhenReady();

createRoot(document.getElementById("root")).render(
    <StrictMode>
        <DOMNotification>
            {/* <HelmetProvider> */}
                <App edpFetch={edpFetch} />
                <OfflineBanner />
            {/* </HelmetProvider> */}
        </DOMNotification>
    </StrictMode>
);

// reportWebVitals(console.log);
