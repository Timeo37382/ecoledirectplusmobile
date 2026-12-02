
import { useState } from "react"
import { useNavigate } from "react-router-dom"

import BottomSheet from "./PopUps/BottomSheet";
import Copyleft from "../graphics/Copyleft"

import "./Policy.css";
import LineIcon from "../graphics/LineIcon";

/*
 * Mentions legales, politique de confidentialite et conditions d'utilisation
 * d'EDP Mobile.
 *
 * Chaque affirmation doit rester vraie au regard du code. En cas de
 * changement, mettre a jour ce texte, le disclaimer (Login/LoginDisclaimer.jsx)
 * et la date de revision ci-dessous :
 *   - relais : api/proxy.js, api/photo.js (rien d'enregistre) ;
 *   - limitation des essais : api/_lib/security.js (hachages, 10 a 15 min) ;
 *   - notifications : api/push.js (chiffrement, effacements, 30 j) ;
 *   - couleurs et reglages synchronises : api/prefs.js ;
 *   - appareil : src/utils/utils.js, src/App.jsx.
 */

const REVISION_DATE = "2 décembre 2026";
const PROJECT_URL = "https://github.com/Timeo37382/ecoledirectplusmobile";
const CONTACT_URL = `${PROJECT_URL}/issues`;

const ExternalLink = ({ href, children }) => <a className="external-link" href={href} target="_blank" rel="noopener noreferrer">{children}</a>;

