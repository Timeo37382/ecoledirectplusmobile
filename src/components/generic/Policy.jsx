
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
 *   - notifications : api/push.js (chiffrement, rattrapage 3 j, renvoi 24 h,
 *     effacements, 30 j ; texte lisible par Google dans l'APK : sendFcm) ;
 *   - Amis et duels : api/friends.js, src/utils/friendsShare.js (non chiffre
 *     dans la base) ;
 *   - couleurs et reglages synchronises : api/prefs.js ;
 *   - appareil : src/utils/utils.js, src/utils/offlineCache.js, src/App.jsx ;
 *   - appli Android : AndroidManifest.xml, src/utils/appUpdate.js ;
 *   - ressources tierces : index.html, Charts.jsx, Notebook.jsx,
 *     Settings.jsx, PatchNotes.jsx, compte de demonstration (App.jsx) ;
 *   - rapports d'erreurs : adresses non configurees (App.jsx).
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
        <li className="legal-content">Base de données (notifications, Amis, couleurs des matières et réglages) : Upstash, Inc., Californie, États-Unis (<ExternalLink href="https://upstash.com">upstash.com</ExternalLink>).</li>
        <li className="legal-content">Appli Android et code source : GitHub, Inc., États-Unis (<ExternalLink href="https://github.com">github.com</ExternalLink>).</li>

        <hr />
        {/* ---------------------------------------------------------------- */}
        <h3 className="part-header">Politique de confidentialité</h3>

        <h4 className="sub-header">En bref</h4>
        <ul>
            <p className="legal-content"><LineIcon name="relay" /> Pour te connecter et afficher tes données, l'appli passe par notre serveur, qui relaie à EcoleDirecte <b>sans rien enregistrer</b>.</p>
            <p className="legal-content"><LineIcon name="bell" /> Seule l'option <b>« Notifications appli fermée »</b> conserve tes identifiants sur le serveur, chiffrés, et seulement tant qu'elle est activée.</p>
            <p className="legal-content"><LineIcon name="block" /> Aucun cookie, aucune publicité, aucune mesure d'audience, aucune revente de données.</p>
            <p className="legal-content"><LineIcon name="calculator" /> Les moyennes et statistiques sont calculées sur ton appareil. Tes moyennes ne le quittent que si tu choisis de les partager avec tes amis.</p>
            <p className="legal-content"><LineIcon name="swords" /> L'onglet <b>Amis</b> est facultatif : le profil est créé quand tu l'ouvres. Tes amis voient ton emploi du temps par défaut, et tes moyennes seulement si tu l'actives.</p>
        </ul>

        <h4 className="sub-header">1. Qui est responsable de quoi ?</h4>
        <li className="legal-content">Pour les traitements faits par EDP Mobile (relais, notifications, Amis et duels, couleurs des matières, réglages), le responsable du traitement est l'éditeur d'EDP Mobile, joignable comme indiqué dans les mentions légales.</li>
        <li className="legal-content">Tes données scolaires elles-mêmes (notes, devoirs, messages, vie scolaire...) appartiennent au système EcoleDirecte. Leur responsable de traitement est ton établissement scolaire, et Aplim est son sous-traitant (contact : rgpd@aplim.fr). EDP Mobile ne fait que les afficher, à ta demande, avec ton propre compte.</li>

        <h4 className="sub-header">2. Données traitées, pourquoi et combien de temps</h4>
        <li className="legal-content"><b>Connexion et consultation.</b> Ton identifiant, ton mot de passe, ton code de double authentification éventuel, ton jeton de session EcoleDirecte et les données scolaires que tu consultes (y compris ta photo) transitent par notre serveur, qui les transmet à EcoleDirecte et te renvoie la réponse. <i>Pourquoi :</i> ton navigateur ne peut pas joindre EcoleDirecte directement. <i>Base légale :</i> fournir le service que tu demandes. <i>Durée :</i> le temps de la requête ; rien n'est enregistré ni journalisé par notre code.</li>
        <li className="legal-content"><b>Protection contre les abus.</b> Pour bloquer les essais de mots de passe en série et les requêtes abusives, le serveur compte certaines requêtes par adresse IP, par identifiant, par compte ou par appareil. Seule une empreinte (hachage) est stockée, jamais l'IP ni l'identifiant en clair. <i>Base légale :</i> intérêt légitime (sécurité des comptes et du service). <i>Durée :</i> 10 à 15 minutes.</li>
        <li className="legal-content"><b>Journaux techniques de l'hébergeur.</b> Vercel enregistre automatiquement, pour chaque requête, l'adresse IP, l'adresse demandée (qui peut contenir ton numéro de compte élève), la date et le résultat. <i>Base légale :</i> intérêt légitime (fonctionnement et sécurité). <i>Durée :</i> 1 heure sur l'offre utilisée.</li>
        <li className="legal-content"><b>Notifications appli fermée (facultatif, désactivé par défaut).</b> Si tu actives l'option, le serveur conserve : ton identifiant, ton mot de passe, ton code de double authentification éventuel, ton jeton de session, ton numéro de compte, l'adresse d'abonnement aux notifications de ton appareil, les types de notifications choisis, et les <b>numéros</b> des notes, devoirs, messages, documents et événements de vie scolaire pour repérer les nouveautés. Le <b>texte des notifications</b> envoyées (il peut contenir une matière, une note, un expéditeur) est gardé 3 jours au plus, 40 notifications au plus, pour que l'appli rattrape celles qui ne sont pas arrivées ; celles dont l'envoi a échoué sont réessayées pendant 24 heures. Toutes ces données sont chiffrées (AES-256-GCM) avant d'être stockées. Régulièrement (en général toutes les 5 à 15 minutes), le serveur se reconnecte à EcoleDirecte pour toi, lit tes nouveautés et te les envoie. Si tu as un profil Amis, cette lecture met aussi à jour tes contrôles à venir et tes notes de duel (voir plus bas). <i>Base légale :</i> ton consentement, que tu retires à tout moment en désactivant l'option. <i>Durée :</i> jusqu'à ce que tu désactives l'option ou que tu te déconnectes sur cet appareil avec une connexion à Internet, ce qui efface ce qui concerne cet appareil. Si l'envoi échoue parce que l'appli a été désinstallée ou l'abonnement supprimé, tes identifiants sont effacés à la vérification suivante qui le détecte. Si EcoleDirecte refuse la reconnexion (mot de passe changé, double authentification), tes identifiants et ta session sont effacés immédiatement, et le reste au bout de 30 jours.</li>
        <li className="legal-content"><b>Amis (facultatif).</b> À la première ouverture de l'onglet Amis, le serveur crée un profil : un nom d'affichage réduit à ton <b>prénom et l'initiale de ton nom</b>, un code ami, tes choix de partage, tes points, tes demandes et tes amis. Il est rangé sous un numéro aléatoire, relié à l'empreinte de ton numéro de compte. Personne ne peut te chercher par ton nom : il faut ton code, et tu dois accepter la demande. Ton appareil reçoit une clé dont le serveur ne garde que l'empreinte (180 jours après la dernière utilisation). <i>Base légale :</i> fournir le service demandé. <i>Durée :</i> jusqu'à ce que tu le supprimes (bouton « Supprimer mon profil Amis » en bas de l'onglet), ce qui efface tout de suite le profil, ses liens d'amitié, ses partages et son lien avec ton compte. Les clés de tes autres appareils, devenues inutilisables, disparaissent à leur prochaine utilisation ou après 180 jours au plus.</li>
        <li className="legal-content"><b>Ce que tes amis voient.</b> <b>Ton emploi du temps</b> des deux prochaines semaines (horaires, matières, salles, cours annulés, sans les professeurs), <b>partagé par défaut</b> ; <b>tes moyennes</b> par matière et par période, avec le coefficient, le nombre de notes et les moyennes, minimum et maximum de la classe, <b>seulement si tu l'actives</b>. Jamais tes notes une par une, tes devoirs ni tes messages, sauf les notes de duel ci-dessous. Tes points de duel sont visibles de tes amis. Chaque partage se coupe dans l'onglet Amis : ce qui n'est plus partagé est effacé du serveur tout de suite. <i>Base légale :</i> fournir le service demandé ; ton consentement pour les moyennes. <i>Durée :</i> 30 jours après le dernier envoi.</li>
        <li className="legal-content"><b>Duels.</b> Pour trouver les contrôles en commun, la date et la matière de tes contrôles à venir sont envoyées au serveur, sans être affichées à tes amis comme une liste (30 jours après le dernier envoi). Un duel garde la matière, la date, les participants, leurs estimations et leur note sur 20, lue automatiquement dans EcoleDirecte ; les participants voient ton estimation, et ta note <b>une fois le duel terminé</b>. Les points sont virtuels : jamais d'argent ni de lot. <i>Base légale :</i> fournir le service demandé. <i>Durée :</i> 120 jours après la dernière mise à jour du duel. Si tu supprimes ton profil, tes estimations et tes notes en sont effacées ; les autres joueurs y voient « Ancien ami ».</li>
        <li className="legal-content"><b>Notifications des Amis.</b> Si les notifications appli fermée sont activées, jusqu'à 8 appareils abonnés peuvent être rattachés à ton profil pour recevoir demandes d'amis et duels.</li>
        <li className="legal-content"><b>Couleurs des matières (facultatif).</b> Si tu personnalises les couleurs de l'emploi du temps, les noms de matières et leurs couleurs sont stockés, sans chiffrement, sous ton numéro de compte haché, sans nom ni identifiant. Une modification n'est acceptée qu'après vérification auprès d'EcoleDirecte que la session donne bien accès à ce compte ; la lecture, elle, ne demande que le numéro de compte. <i>Base légale :</i> fournir le service demandé. <i>Durée :</i> tant que tu les utilises ; suppression sur demande.</li>
        <li className="legal-content"><b>Réglages de l'appli.</b> Pour retrouver les mêmes sur tous tes appareils, certains réglages (thème, filtres d'affichage, police, thème saisonnier, mode festif, mode streamer, flou de la photo, barème et badges) sont stockés chiffrés sous ton numéro de compte haché, sans nom ni identifiant. Les lire ou les modifier demande de prouver l'accès au compte auprès d'EcoleDirecte ; ton appareil reçoit ensuite une clé, dont le serveur ne garde que l'empreinte. <i>Base légale :</i> fournir le service demandé. <i>Durée :</i> 400 jours après la dernière utilisation ; suppression sur demande.</li>
        <li className="legal-content"><b>Sur ton appareil uniquement.</b> L'appli garde dans le stockage du navigateur ta session, tes réglages et de quoi te reconnecter (tes identifiants ou un jeton de reconnexion EcoleDirecte), chiffrés avec une clé propre à ton appareil. Pour le mode hors ligne, elle garde aussi pendant 60 jours au plus une copie des données consultées (notes, devoirs, emploi du temps, messages...), <b>non chiffrée par l'appli</b>. « Se déconnecter » efface la session, les identifiants et les copies hors ligne ; quelques éléments techniques (identifiant de l'appareil, clé Amis) peuvent rester. Pour tout supprimer, efface les données du site dans ton navigateur ou désinstalle l'appli. Ces copies ne nous sont pas envoyées.</li>
        <li className="legal-content"><b>Appli Android.</b> L'appli affiche le site et en garde une copie sur le téléphone pour démarrer sans réseau. Elle demande ou utilise : Internet ; les notifications ; le démarrage du téléphone (pour relancer les notifications) ; l'exception d'économie de batterie (seulement si tu l'acceptes) ; l'installation de mises à jour, que tu confirmes ; et l'appareil photo, uniquement pour scanner le QR code d'un ami : l'image est lue sur le téléphone et n'est pas envoyée. Pour savoir si une mise à jour existe, elle interroge GitHub, qui voit alors ton adresse IP.</li>
        <li className="legal-content"><b>Rapports d'erreurs et retours.</b> Les fonctions d'envoi sont désactivées : aucune adresse de destination n'est configurée, aucun rapport ne nous parvient, même si le réglage « Envoyer des rapports d'erreurs anonymes » est coché.</li>

        <h4 className="sub-header">3. Destinataires</h4>
        <li className="legal-content">Aucune donnée n'est vendue, louée ou partagée à des fins commerciales. Seuls y ont accès, chacun pour son rôle :</li>
        <li className="legal-content">— EcoleDirecte (Aplim), à qui tes requêtes sont transmises ;</li>
        <li className="legal-content">— Vercel Inc. (hébergement) et Upstash, Inc. (base de données), en tant que sous-traitants techniques. Dans la base Upstash, les identifiants, sessions, notifications et réglages sont chiffrés par notre serveur ; les profils Amis, ce que tu partages, les duels et les couleurs des matières ne le sont pas ;</li>
        <li className="legal-content">— tes amis acceptés et les participants de tes duels, pour ce qui est décrit ci-dessus ;</li>
        <li className="legal-content">— le service de notification de ton appareil (Google Firebase Cloud Messaging sur Android, Apple sur iPhone et Mac), qui reçoit l'adresse d'abonnement et les notifications. Sur le site ou l'appli web installée, leur texte est <b>chiffré de bout en bout</b> ; dans l'<b>appli Android (APK)</b>, il passe par Firebase sans ce chiffrement de bout en bout : Google peut techniquement le lire ;</li>
        <li className="legal-content">— Google Fonts (police de l'appli), jsDelivr (graphiques et confettis), YouTube (vidéo des anciennes notes de version, si tu les ouvres), ImgBB (photo du compte de démonstration) et GitHub (mises à jour de l'appli Android) : ton navigateur charge leurs fichiers directement, ils reçoivent donc ton adresse IP et des informations sur ton navigateur, mais aucune donnée scolaire ;</li>
        <li className="legal-content">— cron-job.org et GitHub Actions déclenchent la vérification périodique ; ils ne reçoivent aucune donnée scolaire ni identifiant.</li>

        <h4 className="sub-header">4. Transferts hors de l'Union européenne</h4>
        <li className="legal-content">Vercel et Upstash sont des sociétés américaines. Toutes deux déclarent adhérer au cadre de protection des données UE–États-Unis (EU-U.S. Data Privacy Framework) et recourir aux clauses contractuelles types de la Commission européenne. Google, Apple, GitHub, jsDelivr et ImgBB peuvent aussi traiter des données hors de l'Union européenne ; leurs propres politiques s'appliquent.</li>

        <h4 className="sub-header">5. Sécurité</h4>
        <li className="legal-content">Échanges chiffrés (HTTPS) ; identifiants, sessions, notifications et réglages chiffrés au repos sur le serveur (AES-256-GCM), avec une clé conservée à part de la base ; limitation des tentatives de connexion ; serveur réservé à l'appli ; aucune journalisation de contenu par notre code ; contenu relayé isolé du site (protection contre l'injection de code) ; code source public et vérifiable. Aucun système n'est infaillible : n'utilise pas pour EcoleDirecte un mot de passe que tu utilises ailleurs.</li>

        <h4 className="sub-header">6. Mineurs</h4>
        <li className="legal-content">EDP Mobile est surtout utilisé par des élèves, souvent mineurs. Si tu as moins de 15 ans, l'activation des notifications appli fermée, qui repose sur ton consentement, nécessite aussi l'accord d'un de tes parents (article 45 de la loi Informatique et Libertés). Il en va de même pour le partage de tes moyennes avec tes amis. Parles-en avec eux avant d'activer l'un ou l'autre, ou d'utiliser les Amis et les duels. N'ajoute que des personnes que tu connais, et ne publie pas ton code ami : tu peux en changer à tout moment, retirer un ami ou couper un partage.</li>

        <h4 className="sub-header">7. Tes droits</h4>
        <li className="legal-content">Tu disposes d'un droit d'accès, de rectification, d'effacement, de limitation, d'opposition et de portabilité sur tes données, et du droit de retirer ton consentement à tout moment.</li>
        <li className="legal-content">Le plus simple et le plus rapide : <b>désactive « Notifications appli fermée » ou déconnecte-toi</b> (connecté à Internet), ce qui efface du serveur les identifiants et notifications de cet appareil. Pour les Amis, coupe les partages, retire un ami ou <b>supprime ton profil</b> dans l'onglet. Se déconnecter <b>n'efface pas</b> le profil Amis, les duels, les couleurs ni les réglages. Pour toute autre demande (par exemple supprimer tes couleurs de matières ou tes réglages), contacte l'éditeur comme indiqué dans les mentions légales, sans écrire d'information personnelle dans un ticket public.</li>
        <li className="legal-content">Pour les données gérées par EcoleDirecte, adresse-toi à ton établissement scolaire. Tu peux aussi introduire une réclamation auprès de la <ExternalLink href="https://www.cnil.fr/fr/plaintes">CNIL</ExternalLink>.</li>

        <h4 className="sub-header">8. Cookies</h4>
        <li className="legal-content">EDP Mobile ne dépose aucun cookie ni traceur. Le stockage du navigateur sert uniquement au fonctionnement de l'appli (session, réglages, mode hors ligne), ce qui ne nécessite pas de consentement. Si tu ouvres une ancienne note de version contenant une vidéo, YouTube peut déposer ses propres cookies.</li>

        <hr />
        {/* ---------------------------------------------------------------- */}
        <h3 className="part-header">Conditions d'utilisation</h3>
        <h4 className="sub-header">1. Objet</h4>
        <li className="legal-content">EDP Mobile est une interface alternative, gratuite et indépendante, pour consulter ton compte EcoleDirecte, avec des fonctions en plus (notifications, Amis, duels). Utiliser EDP Mobile, c'est accepter ces conditions et la politique de confidentialité ci-dessus.</li>
        <h4 className="sub-header">2. Ton compte EcoleDirecte</h4>
        <li className="legal-content">Tu te connectes avec tes propres identifiants EcoleDirecte, qui restent sous ta responsabilité. EDP Mobile ne demande aucun autre compte et ne donne accès, dans EcoleDirecte, qu'aux données que tu y vois déjà ; l'onglet Amis y ajoute un profil et ce que tes amis choisissent de partager. EcoleDirecte peut à tout moment modifier son fonctionnement ou limiter l'accès depuis des services tiers : EDP Mobile peut alors cesser de fonctionner, sans que ton compte EcoleDirecte soit affecté.</li>
        <h4 className="sub-header">3. Usages interdits</h4>
        <li className="legal-content">Il est interdit d'utiliser EDP Mobile ou son serveur pour accéder à un compte qui n'est pas le tien ou celui d'un enfant dont tu es responsable, pour essayer des mots de passe, pour contourner les limites du service, l'automatiser de façon abusive ou tenter d'y trouver ou exploiter des failles. Si tu découvres une faille, signale-la sans la divulguer publiquement (voir SECURITY.md sur le dépôt).</li>
        <li className="legal-content">Amis et duels : n'ajoute que des personnes que tu connais ; ne harcèle personne, ne te fais pas passer pour un autre et ne diffuse pas ce que tes amis partagent avec toi. Les duels se jouent avec des points virtuels ; il est interdit d'y associer de l'argent ou un enjeu. L'éditeur peut supprimer un profil qui ne respecte pas ces règles.</li>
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
            - Services de notification Google (Firebase Cloud Messaging) et Apple<br />
            - GitHub (code source, appli Android, vérification périodique)<br />
            - cron-job.org (vérification périodique)<br />
            - Google Fonts, jsDelivr, YouTube, ImgBB (fichiers et médias)<br /><br />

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
            - JsBarcode, qrcode-generator, jsQR<br />
            - js-sha256<br />
            - Chart.js, tsParticles Confetti (via jsDelivr)<br />
            - Capacitor, Firebase Cloud Messaging, AndroidX, ZXing Android Embedded (appli Android)<br /><br />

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
