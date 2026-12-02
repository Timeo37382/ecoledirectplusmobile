import { useEffect, useState } from "react";

import { installAccepted, installSettled } from "../../utils/launchFlow";

import PopUp from "../generic/PopUps/PopUp";
import Button from "../generic/UserInputs/Button";

import "./LoginDisclaimer.css";

// Avertissement montre une seule fois, avant la premiere connexion. Le suffixe
// de version le remontre a tout le monde quand son contenu change.
const DISCLAIMER_KEY = "edp-login-disclaimer-seen-v4";

export function shouldShowLoginDisclaimer() {
    // Installation acceptee depuis le site : plus de pop-up sur le site.
    return !localStorage.getItem(DISCLAIMER_KEY) && !installAccepted();
}

/*
 * Chaque phrase doit rester vraie au regard du code :
 *   - connexion : api/proxy.js (relai, rien d'enregistre, region cdg1 = Paris) ;
 *   - appareil : src/utils/utils.js (cle propre a l'appareil) ;
 *   - notifications : api/push.js (identifiants + jeton chiffres, numeros des
 *     elements, texte des notifications chiffre 3 j, effacement a la
 *     desactivation ou a la deconnexion, identifiants effaces si EcoleDirecte
 *     refuse la reconnexion, appareil oublie apres 30 j de pause ; dans l'APK,
 *     texte lisible par Google) ;
 *   - Amis et duels : api/friends.js (non chiffres dans la base) ;
 *   - couleurs et reglages : api/prefs.js (numero de compte hache).
 */
export default function LoginDisclaimer({ onClose }) {
    const [closing, setClosing] = useState(false);
    // Sur le site, la pop-up d'installation passe d'abord : on attend qu'elle
    // soit reglee (refusee, ou rien a proposer).
    const [ready, setReady] = useState(installSettled);

    useEffect(() => {
        if (ready) return undefined;
        const onSettled = () => {
            if (installAccepted()) onClose();
            else setReady(true);
        };
        window.addEventListener("edp-install-popup-closed", onSettled);
        // Filet : jamais bloque si la pop-up d'installation n'est pas la.
        const fallback = setTimeout(() => { if (!window.__edpInstallPopUpActive) onSettled(); }, 4000);
        return () => {
            window.removeEventListener("edp-install-popup-closed", onSettled);
            clearTimeout(fallback);
        };
    }, [ready]);

    const acknowledge = () => {
        localStorage.setItem(DISCLAIMER_KEY, "1");
        // La pop-up d'installation attend ce signal pour s'afficher.
        window.dispatchEvent(new Event("edp-login-disclaimer-closed"));
        onClose();
    };

    if (!ready) return null;

    return (
        <PopUp className="login-disclaimer" type="info" defaultClosingCross={false} externalClosing={closing} onClose={acknowledge}>
            <h2 className="login-disclaimer-title">Avant de commencer</h2>
            <ul className="login-disclaimer-list">
                <li>
                    <strong>Projet indépendant.</strong> Cette appli n'est affiliée ni à Aplim, l'éditeur d'EcoleDirecte, ni à l'équipe officielle d'Ecole Directe Plus.
                </li>
                <li>
                    <strong>Connexion :</strong> tes identifiants passent par notre serveur (hébergé par Vercel, en France), qui les transmet à EcoleDirecte sans les enregistrer. Tes notes, messages et devoirs passent par ce même relais, sans y être conservés.
                </li>
                <li>
                    <strong>Sur ton appareil :</strong> de quoi te reconnecter y est gardé, protégé par une clé propre à l'appareil, ainsi que tes données consultées, pour le mode hors ligne. « Se déconnecter » les efface.
                </li>
                <li>
                    <strong>Notifications appli fermée</strong> (option à activer dans les paramètres) : tes identifiants et ta session sont alors stockés chiffrés sur notre serveur (base Upstash), pour vérifier tes nouveautés toutes les 5 à 15 min en général. Le serveur garde les numéros des notes, devoirs et messages, et le texte des notifications envoyées pendant 3 jours au plus (chiffré). Elles passent par Google ou Apple ; dans l'appli Android, Google peut techniquement en lire le texte.
                </li>
                <li>
                    <strong>Désactiver l'option ou te déconnecter efface du serveur les identifiants et notifications de cet appareil.</strong> Si EcoleDirecte refuse la reconnexion (mot de passe changé…), tes identifiants sont effacés aussitôt.
                </li>
                <li>
                    <strong>Amis (facultatif) :</strong> ouvrir l'onglet crée un profil (prénom et initiale du nom). Tes amis acceptés voient ton emploi du temps par défaut, et tes moyennes seulement si tu l'actives. Un duel montre ton estimation, puis ta note une fois terminé. Ces données ne sont pas chiffrées dans notre base, et te déconnecter n'efface pas le profil : un bouton de l'onglet le supprime.
                </li>
                <li>
                    <strong>Couleurs des matières et réglages :</strong> ils sont synchronisés entre tes appareils sur notre serveur avec ton numéro de compte haché, sans ton nom (réglages chiffrés).
                </li>
                <li>
                    Si tu as moins de 15 ans, parles-en à tes parents avant d'activer les notifications appli fermée ou d'utiliser les Amis.
                </li>
                <li>
                    <strong>Sans garantie.</strong> EDP Mobile est un projet personnel et gratuit, fourni tel quel. Malgré les précautions prises, aucun service n'est à l'abri d'une panne ou d'une fuite de données : tu l'utilises à tes propres risques, et l'éditeur n'est pas responsable des dommages qui en découleraient, dans les limites prévues par la loi. En cas de fuite, tu serais prévenu. N'utilise pas ton mot de passe EcoleDirecte ailleurs.
                </li>
            </ul>
            <Button className="login-disclaimer-button" onClick={() => setClosing(true)}>J'ai compris</Button>
        </PopUp>
    );
}