export default function Policy({ onCloseNavigateURL }) {
    const navigate = useNavigate();

    // randomize the appariton order of the lead developpers (credits)
    const leadDeveloppers = [<a href="https://github.com/saumon-brule">Saumon Brulé</a>, <a href="https://github.com/truiteseche">Truite Séchée</a>];
    const [firstLeadDeveloppersDisplayedIdx, setFirstLeadDevelopperDisplayedIdx] = useState(Math.floor(Math.random() * 2));

    const legalNotice = <ul id="legal-notice">
        {/* ---------------------------------------------------------------- */}
        <h3 className="part-header">Mentions légales</h3>

        <h4 className="sub-header">Éditeur</h4>
        <li className="legal-content">EDP Mobile (edpmobile.fr) est un service gratuit, sans publicité, édité à titre non professionnel par un particulier, développeur indépendant. Conformément à l'article 6, III, 2 de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l'économie numérique, l'éditeur non professionnel peut ne pas publier son identité ; ses éléments d'identification sont connus de l'hébergeur.</li>
        <li className="legal-content">Directeur de la publication et contact : via le <ExternalLink href={CONTACT_URL}>dépôt GitHub d'EDP Mobile</ExternalLink> (onglet « Issues »). N'écris jamais ton mot de passe ni d'information personnelle dans un ticket : il est public.</li>
        <li className="legal-content">EDP Mobile est une version modifiée d'<ExternalLink href="https://github.com/Magic-Fishes/Ecole-Directe-Plus">Ecole Directe Plus</ExternalLink>, logiciel libre créé par le groupe Magic-Fish. <b>EDP Mobile n'est affilié ni à EcoleDirecte, ni à la société Aplim qui l'édite, ni à l'équipe officielle d'Ecole Directe Plus.</b> « EcoleDirecte » est une marque d'Aplim.</li>

        <h4 className="sub-header">Hébergement</h4>
        <li className="legal-content">Site et serveur : Vercel Inc., 440 N Barranca Avenue #4133, Covina, CA 91723, États-Unis (<ExternalLink href="https://vercel.com">vercel.com</ExternalLink>). Les fonctions serveur s'exécutent dans la région de Paris (France).</li>
        <li className="legal-content">Base de données (notifications, couleurs des matières et réglages) : Upstash, Inc., Californie, États-Unis (<ExternalLink href="https://upstash.com">upstash.com</ExternalLink>).</li>

        <hr />
        {/* ---------------------------------------------------------------- */}
        <h3 className="part-header">Politique de confidentialité</h3>

        <h4 className="sub-header">En bref</h4>
        <ul>
            <p className="legal-content"><LineIcon name="relay" /> Pour te connecter et afficher tes données, l'appli passe par notre serveur, qui relaie à EcoleDirecte <b>sans rien enregistrer</b>.</p>
            <p className="legal-content"><LineIcon name="bell" /> Seule l'option <b>« Notifications appli fermée »</b> conserve tes identifiants sur le serveur, chiffrés, et seulement tant qu'elle est activée.</p>
            <p className="legal-content"><LineIcon name="block" /> Aucun cookie, aucune publicité, aucune mesure d'audience, aucune revente de données.</p>
            <p className="legal-content"><LineIcon name="calculator" /> Les moyennes et statistiques sont calculées sur ton appareil.</p>
        </ul>

        <h4 className="sub-header">1. Qui est responsable de quoi ?</h4>
        <li className="legal-content">Pour les traitements faits par EDP Mobile (relais, notifications, couleurs des matières, réglages), le responsable du traitement est l'éditeur d'EDP Mobile, joignable comme indiqué dans les mentions légales.</li>
        <li className="legal-content">Tes données scolaires elles-mêmes (notes, devoirs, messages, vie scolaire...) appartiennent au système EcoleDirecte. Leur responsable de traitement est ton établissement scolaire, et Aplim est son sous-traitant (contact : rgpd@aplim.fr). EDP Mobile ne fait que les afficher, à ta demande, avec ton propre compte.</li>

        <h4 className="sub-header">2. Données traitées, pourquoi et combien de temps</h4>
        <li className="legal-content"><b>Connexion et consultation.</b> Ton identifiant, ton mot de passe, ton code de double authentification éventuel, ton jeton de session EcoleDirecte et les données scolaires que tu consultes (y compris ta photo) transitent par notre serveur, qui les transmet à EcoleDirecte et te renvoie la réponse. <i>Pourquoi :</i> ton navigateur ne peut pas joindre EcoleDirecte directement. <i>Base légale :</i> fournir le service que tu demandes. <i>Durée :</i> le temps de la requête ; rien n'est enregistré ni journalisé par notre code.</li>
        <li className="legal-content"><b>Protection contre les abus.</b> Pour bloquer les essais de mots de passe en série, le serveur compte les tentatives de connexion par adresse IP et par identifiant. Seul un hachage (empreinte non lisible) est stocké, jamais l'IP ni l'identifiant en clair. <i>Base légale :</i> intérêt légitime (sécurité des comptes et du service). <i>Durée :</i> 10 à 15 minutes.</li>
        <li className="legal-content"><b>Journaux techniques de l'hébergeur.</b> Vercel enregistre automatiquement, pour chaque requête, l'adresse IP, l'adresse demandée (qui peut contenir ton numéro de compte élève), la date et le résultat. <i>Base légale :</i> intérêt légitime (fonctionnement et sécurité). <i>Durée :</i> 1 heure sur l'offre utilisée.</li>
        <li className="legal-content"><b>Notifications appli fermée (facultatif, désactivé par défaut).</b> Si tu actives l'option, le serveur conserve : ton identifiant, ton mot de passe, ton code de double authentification éventuel, ton jeton de session, ton numéro de compte, l'adresse d'abonnement aux notifications de ton appareil, les types de notifications choisis, et les <b>numéros</b> des notes, devoirs, messages, documents et événements de vie scolaire (pas leur contenu) pour repérer les nouveautés. Toutes ces données sont chiffrées (AES-256-GCM) avant d'être stockées. Toutes les 15 minutes, le serveur se reconnecte à EcoleDirecte pour toi et t'envoie les nouveautés. <i>Base légale :</i> ton consentement, que tu retires à tout moment en désactivant l'option. <i>Durée :</i> jusqu'à ce que tu désactives l'option ou que tu te déconnectes, ce qui efface tout. Si EcoleDirecte refuse la reconnexion (mot de passe changé, double authentification), tes identifiants et ta session sont effacés immédiatement, et le reste au bout de 30 jours.</li>
        <li className="legal-content"><b>Couleurs des matières (facultatif).</b> Si tu personnalises les couleurs de l'emploi du temps, les noms de matières et leurs couleurs sont stockés sous ton numéro de compte haché, sans nom ni identifiant. Une modification n'est acceptée qu'après vérification auprès d'EcoleDirecte que la session donne bien accès à ce compte. <i>Base légale :</i> fournir le service demandé. <i>Durée :</i> tant que tu les utilises ; suppression sur demande.</li>
        <li className="legal-content"><b>Réglages de l'appli.</b> Pour retrouver les mêmes sur tous tes appareils, certains réglages (thème, filtres d'affichage, police, thème saisonnier, mode festif, mode streamer, flou de la photo, barème et badges) sont stockés chiffrés sous ton numéro de compte haché, sans nom ni identifiant. Les lire ou les modifier demande de prouver l'accès au compte auprès d'EcoleDirecte ; ton appareil reçoit ensuite une clé, dont le serveur ne garde que l'empreinte. <i>Base légale :</i> fournir le service demandé. <i>Durée :</i> 400 jours après la dernière utilisation ; suppression sur demande.</li>
        <li className="legal-content"><b>Sur ton appareil uniquement.</b> L'appli garde dans le stockage du navigateur ta session, tes autres réglages et, si tu coches « Rester connecté », tes identifiants, chiffrés avec une clé propre à ton appareil. « Se déconnecter » les efface ; « Effacer » dans les paramètres supprime tout. Ces données ne nous sont pas envoyées.</li>

        <h4 className="sub-header">3. Destinataires</h4>
        <li className="legal-content">Aucune donnée n'est vendue, louée ou partagée à des fins commerciales. Seuls y ont accès, chacun pour son rôle :</li>
        <li className="legal-content">— EcoleDirecte (Aplim), à qui tes requêtes sont transmises ;</li>
        <li className="legal-content">— Vercel Inc. (hébergement) et Upstash, Inc. (base de données), en tant que sous-traitants techniques. Upstash ne voit que des données chiffrées ;</li>
        <li className="legal-content">— le service de notification de ton appareil (Google Firebase Cloud Messaging sur Android, Apple sur iPhone et Mac), qui reçoit l'adresse d'abonnement et le texte des notifications <b>chiffré de bout en bout</b> : il ne peut pas le lire ;</li>
        <li className="legal-content">— cron-job.org et GitHub Actions déclenchent la vérification périodique ; ils ne reçoivent aucune donnée personnelle.</li>

        <h4 className="sub-header">4. Transferts hors de l'Union européenne</h4>
        <li className="legal-content">Vercel et Upstash sont des sociétés américaines. Toutes deux déclarent adhérer au cadre de protection des données UE–États-Unis (EU-U.S. Data Privacy Framework) et recourir aux clauses contractuelles types de la Commission européenne. Les services de notification de Google et d'Apple sont régis par leurs propres politiques.</li>

        <h4 className="sub-header">5. Sécurité</h4>
        <li className="legal-content">Échanges chiffrés (HTTPS) ; identifiants et sessions chiffrés au repos sur le serveur (AES-256-GCM), avec une clé conservée à part de la base ; limitation des tentatives de connexion ; serveur réservé à l'appli ; aucune journalisation de contenu par notre code ; contenu relayé isolé du site (protection contre l'injection de code) ; code source public et vérifiable. Aucun système n'est infaillible : n'utilise pas pour EcoleDirecte un mot de passe que tu utilises ailleurs.</li>

        <h4 className="sub-header">6. Mineurs</h4>
        <li className="legal-content">EDP Mobile est surtout utilisé par des élèves, souvent mineurs. Si tu as moins de 15 ans, l'activation des notifications appli fermée, qui repose sur ton consentement, nécessite aussi l'accord d'un de tes parents (article 45 de la loi Informatique et Libertés). Parles-en avec eux avant de l'activer.</li>

        <h4 className="sub-header">7. Tes droits</h4>
        <li className="legal-content">Tu disposes d'un droit d'accès, de rectification, d'effacement, de limitation, d'opposition et de portabilité sur tes données, et du droit de retirer ton consentement à tout moment.</li>
        <li className="legal-content">Le plus simple et le plus rapide : <b>désactive « Notifications appli fermée » ou déconnecte-toi</b>, ce qui efface immédiatement tes données du serveur. Pour toute autre demande (par exemple supprimer tes couleurs de matières ou tes réglages), contacte l'éditeur comme indiqué dans les mentions légales, sans écrire d'information personnelle dans un ticket public.</li>
        <li className="legal-content">Pour les données gérées par EcoleDirecte, adresse-toi à ton établissement scolaire. Tu peux aussi introduire une réclamation auprès de la <ExternalLink href="https://www.cnil.fr/fr/plaintes">CNIL</ExternalLink>.</li>

        <h4 className="sub-header">8. Cookies</h4>
        <li className="legal-content">EDP Mobile n'utilise aucun cookie ni traceur. Le stockage local du navigateur sert uniquement au fonctionnement de l'appli (session, réglages), ce qui ne nécessite pas de consentement.</li>

        <hr />
        {/* ---------------------------------------------------------------- */}
        <h3 className="part-header">Conditions d'utilisation</h3>
        <h4 className="sub-header">1. Objet</h4>
        <li className="legal-content">EDP Mobile est une interface alternative, gratuite et indépendante, pour consulter ton compte EcoleDirecte. Utiliser EDP Mobile, c'est accepter ces conditions et la politique de confidentialité ci-dessus.</li>
        <h4 className="sub-header">2. Ton compte EcoleDirecte</h4>
        <li className="legal-content">Tu te connectes avec tes propres identifiants EcoleDirecte, qui restent sous ta responsabilité. EDP Mobile ne crée aucun compte et ne donne accès qu'aux données que tu vois déjà sur EcoleDirecte. EcoleDirecte peut à tout moment modifier son fonctionnement ou limiter l'accès depuis des services tiers : EDP Mobile peut alors cesser de fonctionner, sans que ton compte EcoleDirecte soit affecté.</li>
        <h4 className="sub-header">3. Usages interdits</h4>
        <li className="legal-content">Il est interdit d'utiliser EDP Mobile ou son serveur pour accéder à un compte qui n'est pas le tien ou celui d'un enfant dont tu es responsable, pour essayer des mots de passe, pour contourner les limites du service, l'automatiser de façon abusive ou tenter d'y trouver ou exploiter des failles. Si tu découvres une faille, signale-la sans la divulguer publiquement (voir SECURITY.md sur le dépôt).</li>
        <h4 className="sub-header">4. Disponibilité et responsabilité</h4>
        <li className="legal-content">Le service est fourni « tel quel », sans garantie de disponibilité, d'exactitude ni d'absence d'erreur. Les informations affichées (notes, moyennes calculées, emploi du temps...) ne remplacent pas les documents officiels de ton établissement. Les notifications peuvent arriver en retard ou ne pas arriver. Il est déconseillé d'utiliser exclusivement EDP Mobile : certaines fonctions d'EcoleDirecte n'y sont pas disponibles. L'éditeur peut modifier, suspendre ou arrêter le service à tout moment.</li>
        <li className="legal-content">EDP Mobile est un projet personnel, gratuit et non professionnel. Malgré les mesures de sécurité décrites dans la politique de confidentialité, aucun système n'est à l'abri d'une faille, d'une panne ou d'une fuite de données, y compris chez les prestataires (Vercel, Upstash) ou chez EcoleDirecte. Tu utilises le service à tes propres risques et, dans toute la mesure permise par la loi, l'éditeur ne pourra être tenu responsable des dommages directs ou indirects résultant de son utilisation, d'une indisponibilité ou d'un accès non autorisé aux données. Cette limitation ne retire aucun des droits que la loi te reconnaît, notamment au titre du RGPD.</li>
        <li className="legal-content">En cas de violation de données susceptible de te concerner, l'éditeur s'engage à agir rapidement pour la contenir, à en informer la CNIL lorsque la loi l'exige et à prévenir les personnes concernées (par une notification, un message dans l'appli ou sur le dépôt GitHub) lorsque le risque est élevé, en indiquant ce qu'il faut faire, par exemple changer de mot de passe EcoleDirecte.</li>
        <h4 className="sub-header">5. Retours</h4>
        <li className="legal-content">L'envoi de retours depuis l'appli est désactivé pour le moment. Pour signaler un problème ou proposer une idée, utilise le <ExternalLink href={CONTACT_URL}>dépôt GitHub</ExternalLink>.</li>
        <h4 className="sub-header">6. Liens et services tiers</h4>
        <li className="legal-content">EDP Mobile contient des liens vers des sites tiers (EcoleDirecte, GitHub...) dont il n'est pas responsable ; leurs propres conditions s'appliquent.</li>
        <h4 className="sub-header">7. Modifications et droit applicable</h4>
        <li className="legal-content">Ces conditions et la politique de confidentialité peuvent évoluer ; la date de révision figure en bas de page, et l'avertissement de première connexion est remontré en cas de changement important. Elles sont régies par le droit français.</li>

        <hr />
        {/* ---------------------------------------------------------------- */}
        <h3 className="part-header">Crédits</h3>
        <li className="legal-content">EDP Mobile est basé sur Ecole Directe Plus, l'initiative du groupuscule Magic-Fish :<br /><br />
            Développeurs principaux d'Ecole Directe Plus :<br />
            - {leadDeveloppers[firstLeadDeveloppersDisplayedIdx]}<br />
            - {leadDeveloppers[leadDeveloppers.length - firstLeadDeveloppersDisplayedIdx - 1]}<br /><br />

            Autres contributeurs :<br />
            - <a href="https://github.com/akash02ab">akash02ab</a><br />
            - <a href="https://github.com/OeildeLynx31">OeildeLynx31</a><br />
            - <a href="https://github.com/Fefedu973">Fefedu973</a><br />
            - <a href="https://github.com/Beta-Way">Beta-Way</a><br />
            - <a href="https://github.com/xav35000">xav35000</a><br />
            - <a href="https://github.com/Vooxify">Vooxify</a><br />
            - <a href="https://github.com/Ewalwi">Ewalwi</a><br />
            - <a href="https://github.com/vexcited">Vexcited</a><br />
            - <a href="https://github.com/misieur">misieur</a><br />
            - <a href="https://github.com/FU0X0">FU0X0</a><br />
            - <a href="https://github.com/AldessScratch">Aldess</a><br />
            - <a href="https://github.com/M6a5x98">M6a5x98 </a><br />
            - <a href="https://github.com/mTxBeN">mTxBeN </a><br />
            <br />
            Services utilisés par EDP Mobile :<br />
            - EcoleDirecte (données scolaires)<br />
            - Vercel (hébergement)<br />
            - Upstash (base de données)<br />
            - Services de notification Google et Apple<br /><br />

            Dépendances principales :<br />
            - React, React Router<br />
            - Vite<br />
            - Floating UI<br />
            - DOMPurify<br />
            - CryptoJS<br />
            - date-fns<br />
            - web-push<br />
            - UUID<br />
            - Body Scroll Lock<br />
            - React Content Loader<br />
            - JsBarcode, qrcode-generator<br /><br />

            Remerciements spéciaux (Ecole Directe Plus) :<br />
            - Thon Humide<br />
            - Jackp0t<br />
            - Nickro_01290<br />
            - Cthyllax<br />
            - EcoleDirecte Neptunium<br />
            - <b>Internet</b><br />
        </li>
        <li className="legal-content">L'option d'accessibilité pour les personnes déficientes visuelles utilise la police <ExternalLink href="https://luciole-vision.com/">Luciole</ExternalLink>, distribuée sous licence <ExternalLink href="https://creativecommons.org/licenses/by/4.0/legalcode.fr">Creative Commons Attribution 4.0 International</ExternalLink> : Luciole © Laurent Bourcellier & Jonathan Perez.</li>
        <li className="legal-content">Code source d'EDP Mobile : <ExternalLink href={PROJECT_URL}>dépôt GitHub</ExternalLink>. Projet d'origine : <ExternalLink href="https://github.com/Magic-Fishes/Ecole-Directe-Plus">Ecole Directe Plus</ExternalLink>.</li>
        <hr />
        <h3 className="part-header">Licence (MIT)</h3>
        <li className="legal-content">Copyright (c) 2024 Magic-Fish<br /><br />
            Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the “Software”), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:<br /><br />
            The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.<br /><br />
            THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.</li>
        <li className="legal-content" style={{ listStyle: "none", marginBlock: "20px 2px" }}>Dernière révision le {REVISION_DATE}</li>
        <li className="legal-content" style={{ listStyle: "none", marginBlock: "2px 20px" }}>Contacter EDP Mobile : <a href={CONTACT_URL} target="_blank" rel="noopener noreferrer" style={{ color: "rgb(var(--text-color-alt))" }}>dépôt GitHub</a></li>
        <li id="copyleft-container">Copyleft <Copyleft id="copyleft" alt="Copyleft" width="13" height="13" /> {new Date().getFullYear()} EDP Mobile, d'après Ecole Directe Plus</li>
    </ul>


    const handleClose = (navigateURL) => {
        navigate(navigateURL, { replace: true });
    }

    return (
        <BottomSheet heading="Mentions légales" onClose={() => handleClose(onCloseNavigateURL)} >{legalNotice}</BottomSheet>
    )
}
