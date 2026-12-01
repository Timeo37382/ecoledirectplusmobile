/**
 * Ordre des pop-ups au lancement du site : d'abord l'installation de l'appli
 * (InstallAppPopUp), puis, si elle est refusee, "Avant de commencer"
 * (LoginDisclaimer). Installation acceptee : plus aucune pop-up sur le site.
 */

const ACCEPTED_KEY = "edp-install-accepted";

export function markInstallAccepted() {
    localStorage.setItem(ACCEPTED_KEY, "1");
}

export function installAccepted() {
    return localStorage.getItem(ACCEPTED_KEY) === "1";
}

/** La pop-up d'installation est reglee (refusee, acceptee ou rien a proposer). */
export function markInstallSettled() {
    window.__edpInstallSettled = true;
}

export function installSettled() {
    return window.__edpInstallSettled === true;
}
