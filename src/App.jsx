import { useState, useEffect, useRef, createContext, useMemo, lazy, Suspense } from "react";
import {
    Navigate,
    createBrowserRouter,
    RouterProvider
} from "react-router-dom";

import { getISODate, sendToWebhook, removeAccents } from "./utils/utils";

import "./App.css";

import Root from "./components/Root";
import Login from "./components/Login/Login";
import ErrorPage from "./components/Errors/ErrorPage";
import Canardman from "./components/Canardman/Canardman";
import AppLoading from "./components/generic/Loading/AppLoading";
import LandingPage from "./components/LandingPage/LandingPage";
import EdpUnblock from "./components/EdpUnblock/EdpUnblock"
import { useCreateNotification } from "./components/generic/PopUps/Notification";
import { getGradeValue, calcAverage, findCategory, calcCategoryAverage, calcGeneralAverage, formatSkills, safeParseFloat, calcClassGeneralAverage, calcClassAverage } from "./utils/gradesTools";
import { areOccurenciesEqual, createUserLists, encrypt, decrypt, getBrowser } from "./utils/utils";
import { getCurrentSchoolYear } from "./utils/date";
import { NOTIFICATION_TYPES, buildSnapshot, diffSnapshots, readSnapshot, writeSnapshot, readFeed, writeFeed, notifyEvents } from "./utils/notifications";
import { initNativePush, isServerPushActiveFor, kickServerCheckIfStale } from "./utils/push";
import { syncNativeNotificationPermission } from "./utils/notifications";
import { rememberDefaultSubjectColors } from "./utils/subjectColors";
import { clearOfflineCache } from "./utils/offlineCache";
import { clearSettingsSync, queueSettingChange, SETTINGS_CHANGED_EVENT, syncAccountSettings, SYNCED_SETTINGS } from "./utils/settingsSync";
import { reportDuelGrades, shareUpcomingTests } from "./utils/duels";
import { registerFriendsDevice, shareGradesWithFriends, shareTimetableWithFriends } from "./utils/friendsShare";
import { apiRoot, bodyContentType, isProxyTransport, setTransport, TRANSPORT, SESSION_IDENTITY, SESSION_IDENTITY_HEADER, MOBILE_API_VERSION, setSessionIdentity } from "./utils/api";
import EdpuLogo from "./components/graphics/EdpuLogo";
import { tr } from "date-fns/locale";

// CODE-SPLITTING - DYNAMIC IMPORTS
const Lab = lazy(() => import("./components/app/CoreApp").then((module) => { return { default: module.Lab } }));
const Museum = lazy(() => import("./components/app/CoreApp").then((module) => { return { default: module.Museum } }));
const UnsubscribeEmails = lazy(() => import("./components/app/CoreApp").then((module) => { return { default: module.UnsubscribeEmails } }));
const Header = lazy(() => import("./components/app/CoreApp").then((module) => { return { default: module.Header } }));
const Dashboard = lazy(() => import("./components/app/CoreApp").then((module) => { return { default: module.Dashboard } }));
const Grades = lazy(() => import("./components/app/CoreApp").then((module) => { return { default: module.Grades } }));
const Homeworks = lazy(() => import("./components/app/CoreApp").then((module) => { return { default: module.Homeworks } }));
const Timetable = lazy(() => import("./components/app/CoreApp").then((module) => { return { default: module.Timetable } }));
const Messaging = lazy(() => import("./components/app/CoreApp").then((module) => { return { default: module.Messaging } }));
const Settings = lazy(() => import("./components/app/CoreApp").then((module) => { return { default: module.Settings } }));
const Account = lazy(() => import("./components/app/CoreApp").then((module) => { return { default: module.Account } }));
const SchoolLife = lazy(() => import("./components/app/CoreApp").then((module) => { return { default: module.SchoolLife } }));
const Documents = lazy(() => import("./components/app/CoreApp").then((module) => { return { default: module.Documents } }));
const Friends = lazy(() => import("./components/app/CoreApp").then((module) => { return { default: module.Friends } }));
const Feedback = lazy(() => import("./components/app/CoreApp").then((module) => { return { default: module.Feedback } }));
const LoginBottomSheet = lazy(() => import("./components/app/CoreApp").then((module) => { return { default: module.LoginBottomSheet } }));


function consoleLogEDPLogo() {
    console.log(`%c
                   /%&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&    
               #&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&    
            /&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&    
           &&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&    
         /&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&    
         %&&&&%/                                            
        /&&/                                                
        %/    /#&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&    
           /%&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&    
          %&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&    
         %&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&    
        (&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&    
        &&&&&&&&&&&&/                                       
        &&&&&&&&&&&&\\                                       
        (&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&    
         %&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&    
          %&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&    
           \\&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&    
              \\%&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&&    
    
                Looking for curious minds. Are you in?      
          https://github.com/Magic-Fishes/Ecole-Directe-Plus 
`, `color: ${window.matchMedia('(prefers-color-scheme: dark)').matches ? "#B8BEFD" : "#4742df"}`);
    console.log("%cWarning!\n%cUsing this console may allow attackers to impersonate you and steal your information using an attack called Self-XSS. Do not enter or paste code that you do not understand.",
        `color:${window.matchMedia('(prefers-color-scheme: dark)').matches ? "rgb(223, 98, 98)" : "rgb(200, 80, 80)"};font-size:1.5rem;-webkit-text-stroke: 1px black;font-weight:bold`, "");
}

consoleLogEDPLogo();

const currentEDPVersion = "0.5.0";
const apiVersion = "4.69.1";

// secret webhooks
const carpeConviviale = "CARPE_CONVIVIALE_WEBHOOK_URL";
const sardineInsolente = "SARDINE_INSOLENTE_WEBHOOK_URL";
const thonFrustre = "THON_FRUSTRE_WEBHOOK_URL";

// const lsIdName = encrypt("userIds")
const lsIdName = "encryptedUserIds"

/*
 * Reconnexion par jeton (comme les applis mobiles EcoleDirecte) : a la
 * connexion on envoie un identifiant d'appareil fixe et "sesouvenirdemoi" ;
 * EcoleDirecte renvoie un jeton longue duree qui permet ensuite de se
 * reconnecter sans mot de passe ni double authentification.
 */
const DEVICE_UUID_KEY = "edp-device-uuid";
/*
 * Compte invite : les devoirs d'exemple (src/data/homeworks.json, mars 2024)
 * sont places sur les prochains jours de cours, avec un contenu detaille pour
 * chaque jour (avant : un seul jour detaille, les autres restaient en
 * chargement).
 */
function guestHomeworkDates(count) {
    const dates = [];
    const day = new Date();
    while (dates.length < count) {
        day.setDate(day.getDate() + 1);
        if (day.getDay() !== 0 && day.getDay() !== 6) dates.push(getISODate(new Date(day)));
    }
    return dates;
}

function buildGuestHomeworks(raw) {
    const entries = Object.entries(raw ?? {});
    const dates = guestHomeworkDates(entries.length);
    const today = getISODate(new Date());
    return Object.fromEntries(entries.map(([, tasks], index) => [dates[index], tasks.map((task) => ({ ...task, donneLe: today }))]));
}

const GUEST_HOMEWORK_CONTENTS = [
    "Exercices 12 à 15 page 84.",
    "Apprendre la leçon et compléter la fiche de révision.",
    "Rédiger l'introduction du commentaire de texte.",
    "Préparer l'exposé oral (5 minutes) sur le thème vu en classe.",
];

function buildGuestHomeworkDay(date, guestHomeworks) {
    const encode = (html) => btoa(unescape(encodeURIComponent(html)));
    return (guestHomeworks[date] ?? []).map((task, index) => ({
        codeMatiere: task.codeMatiere,
        matiere: task.matiere,
        id: task.idDevoir,
        interrogation: task.interrogation,
        nomProf: "M. Dupont",
        aFaire: {
            idDevoir: task.idDevoir,
            contenu: encode(`<p>${task.interrogation ? "Contrôle : réviser le chapitre en cours et refaire les exercices corrigés." : GUEST_HOMEWORK_CONTENTS[index % GUEST_HOMEWORK_CONTENTS.length]}</p>`),
            donneLe: task.donneLe,
            effectue: task.effectue,
            documents: [],
            contenuDeSeance: { contenu: "", documents: [] },
        },
    }));
}

// Telechargements de fichiers en cours (voir la classe File dans App).
const PENDING_FILE_FETCHES = new WeakMap();
const RELOGIN_TOKEN_KEY = "edp-relogin-token";

function getDeviceUuid() {
    let uuid = localStorage.getItem(DEVICE_UUID_KEY);
    if (!uuid) {
        uuid = crypto.randomUUID();
        localStorage.setItem(DEVICE_UUID_KEY, uuid);
    }
    return uuid;
}

export function readReloginToken() {
    try {
        const stored = JSON.parse(decrypt(localStorage.getItem(RELOGIN_TOKEN_KEY)) || "null");
        return stored?.identifiant && stored?.accessToken ? stored : null;
    } catch {
        return null;
    }
}

function writeReloginToken(value) {
    if (value) {
        localStorage.setItem(RELOGIN_TOKEN_KEY, encrypt(JSON.stringify(value)));
    } else {
        localStorage.removeItem(RELOGIN_TOKEN_KEY);
    }
}

// Diagnostic sans secret : ce qu'EcoleDirecte a renvoye a la derniere
// connexion reussie (champ accessToken present ? vide ? longueur).
export const RELOGIN_DIAG_KEY = "edp-relogin-diag";

function writeReloginDiagnostic(response, foundToken, viaToken) {
    try {
        const account = response?.data?.accounts?.find((item) => item.typeCompte !== "P") ?? response?.data?.accounts?.[0];
        const field = account && Object.keys(account).find((key) => /^access_?token$/i.test(key));
        localStorage.setItem(RELOGIN_DIAG_KEY, JSON.stringify({
            at: new Date().toISOString(),
            viaToken,
            field: field ?? null,
            fieldLength: field ? String(account[field] ?? "").length : 0,
            found: !!foundToken,
        }));
    } catch {
        // diagnostic facultatif
    }
}

// Le jeton n'a pas d'emplacement documente avec certitude : on le cherche
// (accessToken / access_token / accesstoken) dans toute la reponse.
function findAccessToken(value, depth = 0) {
    if (!value || typeof value !== "object" || depth > 5) return null;
    for (const [key, child] of Object.entries(value)) {
        if (/^access_?token$/i.test(key) && typeof child === "string" && child.length > 8) {
            return child;
        }
    }
    for (const child of Object.values(value)) {
        const found = findAccessToken(child, depth + 1);
        if (found) return found;
    }
    return null;
}
const WINDOW_WIDTH_BREAKPOINT_MOBILE_LAYOUT = 450; // px
const WINDOW_WIDTH_BREAKPOINT_TABLET_LAYOUT = 869; // px

const referencedErrors = {
    "250": "Authentification à deux facteurs requise",
    "505": "Identifiant et/ou mot de passe invalide",
    "522": "Identifiant et/ou mot de passe invalide",
    "74000": "La connexion avec le serveur a échoué, réessayez dans quelques minutes",
    "202": "accountCreationError",
}

//default settings
const defaultSettings = {
    keepLoggedIn: true,
    displayTheme: "auto",
    displayMode: "quality",
    isSepiaEnabled: false,
    isHighContrastEnabled: false,
    isGrayscaleEnabled: false,
    isPhotoBlurEnabled: false,
    isPartyModeEnabled: true,
    isPeriodEventEnabled: true,
    isStreamerModeEnabled: false,
    gradeScale: 20,
    isGradeScaleEnabled: false,
    schoolYear: getCurrentSchoolYear(),
    isSchoolYearEnabled: false,
    lucioleFont: false,
    windowArrangement: [],
    allowWindowsArrangement: true,
    dynamicLoading: true,
    shareSettings: true,
    negativeBadges: false,
    allowAnonymousReports: true,
    isDevChannel: false,
    selectedChart: 0,
    notifyGrades: true,
    notifyTimetable: true,
    notifyMessages: true,
    notifyHomeworks: true,
    notifySchoolLife: true,
    notifyDocuments: true,
}

const browserExtensionDownloadLink = {
    Opera: "https://chromewebstore.google.com/detail/ecole-directe-plus-unbloc/jglboadggdgnaicfaejjgmnfhfdnflkb?hl=fr",
    Chromium: "https://chromewebstore.google.com/detail/ecole-directe-plus-unbloc/jglboadggdgnaicfaejjgmnfhfdnflkb?hl=fr",
    Chrome: "https://chromewebstore.google.com/detail/ecole-directe-plus-unbloc/jglboadggdgnaicfaejjgmnfhfdnflkb?hl=fr",
    Firefox: "https://unblock.ecole-directe.plus/edpu-0.1.4.xpi",
    Edge: "https://microsoftedge.microsoft.com/addons/detail/ecole-directe-plus-unbloc/bghggiemmicjhglgnilchjfnlbcmehgg",
    Safari: "/edp-unblock"
}

const userBrowser = getBrowser();

const prefersDarkMode = window.matchMedia('(prefers-color-scheme: dark)');

function getLocalISODate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function apiBoolean(value) {
    return value === true || value === 1 || value === "1" || value === "true";
}

function normalizeTimetableSubject(value) {
    return String(value ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]/gi, "")
        .toUpperCase();
}

function homeworkMatchesCourse(homework, course) {
    const homeworkCode = normalizeTimetableSubject(homework?.codeMatiere);
    const courseCode = normalizeTimetableSubject(course?.codeMatiere);
    if (homeworkCode && courseCode && homeworkCode === courseCode) {
        return true;
    }

    const homeworkSubject = normalizeTimetableSubject(homework?.matiere);
    const courseSubject = normalizeTimetableSubject(course?.matiere || course?.text);
    if (!homeworkSubject || !courseSubject) {
        return false;
    }

    return homeworkSubject === courseSubject
        || (Math.min(homeworkSubject.length, courseSubject.length) >= 5
            && (homeworkSubject.startsWith(courseSubject) || courseSubject.startsWith(homeworkSubject)));
}

function enrichTimetableWithHomework(courses, homeworkByDate) {
    return (courses ?? []).map((course) => {
        const courseDate = String(course.start_date ?? "").slice(0, 10);
        const matchingHomework = (homeworkByDate?.[courseDate] ?? [])
            .filter((homework) => homeworkMatchesCourse(homework, course));
        const assignedHomework = matchingHomework.filter((homework) => apiBoolean(homework.aFaire));

        return {
            ...course,
            devoirAFaire: apiBoolean(course.devoirAFaire) || assignedHomework.length > 0,
            homeworkSummary: assignedHomework,
            homeworkDone: assignedHomework.length > 0
                && assignedHomework.every((homework) => apiBoolean(homework.effectue)),
        };
    });
}

// get data from localstorage
const tokenFromLs = localStorage.getItem("token") ?? "";
const token2faFromLs = localStorage.getItem("token2fa") ?? "";
const accountListFromLs = JSON.parse(localStorage.getItem("accountsList") ?? "[]");
const oldActiveAccountFromLs = parseInt(localStorage.getItem("oldActiveAccount") ?? 0);
let userSettingsFromLs = JSON.parse((localStorage.getItem("userSettings") ?? "[{}]"));
// Connexion permanente : "rester connecte" est toujours actif dans cette version.
const keepLoggedInFromLs = true;
const A2FInfoFromLS = JSON.parse((localStorage.getItem("A2FInfo") ?? "{}"));
let userIdsFromLs;
if (keepLoggedInFromLs) {
    userIdsFromLs = JSON.parse(decrypt(localStorage.getItem(lsIdName)) ?? "{}");
} else {
    userIdsFromLs = {};
}

function getSetting(setting, accountIdx, isGlobal = false) {
    if (isGlobal) {
        const globalSettingsFromLs = JSON.parse((localStorage.getItem("globalSettings") ?? "{}"));
        return globalSettingsFromLs[setting] ?? defaultSettings[setting];
    } else if (userSettingsFromLs[accountIdx]) {
        userSettingsFromLs = JSON.parse((localStorage.getItem("userSettings") ?? "{}"));
        return ((userSettingsFromLs[accountIdx] && userSettingsFromLs[accountIdx][setting]) ?? defaultSettings[setting]);
    }
    return defaultSettings[setting];
}


function initSettings(accountList) {
    // comment ajouter un setting :
    // userSettings ici ; defaultSettings
    const userSettings = [];
    for (let i = 0; i < (accountList?.length || 1); i++) { //Si au login, il y a aucun compte d'enregistré on considère qu'il y a un seul compte
        userSettings.push({
            displayTheme: {
                value: getSetting("displayTheme", i),
                values: ["light", "auto", "dark"]
            },
            displayMode: {
                value: getSetting("displayMode", i),
                values: ["quality", "balanced", "performance"]
            },
            selectedChart: {
                value: getSetting("selectedChart", i),
                values: [0, 1, 2]
            },
            isSepiaEnabled: {
                value: getSetting("isSepiaEnabled", i),
            },
            isHighContrastEnabled: {
                value: getSetting("isHighContrastEnabled", i),
            },
            isGrayscaleEnabled: {
                value: getSetting("isGrayscaleEnabled", i),
            },
            isPhotoBlurEnabled: {
                value: getSetting("isPhotoBlurEnabled", i),
            },
            isPartyModeEnabled: {
                value: getSetting("isPartyModeEnabled", i),
            },
            isPeriodEventEnabled: {
                value: getSetting("isPeriodEventEnabled", i),
            },
            isStreamerModeEnabled: {
                value: getSetting("isStreamerModeEnabled", i),
            },
            gradeScale: {
                value: getSetting("gradeScale", i),
                min: 1,
                max: 100,
            },
            isGradeScaleEnabled: {
                value: getSetting("isGradeScaleEnabled", i),
            },
            schoolYear: {
                value: getSetting("schoolYear", i),
            },
            isSchoolYearEnabled: {
                value: getSetting("isSchoolYearEnabled", i),
            },
            lucioleFont: {
                value: getSetting("lucioleFont", i),
            },
            windowArrangement: {
                value: getSetting("windowArrangement", i),
            },
            allowWindowsArrangement: {
                value: getSetting("allowWindowsArrangement", i),
            },
            dynamicLoading: {
                value: getSetting("dynamicLoading", i),
            },
            negativeBadges: {
                value: getSetting("negativeBadges", i),
            },
            allowAnonymousReports: {
                value: getSetting("allowAnonymousReports", i),
            },
            notifyGrades: {
                value: getSetting("notifyGrades", i),
            },
            notifyTimetable: {
                value: getSetting("notifyTimetable", i),
            },
            notifyMessages: {
                value: getSetting("notifyMessages", i),
            },
            notifyHomeworks: {
                value: getSetting("notifyHomeworks", i),
            },
            notifySchoolLife: {
                value: getSetting("notifySchoolLife", i),
            },
            notifyDocuments: {
                value: getSetting("notifyDocuments", i),
            },
        })
    }
    return userSettings;
}

function initData(length) {
    return Array.from({ length: length }, (_) => ({
        badges: {
            star: 0,
            bestStudent: 0,
            greatStudent: 0,
            stonks: 0,
            keepOnFire: 0,
            meh: 0,
        },
    }))
}

// optimisation possible avec useCallback
export const AppContext = createContext(null);

let promptInstallPWA = () => { };
// L'evenement d'installation (Chrome / Edge / Samsung sur Android) peut
// arriver apres l'affichage de la page : on le garde sur window et on le
// signale, pour que la pop-up d'installation (InstallAppPopUp) le recupere.
window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    promptInstallPWA = () => event.prompt();
    window.__edpInstallPrompt = event;
    window.dispatchEvent(new Event("edp-install-available"));
});
window.addEventListener("appinstalled", () => {
    promptInstallPWA = null;
    window.__edpInstallPrompt = null;
    window.dispatchEvent(new Event("edp-app-installed"));
});

export default function App({ edpFetch }) {
    // global account data
    const [tokenState, setTokenState] = useState(tokenFromLs); // token d'identification
    const [token2faState, setToken2faState] = useState(token2faFromLs); // token d'identification 2FA
    const [accountsListState, setAccountsListState] = useState(accountListFromLs); // liste des profils sur le compte (notamment si compte parent)
    const [userIds, setUserIds] = useState(userIdsFromLs); // identifiants de connexion (username, pwd)
    const [bufferUserIds, setBufferUserIds] = useState(userIdsFromLs); // identifiants de connexion (username, pwd) | uniquement pour la gestion de la reconnexion auto après l'A2F
    const [A2FInfo, setA2FInfo] = useState(A2FInfoFromLS); // informations d'authentification à deux facteurs (cn, cv)
    const [requireA2F, setRequireA2F] = useState(false); // trigger or not the A2F pop-up
    const [isLoggedIn, setIsLoggedIn] = useState(false);
    const offlineModeRef = useRef(false);
    const [activeAccount, setActiveAccount] = useState(oldActiveAccountFromLs); // compte actuellement sélectionné (utile pour les comptes parents)
    // Connexion permanente : toujours actif, et rien ne peut le desactiver
    // (les anciens appels a setKeepLoggedIn n'ont plus d'effet).
    const keepLoggedIn = true;
    const setKeepLoggedIn = () => { };

    // user settings
    const [userSettings, setUserSettings] = useState(initSettings(accountListFromLs)); // paramètres propre à chaque profil du compte
    const [shareSettings, setShareSettings] = useState(getSetting("shareSettings", activeAccount, true));
    const [isDevChannel, setIsDevChannel] = useState(getSetting("isDevChannel", activeAccount, true)); // canal dev: redirige vers l'URL dev.ecole-directe.plus où on déploie beaucoup plus régulièrement les mises à jour, mais qui peut être un peu instable

    // user data (chaque information relative à l'utilisateur est stockée dans un State qui lui est propre)
    const [grades, setGrades] = useState([]);
    const [homeworks, setHomeworks] = useState([]);
    const [timeline, setTimeline] = useState([]);
    const [schoolLife, setSchoolLife] = useState([]);
    const [userData, setUserData] = useState([]); // informations annexes de l'utilisateur qui ne relèvent pas directement d'un JSON issue de l'API d'ED que l'on a préalablement filtré et trié

    // utils
    const [isMobileLayout, setIsMobileLayout] = useState(() => window.matchMedia(`(max-width: ${WINDOW_WIDTH_BREAKPOINT_MOBILE_LAYOUT}px)`).matches); // permet de modifier le layout en fonction du type d'écran pour améliorer le responsive
    const [isTabletLayout, setIsTabletLayout] = useState(() => window.matchMedia(`(max-width: ${WINDOW_WIDTH_BREAKPOINT_TABLET_LAYOUT}px)`).matches);
    const [isFullScreen, setIsFullScreen] = useState(false);
    const [isEDPUnblockInstalled, setIsEDPUnblockInstalled] = useState(true);
    const [isEDPUnblockActuallyInstalled, setIsEDPUnblockActuallyInstalled] = useState(false);
    const [isStandaloneApp, setIsStandaloneApp] = useState(((window.navigator.standalone ?? false) || window.matchMedia('(display-mode: standalone)').matches)); // détermine si l'utilisateur a installé le site comme application, permet également de modifier le layout en conséquence
    const [appKey, setAppKey] = useState(() => crypto.randomUUID());
    const [proxyError, setProxyError] = useState(false); // en cas d'erreur sur le serveur proxy d'EDP (toutes les requêtes passent par lui pour contourner les restrictions d'EcoleDirecte)

    // diverse
    const abortControllers = useRef([]); // permet d'abort tous les fetch en cas de déconnexion de l'utilisateur pendant une requête
    const loginAbortControllers = useRef([]); // permet d'abort tous les fetch en cas de déconnexion de l'utilisateur pendant une requête
    const entryURL = useRef(window.location.href);
    const actualDisplayTheme = getActualDisplayTheme(); // thème d'affichage réel (ex: dark ou light, et non pas auto)
    const createNotification = useCreateNotification();

    class File {
        constructor(id, type, file, name = file.slice(0, file.lastIndexOf(".")), specialParams = {}) {
            /**id : 5018 / "654123546545612654984.pdf"
             * type : NODEVOIR / FICHIER_CDT
             * file : "file.pdf" / "TEST.txt"
             * name : "the_name_of_the_file_downloaded_without_extension"
             * specialParams : params needed in the URL in certains cases
             */
            this.id = id
            this.type = type
            this.name = name
            this.extension = file.slice(file.lastIndexOf(".") + 1)
            this.specialParams = specialParams
            this.state = "inactive"
        }

        // Telecharge le fichier une seule fois (promesse partagee, gardee hors
        // de l'objet : ces fichiers passent parfois par structuredClone).
        fetch() {
            if (this.blob) return Promise.resolve(this.blob);
            if (!PENDING_FILE_FETCHES.has(this)) {
                this.state = "fetching";
                PENDING_FILE_FETCHES.set(this, fetchFile(this.id, this.type, this.specialParams)
                    .then((blob) => {
                        this.blob = blob;
                        this.state = "ready";
                        return blob;
                    })
                    .finally(() => { PENDING_FILE_FETCHES.delete(this); }));
            }
            return PENDING_FILE_FETCHES.get(this);
        }

        // Recupere puis enregistre le fichier. Renvoie false en cas d'echec
        // (un message est alors affiche).
        async download() {
            try {
                await this.fetch();
                this.install();
                return true;
            } catch (error) {
                this.state = "inactive";
                createNotification(<>
                    <h4>Téléchargement impossible</h4>
                    <hr />
                    <p>{error?.message || "Le fichier n'a pas pu être récupéré. Réessaie dans un instant."}</p>
                </>, { customClass: "extension-warning", timer: 6000 });
                return false;
            }
        }

        install() {
            const url = URL.createObjectURL(this.blob);
            const a = document.createElement('a');

            a.href = url;
            a.download = `${this.name}.${this.extension}`;

            document.body.appendChild(a);
            a.click();

            document.body.removeChild(a);
            // Pas tout de suite : sur Android le telechargement demarre apres
            // le clic, et une adresse deja revoquee donnait un fichier vide.
            setTimeout(() => URL.revokeObjectURL(url), 60_000);
        }
    }

    //////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                                                                                                                  //
    //                                                                                  Gestion Storage                                                                                 //
    //                                                                                                                                                                                  //
    //////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

    /////////// SETTINGS ///////////

    function changeUserSettings(setting, value, accountIdx = activeAccount) {
        setUserSettings((oldSettings) => {
            const newSettings = [...oldSettings];
            newSettings[accountIdx][setting].value = value;
            return newSettings;
        })
        if (shareSettings) {
            syncSettings();
        }
        // Reglage du compte : envoye aux autres appareils.
        const syncedAccount = settingsAccount();
        if (syncedAccount && (shareSettings || accountIdx === activeAccount)) {
            queueSettingChange(syncedAccount.id, setting, value);
        }
    }

    /** Compte dont les reglages sont synchronises (le premier profil si tous partagent les memes). */
    function settingsAccount() {
        const account = accountsListState[shareSettings ? 0 : activeAccount];
        return account && account.firstName !== "Guest" ? account : null;
    }

    function syncSettings() {
        setUserSettings((oldSettings) => {
            const selectedUserSetting = oldSettings[activeAccount]
            const newSettings = Array.from({ length: oldSettings.length }, (_) => structuredClone(selectedUserSetting));
            return newSettings;
        })
    }

    function getUserSettingValue(setting) {
        if (userSettings[activeAccount] && userSettings[activeAccount][setting]) {
            return userSettings[activeAccount][setting].value;
        } else {
            return undefined;
        }
    }

    function getUserSettingObject(setting) {
        return userSettings[activeAccount][setting]
    }

    function useUserSettings(setting = "") {
        /*
            use as a hook like location
            
            EX :
            userSettings = useUserSettings()
            console.log(userSettings.get("displayTheme"))
            > Value of displayTheme of current user


            You can pass the setting you want in arguments of useUserSettings

            EX : 
            userDisplayTheme = useUserSettings("displayTheme")
            console.log(userDisplayTheme.get())
            > Value of displayTheme of current user
        */
        if (setting === "") {
            return {
                set: changeUserSettings, // set((oldState) => newState = oldState)
                get: getUserSettingValue, // get the value
                object: getUserSettingObject, // get the entire object
            }
        } else {
            return {
                set: (value) => { changeUserSettings(setting, value) },
                get: () => getUserSettingValue(setting),
                object: () => getUserSettingObject(setting),
            }
        }
    }


    const globalSettings = {
        keepLoggedIn: {
            value: keepLoggedIn,
            set: setKeepLoggedIn,
        },
        shareSettings: {
            value: shareSettings,
            set: setShareSettings,
        },
        isDevChannel: {
            value: isDevChannel,
            set: setIsDevChannel
        },
    }

    useEffect(() => {
        const lsGlobalSettings = {};
        for (const i in globalSettings) {
            lsGlobalSettings[i] = globalSettings[i].value ?? defaultSettings[i];
        }
        localStorage.setItem("globalSettings", JSON.stringify(lsGlobalSettings));

        const handleStorageChange = () => {
            const newLsGlobalSettings = JSON.parse(localStorage.getItem("globalSettings"))
            if (!areOccurenciesEqual(newLsGlobalSettings, globalSettings)) {
                for (const i in globalSettings) {
                    globalSettings[i].set(newLsGlobalSettings[i])
                }
            }
        }
        window.addEventListener("storage", handleStorageChange)

        return (() => {
            window.removeEventListener("storage", handleStorageChange);
        });
    }, [keepLoggedIn,
        shareSettings,
        isDevChannel])

    useEffect(() => {
        // handle storing into localStorage
        if (userSettings?.length > 0) {
            const lsUserSettings = [];
            for (let i = 0; i < userSettings.length; i++) {
                lsUserSettings[i] = {};
                for (let n in userSettings[i]) {
                    lsUserSettings[i][n] = (userSettings[i] ? (userSettings[i][n]?.value ?? defaultSettings[n]) : defaultSettings[n]);
                }
            }
            localStorage.setItem("userSettings", JSON.stringify(lsUserSettings));
        }
    }, [userSettings]);

    useEffect(() => {
        if (tokenState !== "") {
            localStorage.setItem("token", tokenState);
        }
    }, [tokenState]);

    useEffect(() => {
        if (token2faState !== "") {
            localStorage.setItem("token2fa", token2faState);
        }
    }, [token2faState]);

    useEffect(() => {
        if (accountsListState?.length > 0) {
            localStorage.setItem("accountsList", JSON.stringify(accountsListState));
        }
    }, [accountsListState]);

    useEffect(() => {
        const handleStorageChange = () => {
            // logout if the user has logout in any tab
            if (accountsListState?.length > 0 && localStorage.getItem("accountsList") === null) {
                logout();
                return 0;
            }
            // handle getting from localStorage if it changes
            applyConfigFromLocalStorage();
            if (accountsListState?.length > 0) {
                const newSettings = initSettings(accountsListState)
                if (!areOccurenciesEqual(newSettings, userSettings)) {
                    setUserSettings(newSettings);
                }
            }
        }

        const timeoutHandleStorageChange = () => {
            setTimeout(() => handleStorageChange(), 0); // timeout to prevent issues due to react async behavior
        }

        window.addEventListener("storage", timeoutHandleStorageChange)

        return (() => {
            window.removeEventListener("storage", timeoutHandleStorageChange);
        });
    }, [accountsListState, userSettings, tokenState]);


    useEffect(() => {
        if (shareSettings) {
            syncSettings();
        }
    }, [shareSettings])

    useEffect(() => {
        localStorage.setItem("oldActiveAccount", activeAccount)
    }, [activeAccount]);

    useEffect(() => {
        const handleMessage = (event) => {
            if (event.data.type === "EDP_UNBLOCK") {
                console.log("EDP Unblock v" + event.data.payload.version + " installed");
                // Une coquille native ou l'extension est active : on bascule en
                // direct pour que les requetes sortent par l'IP de l'utilisateur.
                setTransport(TRANSPORT.DIRECT);
                setIsEDPUnblockActuallyInstalled(true);
            }
        };

        window.addEventListener("message", handleMessage, false);
        return () => {
            window.removeEventListener("message", handleMessage, false);
        }
    }, [])

    // fonctions de type utils pour modifier le userData
    function changeUserData(data, value) {
        setUserData((oldData) => {
            const newData = [...oldData];
            if (!newData[activeAccount]) {
                newData[activeAccount] = {};
            }
            newData[activeAccount][data] = value;
            return newData;
        })
    }

    function getUserData(data) {
        return (userData ? (userData[activeAccount] ? userData[activeAccount][data] : undefined) : undefined);
    }

    const useUserData = (data = "") => (
        data
            ? { set: (value) => changeUserData(data, value), get: () => getUserData(data) } // If the data is choosen, there is no need to get the full
            : { set: changeUserData, get: getUserData }
    )


    // gestion de la désactivation automatique du "rester connecté"
    useEffect(() => {
        if (!keepLoggedIn) {
            localStorage.removeItem(lsIdName);
        } else if (userIds.username && userIds.password) {
            localStorage.setItem(lsIdName, encrypt(JSON.stringify({ username: userIds.username, password: userIds.password })));
        } else {
            setIsLoggedIn(false);
        }
    }, [keepLoggedIn]);

    // réapplique les informations sauvegardées dans le localStorage (certaines ont déjà été appliquées à l'initialisation des States)
    function applyConfigFromLocalStorage() {
        // informations de connexion
        const token = localStorage.getItem("token");
        if (token && token !== "none" && token !== tokenState) {
            setTokenState(token);
        }
        const accountsList = JSON.parse(localStorage.getItem("accountsList"));
        if (accountsList && accountsList.length > 0 && !areOccurenciesEqual(accountsList, accountsListState)) {
            setAccountsListState(accountsList);
        }
    }


    useEffect(() => {
        // gestion synchronisatin du localStorage s'il est modifié dans un autre onglet
        applyConfigFromLocalStorage();

        // Gestion thème
        const handleOSThemeChange = () => {
            console.clear();
            consoleLogEDPLogo();
            if (getUserSettingValue("displayTheme") === "auto") {
                animateThemeChange(() => {
                    document.documentElement.classList.add(window.matchMedia('(prefers-color-scheme: dark)').matches ? "dark" : "light");
                    document.documentElement.classList.remove(window.matchMedia('(prefers-color-scheme: dark)').matches ? "light" : "dark");
                }, true);
            }
        }
        prefersDarkMode.addEventListener('change', handleOSThemeChange);

        return (() => {
            prefersDarkMode.removeEventListener('change', handleOSThemeChange);
        });
    }, []);

    // Applique les informations du localStorage dès la première frame pour éviter certains bugs
    const isFirstFrame = useRef(true);
    if (isFirstFrame.current) {
        applyConfigFromLocalStorage();
        isFirstFrame.current = false;
    }

    // TABLET / MOBILE LAYOUT MANAGEMENT
    useEffect(() => {
        // gère l'état de isMobileLayout en fonction de la largeur de l'écran
        const handleWindowResize = () => {
            // setIsMobileLayout(window.innerWidth <= WINDOW_WIDTH_BREAKPOINT_MOBILE_LAYOUT);
            // setIsTabletLayout(window.innerWidth <= WINDOW_WIDTH_BREAKPOINT_TABLET_LAYOUT);
            setIsMobileLayout(window.matchMedia(`(max-width: ${WINDOW_WIDTH_BREAKPOINT_MOBILE_LAYOUT}px)`).matches);
            setIsTabletLayout(window.matchMedia(`(max-width: ${WINDOW_WIDTH_BREAKPOINT_TABLET_LAYOUT}px)`).matches);

            // Ce reglage de zoom a ete ecrit pour des fenetres de BUREAU etroites.
            // Sur telephone, la branche `innerHeight < 900` plus bas se declenchait
            // aussi et appliquait un zoom calcule sur la HAUTEUR de l'ecran, ce qui
            // deformait toute la mise en page mobile (barre du bas debordante,
            // polices disproportionnees). Le layout mobile a ses propres media
            // queries : il n'a pas besoin de zoom, on remet donc tout a zero.
            const isTabletOrMobileViewport = window.innerWidth < WINDOW_WIDTH_BREAKPOINT_TABLET_LAYOUT;

            if (isTabletOrMobileViewport) {
                document.documentElement.style.fontSize = "";
                document.documentElement.style.zoom = "";
            } else if (getBrowser() !== "Firefox") {
                // gestion du `zoom` sur petits écrans afin d'améliorer la lisibilité et le layout global
                if (window.innerWidth >= 869 && window.innerWidth < 1250) {
                    if (window.innerWidth >= 995) {
                        document.documentElement.style.zoom = (.2 / 170) * window.innerWidth - .47;
                    } else {
                        document.documentElement.style.zoom = .7;
                    }

                    let isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
                    if (isSafari) {
                        const newFontSize = (.125 / 170) * window.innerWidth - .294;
                        if (newFontSize < 8) {
                            document.documentElement.style.fontSize = "8px";
                        } else if (newFontSize > 10) {
                            document.documentElement.style.fontSize = "";
                        } else {
                            document.documentElement.style.fontSize = newFontSize + "em";
                        }
                    }
                } else if (window.innerHeight < 900) {
                    if (window.innerHeight >= 650) {
                        document.documentElement.style.zoom = (.35 / 350) * window.innerHeight + .1;
                    } else {
                        document.documentElement.style.zoom = .75;
                    }
                } else {
                    document.documentElement.style.fontSize = "";
                    document.documentElement.style.zoom = "";
                }
            }
        }

        window.addEventListener("resize", handleWindowResize);
        handleWindowResize();

        return () => {
            window.removeEventListener("resize", handleWindowResize);
        }
    }, []);


    //////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                                                                                                                  //
    //                                                                                  Data Functions                                                                                 //
    //                                                                                                                                                                                  //
    //////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

    function addNewGrade({ value, coef, scale, name, type, subjectKey, periodKey }) {
        /** 
         * Ajoute une nouvelle note à l'utilisateur (simulation)
         * - value : valeur de la note
         * - coef : coefficient de la note
         * - scale : note maximum posible
         * - name : nom du devoir
         * - type : type de devoir (DS, DM, ...)
         */
        const sortedGrades = getUserData("sortedGrades")
        sortedGrades[periodKey].subjects[subjectKey].grades.push({
            value: value,
            coef: coef,
            scale: scale,
            name: name,
            badges: [],
            classAverage: "N/A",
            classMin: "N/A",
            classMax: "N/A",
            date: new Date(),
            elementType: "grade",
            entryDate: new Date(),
            examCorrectionSRC: "",
            examSubjectSRC: "",
            id: crypto.randomUUID(),
            isReal: false,
            skill: [],
            subjectName: sortedGrades[periodKey].subjects[subjectKey].name,
            type: type,
            upTheStreak: false,
            subjectKey: subjectKey,
            periodKey: periodKey,
        })
        changeUserData("sortedGrades", sortedGrades);
        updatePeriodGrades(periodKey)
    }

    function deleteFakeGrade(UUID, subjectKey, periodKey) {
        const newGrades = { ...getUserData("sortedGrades") }
        newGrades[periodKey].subjects[subjectKey].grades = newGrades[periodKey].subjects[subjectKey].grades.filter((el) => el.id !== UUID)
        changeUserData("sortedGrades", newGrades);
        updatePeriodGrades(periodKey)
    }

    function updatePeriodGrades(periodKey) {
        const sortedGrades = getUserData("sortedGrades");
        const period = sortedGrades[periodKey];

        for (const subject in period.subjects) {
            if (!subject.includes("category")) {
                period.subjects[subject].average = calcAverage(period.subjects[subject].grades);
            } else {
                period.subjects[subject].average = calcCategoryAverage(period, period.subjects[subject]);
            }
        }
        period.generalAverage = calcGeneralAverage(period)
        sortedGrades[periodKey] = period;
        changeUserData("sortedGrades", sortedGrades);
    }

    function setDefaultPeriod(sortedGrades = getUserData("sortedGrades")) {
        let currentPeriod = 0;
        for (let periodCode in sortedGrades) {
            if (Date.now() > sortedGrades[periodCode].endDate) {
                if (currentPeriod < Object.keys(sortedGrades).length - 1) {
                    currentPeriod++;
                }
            }
        }
        changeUserData("activePeriod", Object.keys(sortedGrades)[currentPeriod]);
    }

    function sortGrades(grades, activeAccount) {
        /**
         * Filtre le JSON envoyé par l'API d'ED et le tri pour obtenir un objet plus facile d'utilisation
         */
        const periodsFromJson = grades[activeAccount].periodes;
        const periods = {};
        const generalAverageHistory = {}; // used for charts
        const classGeneralAverageHistory = {}; // used for charts
        const streakScoreHistory = {}; // used for charts
        const subjectsComparativeInformation = {};
        const totalBadges = {
            "star": 0,
            "bestStudent": 0,
            "greatStudent": 0,
            "stonks": 0,
            "keepOnFire": 0,
            "meh": 0,
        };
        const newLastGrades = []
        if (periodsFromJson !== undefined) {
            for (let period of periodsFromJson) {
                if (period) {
                    const newPeriod = {};
                    subjectsComparativeInformation[period.codePeriode] = [];

                    newPeriod.streak = 0;
                    newPeriod.maxStreak = 0;
                    newPeriod.name = period.periode;
                    newPeriod.code = period.codePeriode;
                    newPeriod.startDate = new Date(period.dateDebut);
                    newPeriod.endDate = new Date(period.dateFin);
                    newPeriod.isMockExam = period.examenBlanc;
                    newPeriod.MTname = period.ensembleMatieres.nomPP;
                    newPeriod.MTapreciation = period.ensembleMatieres.appreciationPP;
                    newPeriod.classGeneralAverage = period.ensembleMatieres.moyenneClasse;
                    // Moyenne generale de la classe telle que publiee (sinon "N/A").
                    newPeriod.publishedClassGeneral = safeParseFloat(period.ensembleMatieres.moyenneClasse);
                    newPeriod.subjects = {};
                    let i = 0;
                    for (let matiere of period.ensembleMatieres.disciplines) {
                        // if (matiere.sousMatiere) {
                        //     continue;
                        // }
                        let subjectCode = matiere.codeMatiere + matiere.codeSousMatiere;
                        if (matiere.groupeMatiere) {
                            subjectCode = "category" + i.toString();
                            i++;
                        }
                        const newSubject = {};
                        newSubject.code = subjectCode;
                        newSubject.elementType = "subject";
                        newSubject.id = matiere.id.toString();
                        if (matiere.sousMatiere) {
                            newSubject.name = matiere.codeMatiere + " - " + matiere.codeSousMatiere;
                        } else {
                            newSubject.name = matiere.discipline.replace(". ", ".").replace(".", ". ");
                        }
                        newSubject.classAverage = safeParseFloat(matiere.moyenneClasse);
                        // Moyenne de classe de la matiere telle que publiee (sinon "N/A").
                        newSubject.publishedClassAverage = newSubject.classAverage;
                        newSubject.minAverage = safeParseFloat(matiere.moyenneMin);
                        newSubject.maxAverage = safeParseFloat(matiere.moyenneMax);
                        newSubject.coef = matiere.coef;
                        newSubject.size = matiere.effectif;
                        newSubject.rank = matiere.rang;
                        newSubject.isCategory = matiere.groupeMatiere;
                        newSubject.isSubSubject = matiere.sousMatiere;
                        newSubject.teachers = matiere.professeurs;
                        newSubject.appreciations = matiere.appreciations;
                        newSubject.grades = [];
                        newSubject.average = "N/A";
                        newSubject.streak = 0;
                        newSubject.badges = {
                            star: 0,
                            bestStudent: 0,
                            greatStudent: 0,
                            stonks: 0,
                            keepOnFire: 0,
                            meh: 0,
                        }
                        newPeriod.subjects[subjectCode] = newSubject;
                        subjectsComparativeInformation[period.codePeriode].push({
                            subjectFullname: newSubject.name,
                            classAverage: newSubject.classAverage,
                            minAverage: newSubject.minAverage,
                            maxAverage: newSubject.maxAverage
                        });
                    }
                    periods[period.codePeriode] = newPeriod;
                    generalAverageHistory[period.codePeriode] = { generalAverages: [], dates: [] };
                    classGeneralAverageHistory[period.codePeriode] = { classGeneralAverages: [], dates: [] };
                    streakScoreHistory[period.codePeriode] = [];
                }
            }
            const gradesFromJson = grades[activeAccount].notes ?? [];
            const subjectDatas = {};

            const lastGrades = [...gradesFromJson].sort((elA, elB) => (new Date(elA.dateSaisie)).getTime() - (new Date(elB.dateSaisie)).getTime()).slice(-3);

            /*
             * Periode d'une note. Avant : periods[grade.codePeriode].isMockExam
             * sans verifier que la periode existe -> plantage ("isMockExam")
             * quand EcoleDirecte renvoie, pour une annee passee, des notes dont
             * la periode n'est pas dans la liste. Ordre : periode exacte (hors
             * examen blanc), periode parente (A001R001 -> A001), periode dont
             * les dates contiennent la note, sinon une periode "Annee" creee.
             */
            const ensureFallbackPeriod = () => {
                const code = "EDP-ANNEE";
                if (!periods[code]) {
                    periods[code] = {
                        streak: 0,
                        maxStreak: 0,
                        name: "Année",
                        code,
                        startDate: new Date(0),
                        endDate: new Date(8.64e15),
                        isMockExam: false,
                        MTname: "",
                        MTapreciation: "",
                        classGeneralAverage: "N/A",
                        subjects: {},
                    };
                    subjectsComparativeInformation[code] = [];
                    generalAverageHistory[code] = { generalAverages: [], dates: [] };
                    classGeneralAverageHistory[code] = { classGeneralAverages: [], dates: [] };
                    streakScoreHistory[code] = [];
                }
                return code;
            };
            const resolvePeriodCode = (grade) => {
                const code = String(grade.codePeriode ?? "");
                const usable = (key) => key && periods[key] && !periods[key].isMockExam;
                if (usable(code)) return code;
                if (usable(code.slice(0, 4))) return code.slice(0, 4);
                if (periods[code]?.isMockExam) {
                    const keys = Object.keys(periods);
                    const previous = keys[keys.indexOf(code) - 1];
                    if (usable(previous)) return previous;
                }
                const date = new Date(grade.date);
                const byDate = Object.keys(periods).find((key) => usable(key) && periods[key].startDate <= date && date <= periods[key].endDate);
                if (byDate) return byDate;
                const first = Object.keys(periods).find(usable);
                return first ?? ensureFallbackPeriod();
            };

            for (let grade of gradesFromJson) {
                const periodCode = resolvePeriodCode(grade);
                const subjectCode = grade.codeMatiere + grade.codeSousMatiere;
                // try to rebuild the subject if it doesn't exist (happen when changing school year)
                if (periods[periodCode].subjects[subjectCode] === undefined) {
                    periods[periodCode].subjects[subjectCode] = {
                        code: subjectCode,
                        elementType: "subject",
                        name: subjectCode,
                        classAverage: "N/A",
                        minAverage: "N/A",
                        maxAverage: "N/A",
                        coef: 1,
                        size: "N/A",
                        isCategory: false,
                        teachers: [],
                        appreciations: [],
                        grades: [],
                        average: 20,
                        streak: 0,
                        badges: {
                            star: 0,
                            bestStudent: 0,
                            greatStudent: 0,
                            stonks: 0,
                            keepOnFire: 0,
                            meh: 0,
                        }
                    }
                }

                const newGrade = {};
                newGrade.elementType = "grade";
                newGrade.id = grade.id.toString();
                newGrade.name = grade.devoir;
                newGrade.type = grade.typeDevoir;
                newGrade.date = new Date(grade.date);
                newGrade.entryDate = new Date(grade.dateSaisie);
                newGrade.coef = safeParseFloat(grade.coef);
                newGrade.scale = safeParseFloat(grade.noteSur);
                newGrade.value = getGradeValue(grade.valeur);
                newGrade.classMin = safeParseFloat(grade.minClasse);
                newGrade.classMax = safeParseFloat(grade.maxClasse);
                newGrade.classAverage = safeParseFloat(grade.moyenneClasse);
                newGrade.subjectName = grade.libelleMatiere;
                newGrade.isSignificant = !grade.nonSignificatif;
                newGrade.examSubjectSRC = grade.uncSujet;
                newGrade.examSubjectSRC = grade.uncSujet === "" ? undefined : new File(grade.uncSujet, "NODEVOIR", grade.uncSujet, `sujet-${grade.devoir}-${grade.subjectCode}`, { idDevoir: grade.id });
                newGrade.examCorrectionSRC = grade.uncCorrige === "" ? undefined : new File(grade.uncCorrige, "NODEVOIR", grade.uncCorrige, `correction-${grade.devoir}-${grade.subjectCode}`, { idDevoir: grade.id });
                newGrade.isReal = true;
                /* Si newGrade.isReal est faux :
                    pas de :
                        - badges
                        - streak
                        - moyenne de classe/min/max
                        - correction ni sujet
                        - date
                    différences : 
                        - id = randomUUID
                    choisit par l'utilisateur : 
                        - name
                        - coef
                        - scale
                        - value
                        - type
                */
                if (!subjectDatas.hasOwnProperty(periodCode)) {
                    subjectDatas[periodCode] = {};
                }
                if (!subjectDatas[periodCode].hasOwnProperty(subjectCode)) {
                    subjectDatas[periodCode][subjectCode] = [];
                }
                subjectDatas[periodCode][subjectCode].push({ value: newGrade.value, coef: newGrade.coef, scale: newGrade.scale, isSignificant: newGrade.isSignificant, classAverage: newGrade.classAverage });
                const nbSubjectGrades = periods[periodCode].subjects[subjectCode]?.grades.filter((el) => el.isSignificant).length ?? 0;
                const subjectAverage = periods[periodCode].subjects[subjectCode].average;
                const oldGeneralAverage = isNaN(periods[periodCode]?.generalAverage) ? 10 : periods[periodCode]?.generalAverage;
                const average = calcAverage(subjectDatas[periodCode][subjectCode]);
                const classAverage = calcClassAverage(subjectDatas[periodCode][subjectCode]);

                // streak management
                newGrade.upTheStreak = (!isNaN(newGrade.value) && newGrade.isSignificant && (nbSubjectGrades > 0 ? subjectAverage : oldGeneralAverage) <= average);
                if (newGrade.upTheStreak) {
                    periods[periodCode].streak += 1;
                    if (periods[periodCode].streak > periods[periodCode].maxStreak) {
                        periods[periodCode].maxStreak = periods[periodCode].streak;
                    }
                    periods[periodCode].totalStreak += 1;
                    periods[periodCode].subjects[subjectCode].streak += 1;
                } else {
                    if (newGrade.isSignificant && !["Abs", "Disp", "NE", "EA", "Comp"].includes(newGrade.value)) {
                        periods[periodCode].streak -= periods[periodCode].subjects[subjectCode].streak;
                        periods[periodCode].subjects[subjectCode].streak = 0;

                        // enlève le "upTheStreak" des notes précédant celle qu'on considère
                        for (let grade of periods[periodCode].subjects[subjectCode].grades) {
                            if (grade.upTheStreak) {
                                grade.upTheStreak = "maybe";
                            }
                        }
                    }
                }
                streakScoreHistory[periodCode].push(periods[periodCode].streak);

                periods[periodCode].subjects[subjectCode].average = average;
                periods[periodCode].subjects[subjectCode].classAverage = classAverage;

                const category = findCategory(periods[periodCode], subjectCode);
                if (category !== null) {
                    const categoryAverage = calcCategoryAverage(periods[periodCode], category);
                    periods[periodCode].subjects[category.code].average = categoryAverage;
                }
                const generalAverage = calcGeneralAverage(periods[periodCode]);
                generalAverageHistory[periodCode].generalAverages.push(generalAverage);
                generalAverageHistory[periodCode].dates.push(newGrade.date);
                periods[periodCode].generalAverage = generalAverage;

                const classGeneralAverage = calcClassGeneralAverage(periods[periodCode]);
                classGeneralAverageHistory[periodCode].classGeneralAverages.push(classGeneralAverage);
                classGeneralAverageHistory[periodCode].dates.push(newGrade.date);
                periods[periodCode].classGeneralAverage = classGeneralAverage;

                // création des badges
                const gradeBadges = [];
                if (!isNaN(newGrade.value)) {
                    if (newGrade.value === newGrade.scale) { // si la note est au max on donne l'étoile (le parfait)
                        gradeBadges.push("star");
                        periods[periodCode].subjects[subjectCode].badges.star++
                        totalBadges.star++
                    }
                    if (newGrade.value === newGrade.classMax) { // si la note est la meilleure de la classe on donne le plus
                        gradeBadges.push("bestStudent");
                        periods[periodCode].subjects[subjectCode].badges.bestStudent++
                        totalBadges.bestStudent++
                    }
                    if (newGrade.value > newGrade.classAverage) { // si la note est > que la moyenne de la classe on donne le badge checkBox tier
                        gradeBadges.push("greatStudent");
                        periods[periodCode].subjects[subjectCode].badges.greatStudent++
                        totalBadges.greatStudent++
                    }
                    if ((newGrade.value / newGrade.scale * 20) > subjectAverage) { // si la note est > que la moyenne de la matiere on donne le badge stonks tier
                        gradeBadges.push("stonks");
                        periods[periodCode].subjects[subjectCode].badges.stonks++
                        totalBadges.stonks++
                    }
                    if (newGrade.upTheStreak) { // si la note up la streak on donne le badge de streak
                        gradeBadges.push("keepOnFire");
                        periods[periodCode].subjects[subjectCode].badges.keepOnFire++
                        totalBadges.keepOnFire++
                    }
                    if ((newGrade.value / newGrade.scale * 20) === subjectAverage) { // si la note est = à la moyenne de la matiere on donne le badge = tier
                        gradeBadges.push("meh");
                        periods[periodCode].subjects[subjectCode].badges.meh++
                        totalBadges.meh++
                    }
                }
                newGrade.badges = gradeBadges;
                newGrade.skill = formatSkills(grade.elementsProgramme)

                periods[periodCode].subjects[subjectCode].grades.push(newGrade);
                if (lastGrades.includes(grade)) {
                    newLastGrades.push(newGrade)
                }
            }
        }

        // supprime les périodes vides et examens blancs
        let i = 0;
        let firstPeriod;
        for (const key in periods) {
            if (i === 0) {
                firstPeriod = { key: key, value: periods[key] }
            }
            i++;
            let isEmpty = true;
            if (periods[key])
                for (const subject in periods[key].subjects) {
                    if (periods[key].subjects[subject].grades.length !== 0) {
                        isEmpty = false;
                    }
                }
            if (isEmpty || periods[key].isMockExam) {
                delete periods[key];
            }
        }
        // Ajoute une première période si c'est le début de l'année et que toutes les périodes sont vides
        if (firstPeriod !== undefined && Object.keys(periods).length < 1) {
            periods[firstPeriod.key] = firstPeriod.value;
        }

        const settings = grades[activeAccount].parametrage;
        const enabledFeatures = {};

        enabledFeatures.moyenneMin = settings.moyenneMin;
        enabledFeatures.moyenneMax = settings.moyenneMax;
        enabledFeatures.coefficient = settings.coefficientNote;
        enabledFeatures.rank = settings.moyenneRang;
        enabledFeatures.classAverage = settings.moyenneClasse !== false;

        // Moyenne de classe non publiee par l'etablissement : on n'en affiche
        // aucune. Sans ca, EDP recalculait une moyenne de classe a partir de
        // celles de quelques devoirs (chiffre que le lycee ne publie pas).
        // Meme si l'etablissement publie les moyennes de classe des devoirs, une
        // moyenne de classe de matiere (ou generale) qu'il ne publie pas n'est
        // pas affichee : EDP l'aurait inventee a partir des devoirs.
        for (const period in periods) {
            if (periods[period].publishedClassGeneral === undefined || periods[period].publishedClassGeneral === "N/A") {
                periods[period].classGeneralAverage = "N/A";
                if (classGeneralAverageHistory[period]) {
                    classGeneralAverageHistory[period] = { classGeneralAverages: [], dates: [] };
                }
            }
            for (const subject in periods[period].subjects) {
                const currentSubject = periods[period].subjects[subject];
                if (currentSubject.publishedClassAverage === undefined || currentSubject.publishedClassAverage === "N/A") {
                    currentSubject.classAverage = "N/A";
                }
            }
        }

        if (settings.moyenneClasse === false) {
            for (const period in periods) {
                periods[period].classGeneralAverage = "N/A";
                for (const subject in periods[period].subjects) {
                    const currentSubject = periods[period].subjects[subject];
                    currentSubject.classAverage = "N/A";
                    for (const grade of currentSubject.grades) {
                        grade.classAverage = "N/A";
                    }
                }
                if (classGeneralAverageHistory[period]) {
                    classGeneralAverageHistory[period] = { classGeneralAverages: [], dates: [] };
                }
            }
        }

        // add the average of all subjects a special type of chart
        for (const period in periods) {
            for (const subject in periods[period].subjects) {
                for (const subjectID in subjectsComparativeInformation[period]) {
                    if (periods[period].subjects[subject].name === subjectsComparativeInformation[period][subjectID].subjectFullname) {
                        const newAverage = periods[period].subjects[subject].average;
                        if (newAverage === "N/A" || periods[period].subjects[subject].classAverage === "N/A" || periods[period].subjects[subject].code.includes("category")) {
                            subjectsComparativeInformation[period].splice(subjectID, 1);
                            break;
                        }
                        subjectsComparativeInformation[period][subjectID].average = newAverage;
                        break;
                    }
                }
            }
        }

        changeUserData("totalBadges", totalBadges);
        changeUserData("sortedGrades", periods);
        changeUserData("generalAverageHistory", generalAverageHistory); // used for charts
        changeUserData("classGeneralAverageHistory", classGeneralAverageHistory); // used for charts
        changeUserData("streakScoreHistory", streakScoreHistory); // used for charts
        changeUserData("subjectsComparativeInformation", subjectsComparativeInformation); // used for charts
        changeUserData("gradesEnabledFeatures", enabledFeatures);
        changeUserData("lastGrades", newLastGrades.reverse());
        setDefaultPeriod(periods)
    }

    function sortNextHomeworks(homeworks) { // This function will sort (I would rather call it translate) the EcoleDirecte response to a better js object
        const upcomingAssignments = []
        const sortedHomeworks = Object.fromEntries(Object.entries(homeworks).map((day) => {
            return [day[0], day[1].map((homework, i) => {
                const { codeMatiere, aFaire, donneLe, effectue, idDevoir, interrogation, matiere, /* rendreEnLigne, documentsAFaire // I don't know what to do with that for now */ } = homework;
                const task = {
                    id: idDevoir,
                    type: aFaire ? "task" : "sessionContent",
                    subjectCode: codeMatiere,
                    subject: matiere,
                    addDate: donneLe,
                    isInterrogation: interrogation,
                    isDone: effectue,
                }

                if (interrogation && upcomingAssignments.length < 3) {
                    upcomingAssignments.push({
                        date: day[0],
                        id: idDevoir,
                        index: i,
                        subject: matiere,
                        subjectCode: codeMatiere,
                    });
                }

                return task;
            })]
        }))

        if (upcomingAssignments.length > 0) {
            let i = 0;
            while (upcomingAssignments.length < 3) {
                upcomingAssignments.push({
                    id: "dummy" + i,
                });
                i++;
            }
        }
        changeUserData("upcomingAssignments", upcomingAssignments)
        return sortedHomeworks
    }

    function sortDayHomeworks(homeworks) { // This function will sort (I would rather call it translate) the EcoleDirecte response to a better js object 
        const sortedHomeworks = Object.fromEntries(Object.entries(homeworks).map((day) => {
            return [day[0], day[1].map((homework) => {
                const { aFaire, codeMatiere, id, interrogation, matiere, nomProf } = homework;
                var contenuDeSeance = homework.contenuDeSeance;
                if (!aFaire && !contenuDeSeance) {
                    return null;
                }

                if (!contenuDeSeance) {
                    contenuDeSeance = aFaire.contenuDeSeance;
                }

                if (aFaire) {

                    const { donneLe, effectue, contenu, documents } = aFaire;

                    return {
                        id: id,
                        type: "task",
                        subjectCode: codeMatiere,
                        subject: matiere,
                        addDate: donneLe,
                        isInterrogation: interrogation,
                        isDone: effectue,
                        teacher: nomProf,
                        content: contenu,
                        files: documents.map((e) => (new File(e.id, e.type, e.libelle))),
                        sessionContent: contenuDeSeance.contenu,
                        sessionContentFiles: contenuDeSeance.documents.map((e) => (new File(e.id, e.type, e.libelle)))
                    }
                }
                else {
                    // This handles the case where there is no homework but there is a session content. I think it can be improved but for now it's fine
                    return {
                        id: id,
                        type: "sessionContent",
                        subjectCode: codeMatiere,
                        subject: matiere,
                        addDate: day[0],
                        teacher: nomProf,
                        sessionContent: contenuDeSeance.contenu,
                        sessionContentFiles: contenuDeSeance.documents.map((e) => (new File(e.id, e.type, e.libelle)))
                    }
                }
            }).filter((item) => item)]
        }))
        return sortedHomeworks
    }


    function sortMessageFolders(messages, origin = 0) {
        const oldMessageFolders = useUserData("messageFolders").get();
        let sortedMessageFolders = messages.classeurs.filter((folder) => (oldMessageFolders === undefined || !oldMessageFolders.some((oldFolder) => oldFolder.id === folder.id))).map((folder) => {
            return {
                id: folder.id,
                name: folder.libelle,
                fetchInitiated: false,
                fetched: origin === folder.id
            }
        });
        if (oldMessageFolders === undefined) {
            sortedMessageFolders.unshift({
                id: 0,
                name: "Boîte de réception",
                fetchInitiated: true,
                fetched: origin === 0
            })
        } else {
            sortedMessageFolders.unshift(oldMessageFolders.map((folder) => { folder.id === origin && (folder.fetched = true); return folder }));
            sortedMessageFolders = sortedMessageFolders.flat();
        }
        // Add hardcoded folders
        if (!sortedMessageFolders.some((folder) => folder.id === -1)) {
            sortedMessageFolders.push({
                id: -1,
                name: "Envoyés",
                fetchInitiated: false,
                fetched: origin === -1
            })
        }
        if (!sortedMessageFolders.some((folder) => folder.id === -2)) {
            sortedMessageFolders.push({
                id: -2,
                name: "Archivés",
                fetchInitiated: false,
                fetched: origin === -2
            })
        }
        if (!sortedMessageFolders.some((folder) => folder.id === -3)) {
            sortedMessageFolders.push({
                id: -3,
                name: "Nouveau dossier",
                // This is a virtual folder (it doesn't exist at all, it's just a button to create a new folder so it doesn't need to be fetched)
                fetchInitiated: true,
                fetched: true
            })
        }
        if (!sortedMessageFolders.some((folder) => folder.id === -4)) {
            sortedMessageFolders.push({
                id: -4,
                name: "Brouillons",
                fetchInitiated: false,
                fetched: origin === -4
            })
        }

        return sortedMessageFolders;
    }


    function sortMessages(messages, type) {
        let sortedMessages = [];
        // This handles the special folders (sent, received, archived) by adressign them an unused folderId
        if (type === "received") {
            sortedMessages = messages.messages.received.map((message) => {
                return {
                    date: message.date,
                    files: structuredClone(message.files)?.map((file) => new File(file.id, file.type, file.libelle)),
                    from: message.from,
                    id: message.id,
                    folderId: message.idClasseur,
                    read: message.read,
                    subject: message.subject,
                    content: null,
                    // ...
                }
            });
        } else if (type === "sent") {
            sortedMessages = messages.messages.sent.map((message) => {
                return {
                    date: message.date,
                    files: structuredClone(message.files)?.map((file) => new File(file.id, file.type, file.libelle)),
                    from: message.from,
                    id: message.id,
                    folderId: -1,
                    read: message.read,
                    subject: message.subject,
                    content: null,
                    // ...
                }
            });
        }
        else if (type === "archived") {
            sortedMessages = messages.messages.archived.map((message) => {
                return {
                    date: message.date,
                    files: structuredClone(message.files)?.map((file) => new File(file.id, file.type, file.libelle)),
                    from: message.from,
                    id: message.id,
                    folderId: -2,
                    read: message.read,
                    subject: message.subject,
                    content: null,
                    // ...
                }
            });
        }
        else if (type === "draft") {
            sortedMessages = messages.messages.draft.map((message) => {
                return {
                    date: message.date,
                    files: structuredClone(message.files)?.map((file) => new File(file.id, file.type, file.libelle)),
                    from: message.from,
                    id: message.id,
                    folderId: -4,
                    read: message.read,
                    subject: message.subject,
                    content: null,
                    // ...
                }
            });
        }

        return sortedMessages;
    }

    function sortMessageContent(messageContent) {
        if (!messageContent) {
            return;
        }
        const oldSortedMessages = useUserData("sortedMessages").get();
        const targetMessageIdx = oldSortedMessages.findIndex((item) => item.id === messageContent.id);
        oldSortedMessages[targetMessageIdx].read = true;
        oldSortedMessages[targetMessageIdx].files = messageContent.files.map((file) => new File(file.id, file.type, file.libelle));
        oldSortedMessages[targetMessageIdx].content = {
            id: messageContent.id,
            subject: messageContent.subject,
            date: messageContent.subject,
            content: messageContent.content
            // ...
        };
        useUserData("sortedMessages").set(oldSortedMessages);
    }

    function sortSchoolLife(schoolLife, activeAccount) {
        const sortedSchoolLife = {
            delays: [],
            absences: [],
            sanctions: [],
            incidents: []
        };
        schoolLife[activeAccount]?.absencesRetards.concat(schoolLife[activeAccount].sanctionsEncouragements ?? []).forEach((item) => {
            const newItem = {};
            newItem.type = item.typeElement;
            newItem.id = item.id;
            newItem.isJustified = item.justifie;
            newItem.date = new Date(item.date);
            newItem.displayDate = item.displayDate;
            newItem.duration = item.libelle;
            newItem.reason = item.motif;
            newItem.comment = item.commentaire;
            newItem.todo = item.aFaire;
            newItem.by = item.par;
            switch (newItem.type) {
                case "Retard":
                    sortedSchoolLife.delays.push(newItem);
                    break;

                case "Absence":
                    sortedSchoolLife.absences.push(newItem);
                    break;

                case "Punition":
                    sortedSchoolLife.sanctions.push(newItem);
                    break;
                case "Incident":
                    sortedSchoolLife.incidents.push(newItem);
                    break;

                default:
                    break;
            }
        });

        changeUserData("sortedSchoolLife", sortedSchoolLife);
    }

    //////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                                                                                                                  //
    //                                                                                  Fetch Functions                                                                                 //
    //                                                                                                                                                                                  //
    //////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

    function requireLogin() {
        // Affiche la BottomSheet de reconnexion
        setIsLoggedIn(false);
        localStorage.setItem("token", "none");
    }

    /**
     * Mode hors ligne : sans reseau, on entre avec le dernier compte connu
     * (les pages relisent les donnees gardees sur l'appareil, voir
     * utils/offlineCache.js). Au retour du reseau, reconnexion normale.
     */
    function enterOfflineMode() {
        try {
            const accountsList = JSON.parse(localStorage.getItem("accountsList") ?? "[]");
            if (!Array.isArray(accountsList) || accountsList.length === 0) return false;
            const storedToken = localStorage.getItem("token");
            setUserInfo(storedToken && storedToken !== "none" ? storedToken : "offline", accountsList);
            setIsLoggedIn(true);
            offlineModeRef.current = true;
            return true;
        } catch {
            return false;
        }
    }

    function loginFromOldAuthInfo(token, accountsList) {
        // En cas de rafraichissement de la page, recovery des informations à partir du token s'il n'a pas expiré
        if (!!token && token !== "none" && accountsList.length > 0) {
            console.log("LOGGED IN FROM OLD TOKEN & ACCOUNTSLIST");
            setUserInfo(token, accountsList);
            setIsLoggedIn(true);
        } else {
            console.log("NO ACCOUNTSLIST: LOGGED OUT");
            logout();
        }
    }

    const fakeLogin = () => {
        const fakeToken = "thisisafaketoken";
        const fakeAccountsList = [
            {
                accountType: "E",
                id: "0001",
                firstName: "Guest",
                lastName: "",
                email: "ecole.directe.plus@gmail.com",
                picture: "https://i.ibb.co/GC5f9RL/IMG-1124.jpg",
                schoolName: "École de la République",
                class: ["Pcpt", "Précepteur d'exception"],
                classId: 1
            },
        ];
        resetUserData()
        setUserInfo(fakeToken, fakeAccountsList)
        // Comme une vraie connexion : sans ca, l'invite restait "deconnecte"
        // (fenetre de reconnexion par-dessus, pages Notes / Vie scolaire vides).
        setIsLoggedIn(true)
    }

    function handleEdBan() {
        // En mode proxy (iPhone, navigateur sans extension), l'extension n'est
        // pas attendue : reclamer son installation serait faux et inquietant.
        // Un echec ici est un probleme reseau ou cote EcoleDirecte.
        if (isProxyTransport()) {
            createNotification(<>
                <h4>Connexion à EcoleDirecte impossible</h4>
                <hr />
                <p>Le serveur n'a pas répondu. Vérifiez votre connexion puis réessayez dans un instant.</p>
            </>, { customClass: "extension-warning", timer: 8000 })
            return;
        }
        // Will summon a notification with JSX in it
        createNotification(<>
            <h4>
                Installez Ecole Directe Plus Unblock
            </h4>
            <hr />
            <div className="edpu-notification-description">
                <EdpuLogo />
                <p>Ecole Directe Plus a besoin de son extension de navigateur pour fonctionner. (fourni un accès continu à l'API d'EcoleDirecte)</p>
            </div>
            <hr />
            <div className="extension-download-link">
                <a href="/edp-unblock#about">En savoir plus</a>
                <a href={browserExtensionDownloadLink[userBrowser]} target={(!["Safari", "Firefox"].includes(userBrowser) ? "_blank" : "")}>Télécharger</a>
            </div>
        </>, { customClass: "extension-warning", timer: "infinite" })
    }

    async function setupGtkToken() {
        // En mode proxy, le GTK est obtenu et renvoye cote serveur par le worker
        // lors de la requete de login : il n'y a rien a negocier depuis le navigateur.
        if (isProxyTransport()) {
            return;
        }
        await new Promise((resolve, reject) => {
            const handleMessage = (event) => {
                if (event.data && event.data.type === "EDPU_MESSAGE") {
                    window.removeEventListener("message", handleMessage);
                    const message = event.data.payload;
                    console.log(message);
                    if (message.action === "gtkRulesUpdated") {
                        resolve();
                    } else if (message.action === "noGtkCookie" || message.action === "noCookie") {
                        reject(new Error("EDPUNoCookie"));
                    }
                }
            }

            window.addEventListener("message", handleMessage);
            fetch(`${apiRoot()}/v3/login.awp?gtk=1&v=${apiVersion}`)
                .then(() => {
                    setTimeout(() => {
                        window.removeEventListener("message", handleMessage);
                        reject(new Error("NoEDPUResponse"));
                    }, 3000);
                })
                .catch(() => {
                    if (navigator.onLine)
                        // the error is probably due to the extension not being installed
                        setIsEDPUnblockInstalled(false);
                });
        }).catch((error) => {
            console.error(error);
            throw error;
        });
    }

    async function fetchLogin(username, password, keepLoggedIn, callback, controller = (new AbortController()), { reloginToken = null } = {}) {
        if (isLoggedIn) {
            return
        }

        loginAbortControllers.current.push(controller);
        // guest management
        if (username === "guest" && password === "secret") {
            fakeLogin();
            return 0;
        }

        const messages = {
            submitButtonText: "",
            submitErrorMessage: ""
        };

        // Pas de reseau : on entre quand meme avec les donnees gardees.
        if (navigator.onLine === false && enterOfflineMode()) {
            return;
        }

        try {
            await setupGtkToken();
        } catch (error) {
            console.log(Object.entries(error));
            console.error(error);
            messages.submitButtonText = "Échec de la connexion";
            messages.reason = "network";
            if (error.message === "NoEDPUResponse") {
                messages.submitErrorMessage = "Nous n'avons pas réussi à communiquer avec l'extension EDP Unblock, vérifiez qu'elle soit à jour et/ou qu'elle ait les permissions nécessaires.";
            } else if (error.message === "EDPUNoCookie") {
                messages.submitErrorMessage = "L'extension EDP Unblock n'a pas réussi à accéder aux cookies nécessaires pour votre connexion, vérifiez qu'elle soit à jour et/ou qu'elle ait les permissions nécessaires.";
            } else {
                messages.submitErrorMessage = "Il y a eu un problème lors de l'obtention des cookies nécessaires à votre connexion, réessayez plus tard.";
            }
            callback(messages);
            throw error;
        }

        const deviceUuid = reloginToken?.uuid || getDeviceUuid();
        const fa = Object.keys(A2FInfo).length > 0 ? [A2FInfo] : [];
        // Identite "appli mobile" (seule a recevoir le jeton de reconnexion) :
        // mot de passe en clair dans un JSON encode en formulaire, version
        // 8.0.0, sans GTK. Identite "site web" : l'ancienne methode, en secours.
        const useMobile = isProxyTransport();
        const mobilePayload = reloginToken
            ? {
                identifiant: reloginToken.identifiant,
                motdepasse: "???",
                uuid: deviceUuid,
                isReLogin: true,
                typeCompte: reloginToken.typeCompte || "E",
                accesstoken: reloginToken.accessToken,
                fa,
            }
            : {
                identifiant: username,
                motdepasse: password,
                isReLogin: false,
                sesouvenirdemoi: true,
                uuid: deviceUuid,
                ...A2FInfo,
                fa,
            };
        const webPayload = reloginToken
            ? {
                identifiant: encodeURIComponent(reloginToken.identifiant),
                motdepasse: "???",
                uuid: deviceUuid,
                isReLogin: true,
                typeCompte: reloginToken.typeCompte || "E",
                accesstoken: reloginToken.accessToken,
                fa,
            }
            : {
                identifiant: encodeURIComponent(username),
                motdepasse: encodeURIComponent(password),
                isReLogin: false,
                sesouvenirdemoi: true,
                uuid: deviceUuid,
                ...A2FInfo,
                fa,
            };

        const postLogin = (identity) => fetch(`${apiRoot()}/v3/login.awp?v=${identity === SESSION_IDENTITY.MOBILE ? MOBILE_API_VERSION : apiVersion}`, {
            body: identity === SESSION_IDENTITY.MOBILE
                ? "data=" + encodeURIComponent(JSON.stringify(mobilePayload))
                : "data=" + JSON.stringify(webPayload),
            method: "POST",
            signal: controller.signal,
            referrerPolicy: "no-referrer",
            headers: {
              "X-Token": tokenState,
              "2FA-Token": token2faState,
              "Content-Type": bodyContentType(),
              [SESSION_IDENTITY_HEADER]: identity,
            }
        });

        try {
            let identity = useMobile ? SESSION_IDENTITY.MOBILE : SESSION_IDENTITY.WEB;
            let nresponse = await postLogin(identity);
            let text = await nresponse.text();

            // Methode mobile refusee ou illisible : on retente avec l'ancienne
            // (sauf en mode jeton, le jeton etant lie a l'identite mobile).
            if (useMobile && !reloginToken) {
                let mobileCode = null;
                try { mobileCode = JSON.parse(text)?.code ?? null; } catch { /* non JSON */ }
                if (mobileCode === null || mobileCode === 505 || mobileCode === 522 || mobileCode === 517) {
                    identity = SESSION_IDENTITY.WEB;
                    nresponse = await postLogin(identity);
                    text = await nresponse.text();
                }
            }

            if (!text) {
                // En mode direct, une reponse vide signale quasi toujours une
                // extension absente ou inactive. En mode proxy, c'est une vraie
                // erreur reseau : on la remonte au lieu de blamer l'extension.
                if (isProxyTransport()) {
                    messages.submitButtonText = "Echec de la connexion";
                    messages.submitErrorMessage = "Le serveur n'a renvoye aucune reponse. Reessayez dans un instant.";
                    messages.reason = "network";
                    callback(messages);
                    return;
                }
                setIsEDPUnblockInstalled(false);
                return;
            }
            const response = JSON.parse(text);
            // Toute la session (double authentification comprise) doit garder
            // l'identite qui a obtenu le jeton de session.
            if (response.code === 200 || response.code === 250) {
                setSessionIdentity(identity);
            }

            const token = nresponse.headers.get("x-token")
            const token2fa = nresponse.headers.get("2fa-token")

            // GESTION DATA
            let statusCode = response.code;
            if (statusCode === 200) {
                messages.submitButtonText = "Connecté";
                // En mode jeton, le mot de passe enregistre (secours) reste tel quel.
                if (!reloginToken) {
                    setUserIds({ username: username, password: password })
                    if (keepLoggedIn) {
                        localStorage.setItem(lsIdName, encrypt(JSON.stringify({ username: username, password: password })))
                    }
                }
                const newAccessToken = findAccessToken(response);
                writeReloginDiagnostic(response, newAccessToken, !!reloginToken);
                if (keepLoggedIn && (newAccessToken || reloginToken)) {
                    writeReloginToken({
                        identifiant: reloginToken?.identifiant ?? username,
                        accessToken: newAccessToken ?? reloginToken.accessToken,
                        typeCompte: (response.data.accounts.find((account) => account.typeCompte !== "P") ?? response.data.accounts[0])?.typeCompte ?? "E",
                        uuid: deviceUuid,
                    });
                } else if (!keepLoggedIn) {
                    writeReloginToken(null);
                }
                let accountsList = [];
                let accounts = response.data.accounts.find((account) => account.typeCompte !== "P") ?? response.data.accounts[0];
                if (response.data.accounts.some((account) => account.typeCompte === "P")) {
                    messages.submitButtonText = "Échec de la connexion";
                    messages.submitErrorMessage = "Les comptes enseignants ne sont pas supportés par Ecole Directe Plus";
                    return;
                }
                const accountType = accounts.typeCompte; // collecte du type de compte
                if (accountType === "E") {
                    // compte élève
                    accountsList.push({
                        accountType: "E", // type de compte
                        lastConnection: accounts.lastConnexion,
                        id: accounts.id, // id du compte
                        firstName: accounts.prenom, // prénom de l'élève
                        lastName: accounts.nom, // nom de famille de l'élève
                        email: accounts.email, // email du compte
                        picture: accounts.profile.photo, // url de la photo
                        schoolName: accounts.profile.nomEtablissement, // nom de l'établissement
                        class: (accounts.profile.classe ? [accounts.profile.classe.code, accounts.profile.classe.libelle] : ["inconnu", "inconnu"]), // classe de l'élève, code : 1G4, libelle : Première G4
                        classId: accounts.profile.classe?.id, // requis pour chercher les professeurs dans la messagerie
                        modules: accounts.modules
                    });
                } else {
                    // compte parent
                    const email = accounts.email;
                    accounts.profile.eleves.map((account) => {
                        accountsList.push({
                            accountType: "P",
                            lastConnection: accounts.lastConnexion,
                            id: account.id,
                            familyId: accounts.id,
                            firstName: account.prenom,
                            lastName: account.nom,
                            email: email,
                            picture: account.photo,
                            schoolName: account.nomEtablissement,
                            class: (account.classe ? [account.classe.code, account.classe.libelle] : ["inconnu", "inconnu"]), // classe de l'élève, code : 1G4, libelle : Première G4
                            classId: account.classe?.id, // requis pour chercher les professeurs dans la messagerie
                            modules: account.modules.concat(accounts.modules) // merge modules with those of parents
                        })
                    });
                }
                // ! : si une edit dans les 3 lignes en dessous, il est probable qu'il faille changer également dans loginFromOldAuthInfo //
                if (accountsListState.length > 0 && (accountsListState.length !== accountsList.length || accountsListState[0].id !== accountsList[0].id)) {
                    resetUserData();
                }
                setUserInfo(token, accountsList);
                setToken2faState(token2fa)
                setIsLoggedIn(true);
            } else {
                // si ED renvoie une erreur
                messages.submitButtonText = "Invalide";
                // Seuls 505 / 522 veulent dire "mot de passe refuse" : le reste
                // (serveur, double authentification...) ne doit pas deconnecter.
                messages.reason = statusCode === 505 || statusCode === 522
                    ? "credentials"
                    : statusCode === 250 ? "a2f" : "server";
                if (reloginToken && statusCode !== 74000) {
                    // Jeton refuse : la reconnexion automatique repasse par le
                    // mot de passe enregistre. On ne l'oublie que si EcoleDirecte
                    // le refuse vraiment (pas sur une simple erreur serveur).
                    messages.reason = "token";
                    if ([250, 505, 517, 522].includes(statusCode)) {
                        writeReloginToken(null);
                    }
                    return; // le finally appelle callback(messages)
                }
                if (referencedErrors.hasOwnProperty(statusCode)) {
                    messages.submitErrorMessage = referencedErrors[statusCode];
                    if (statusCode === 250) {
                        setBufferUserIds({ username: username, password: password })
                        console.log("A2F required")
                        setA2FInfo({});
                        setRequireA2F(true)
                    }
                    setTokenState(token);
                    setToken2faState(token2fa)

                } else {
                    messages.submitErrorMessage = ("Erreur : " + response.message);
                    const error = {
                        errorMessage: response,
                    };
                    if (getUserSettingValue("allowAnonymousReports")) {
                        sendToWebhook(sardineInsolente, error);
                    }
                }
            }
        }
        catch (error) {
            // Serveur injoignable (pas d'internet) : mode hors ligne.
            if (error.name !== 'AbortError' && error instanceof TypeError && enterOfflineMode()) {
                return;
            }
            if (error.name !== 'AbortError') {
                console.error(error);
                messages.submitButtonText = "Échec de la connexion";
                messages.submitErrorMessage = "Error: " + error.message;
                messages.reason = "network";
            }
        }
        finally {
            loginAbortControllers.current.forEach((e) => { e.abort() })
            callback(messages);
        }
    }

    async function fetchUserTimeline(controller = (new AbortController())) {
        abortControllers.current.push(controller);
        const data = {
            anneeScolaire: ""
        }

        edpFetch(`${apiRoot()}/v3/eleves/${accountsListState[activeAccount].id}/timeline.awp?verbe=get&v=${apiVersion}`,
            {
                method: "POST",
                headers: {
                    // "user-agent": navigator.userAgent,
                    "X-Token": tokenState,
                    "2FA-Token": token2faState,
                },
                body: `data=${JSON.stringify(data)}`,
                signal: controller.signal,
                referrerPolicy: "no-referrer"
            },
            "text")
            .then((response) => {
                if (!response) {
                    setIsEDPUnblockInstalled(false);
                } else {
                    return JSON.parse(response);
                }
            })
            .then((response) => {
                let code;
                if (accountsListState[activeAccount].firstName === "Guest") {
                    code = 49969;
                } else {
                    code = response.code;
                }
                if (code === 200) {
                    const oldTimeline = structuredClone(timeline);
                    oldTimeline[activeAccount] = response.data;
                    setTimeline(oldTimeline);
                    setTokenState(response.token);
                } else if (code === 520 || code === 525) {
                    // token invalide
                    requireLogin();
                }
                setTokenState((old) => (response?.token || old));
            })
            .finally(() => {
                abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
            })
    }

    /*
     * Couleurs personnalisees des matieres, synchronisees entre appareils via
     * /edp-prefs (api/prefs.js sur Vercel). Compte invite ou serveur non
     * configure (dev local) : { available: false }, les couleurs restent sur
     * l'appareil.
     */
    async function fetchSubjectColors() {
        const account = accountsListState[activeAccount];
        if (!account || account.firstName === "Guest") {
            return { available: false };
        }
        try {
            const response = await fetch(`/edp-prefs?account=${encodeURIComponent(account.id)}`, { cache: "no-store" });
            if (!response.ok) {
                return { available: false };
            }
            const payload = await response.json();
            return { available: true, colors: payload.data?.colors ?? {}, updatedAt: payload.data?.updatedAt ?? 0 };
        } catch {
            return { available: false };
        }
    }

    async function saveSubjectColors(colors) {
        const account = accountsListState[activeAccount];
        if (!account || account.firstName === "Guest") {
            return { ok: true, localOnly: true };
        }
        try {
            const response = await fetch(`/edp-prefs?account=${encodeURIComponent(account.id)}`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "X-Token": tokenState,
                    "2FA-Token": token2faState,
                },
                body: JSON.stringify({ colors }),
            });
            const payload = await response.json().catch(() => ({}));
            // Le serveur a utilise la session pour verifier le compte : on
            // reprend le jeton renouvele par EcoleDirecte.
            const newToken = payload.token || response.headers.get("x-token");
            if (newToken) {
                setTokenState(newToken);
            }
            if (response.status === 503 || response.status === 404) {
                return { ok: true, localOnly: true };
            }
            if (!response.ok) {
                return { ok: false, message: payload.message || "La synchronisation a échoué." };
            }
            return { ok: true, updatedAt: payload.data?.updatedAt };
        } catch {
            return { ok: false, message: "Pas de connexion : couleurs enregistrées sur cet appareil." };
        }
    }

    // Emploi du temps fictif du compte invite : meme semaine type repetee sur
    // la periode demandee, avec un cours annule, un modifie et des devoirs.
    function buildGuestTimetable(startDate, endDate) {
        const weekPattern = {
            1: [["08:00", "09:00", "MATHEMATIQUES", "MATHS", "#4f7cff", "Mme PETIT A.", "B204"], ["09:00", "10:00", "FRANCAIS", "FRANC", "#e07a5f", "M. GIRARD P.", "A112"], ["10:15", "12:15", "PHYSIQUE-CHIMIE", "PH-CH", "#3d9970", "Mme MARTIN C.", "LABO 2"], ["13:30", "14:30", "ANGLAIS LV1", "AGL1", "#b565d9", "Mme LEFEBVRE J.", "C015"], ["14:30", "16:30", "ED. PHYSIQUE & SPORT.", "EPS", "#f2a541", "M. ROUX T.", "GYMNASE"]],
            2: [["08:00", "10:00", "HISTOIRE-GEOGRAPHIE", "HI-GE", "#c9a227", "M. BERNARD L.", "A205"], ["10:15", "11:15", "MATHEMATIQUES", "MATHS", "#4f7cff", "Mme PETIT A.", "B204"], ["11:15", "12:15", "ANGLAIS LV1", "AGL1", "#b565d9", "Mme LEFEBVRE J.", "C015"], ["13:30", "15:30", "SCIENCES ECO. & SOCIALES", "SES", "#2bb3a3", "Mme MOREL S.", "B101"]],
            3: [["08:00", "09:00", "FRANCAIS", "FRANC", "#e07a5f", "M. GIRARD P.", "A112"], ["09:00", "11:00", "MATHEMATIQUES", "MATHS", "#4f7cff", "Mme PETIT A.", "B204"], ["11:00", "12:00", "ENS. MORAL & CIVIQUE", "EMC", "#8d99ae", "M. BERNARD L.", "A205"]],
            4: [["08:00", "10:00", "PHYSIQUE-CHIMIE", "PH-CH", "#3d9970", "Mme MARTIN C.", "LABO 2"], ["10:15", "12:15", "FRANCAIS", "FRANC", "#e07a5f", "M. GIRARD P.", "A112"], ["13:30", "14:30", "HISTOIRE-GEOGRAPHIE", "HI-GE", "#c9a227", "M. BERNARD L.", "A205"], ["14:30", "16:30", "NUMERIQUE SC. INFORM.", "NSI", "#ef476f", "M. FOURNIER N.", "INFO 1"]],
            5: [["08:00", "09:00", "ANGLAIS LV1", "AGL1", "#b565d9", "Mme LEFEBVRE J.", "C015"], ["09:00", "10:00", "MATHEMATIQUES", "MATHS", "#4f7cff", "Mme PETIT A.", "B204"], ["10:15", "12:15", "SCIENCES ECO. & SOCIALES", "SES", "#2bb3a3", "Mme MOREL S.", "B101"], ["13:30", "15:30", "NUMERIQUE SC. INFORM.", "NSI", "#ef476f", "M. FOURNIER N.", "INFO 1"]],
        };
        const courses = [];
        for (let day = new Date(startDate); day <= endDate; day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)) {
            const iso = getLocalISODate(day);
            (weekPattern[day.getDay()] ?? []).forEach(([start, end, matiere, codeMatiere, color, prof, salle], index) => {
                const seed = day.getDate() + index;
                courses.push({
                    id: Number(`${iso.replaceAll("-", "")}${index}`),
                    text: matiere,
                    matiere,
                    codeMatiere,
                    typeCours: "COURS",
                    start_date: `${iso} ${start}`,
                    end_date: `${iso} ${end}`,
                    color,
                    prof,
                    salle,
                    classe: "Pcpt",
                    // Chaque semaine : un cours annule (mercredi) et un modifie (jeudi).
                    isAnnule: day.getDay() === 3 && index === 1,
                    isModifie: (day.getDay() === 4 && index === 0) || seed % 13 === 0,
                    dispense: 0,
                    devoirAFaire: codeMatiere === "MATHS" || seed % 5 === 0,
                    contenuDeSeance: seed % 4 === 0,
                });
            });
        }
        return courses;
    }

    async function fetchTimetable({ startDate, endDate, controller = (new AbortController()) }) {
        if (accountsListState[activeAccount]?.firstName === "Guest") {
            await new Promise((resolve) => setTimeout(resolve, 300));
            return buildGuestTimetable(startDate, endDate);
        }
        abortControllers.current.push(controller);

        try {
            const data = {
                dateDebut: getLocalISODate(startDate),
                dateFin: getLocalISODate(endDate),
                avecTrous: false,
            };
            const timetableResponse = await edpFetch(
                `${apiRoot()}/v3/E/${accountsListState[activeAccount].id}/emploidutemps.awp?verbe=get&v=${apiVersion}`,
                {
                    method: "POST",
                    headers: {
                        "X-Token": tokenState,
                        "2FA-Token": token2faState,
                        "Content-Type": bodyContentType(),
                    },
                    body: `data=${JSON.stringify(data)}`,
                    signal: controller.signal,
                    referrerPolicy: "no-referrer",
                },
                "json",
            );

            if (timetableResponse.code === 520 || timetableResponse.code === 525) {
                requireLogin();
                throw new Error("Votre session a expiré. Reconnectez-vous pour actualiser l’emploi du temps.");
            }
            if (timetableResponse.code !== 200) {
                throw new Error(timetableResponse.message || "EcoleDirecte n’a pas pu fournir l’emploi du temps.");
            }

            rememberDefaultSubjectColors(accountsListState[activeAccount].id, timetableResponse.data);
            const timetableToken = timetableResponse.token || tokenState;
            setTokenState((old) => timetableResponse.token || old);

            try {
                const homeworkResponse = await edpFetch(
                    `${apiRoot()}/v3/Eleves/${accountsListState[activeAccount].id}/cahierdetexte.awp?verbe=get&v=${apiVersion}`,
                    {
                        method: "POST",
                        headers: {
                            "X-Token": timetableToken,
                            "2FA-Token": token2faState,
                            "Content-Type": bodyContentType(),
                        },
                        body: "data={}",
                        signal: controller.signal,
                        referrerPolicy: "no-referrer",
                    },
                    "json",
                );

                if (homeworkResponse.code === 200) {
                    setTokenState((old) => homeworkResponse.token || old);
                    return enrichTimetableWithHomework(timetableResponse.data, homeworkResponse.data);
                }
                if (homeworkResponse.code === 520 || homeworkResponse.code === 525) {
                    requireLogin();
                    throw new Error("Votre session a expiré. Reconnectez-vous pour actualiser l’emploi du temps.");
                }
            } catch (homeworkError) {
                if (homeworkError?.name === "AbortError") {
                    throw homeworkError;
                }
                if (homeworkError?.message?.startsWith("Votre session a expiré")) {
                    throw homeworkError;
                }
                console.warn("Impossible d’enrichir l’emploi du temps avec le cahier de texte.", homeworkError);
            }

            return enrichTimetableWithHomework(timetableResponse.data, {});
        } catch (error) {
            if (error.message === "Unexpected token 'P', \"Proxy error\" is not valid JSON") {
                setProxyError(true);
            }
            throw error;
        } finally {
            const controllerIndex = abortControllers.current.indexOf(controller);
            if (controllerIndex !== -1) {
                abortControllers.current.splice(controllerIndex, 1);
            }
        }
    }

    async function fetchTimetableCoursework({ course, controller = (new AbortController()) }) {
        if (accountsListState[activeAccount]?.firstName === "Guest") {
            await new Promise((resolve) => setTimeout(resolve, 300));
            const toBase64 = (html) => btoa(unescape(encodeURIComponent(html)));
            return [{
                id: `guest-${course.id}`,
                subject: course.subject,
                teacher: course.teacher,
                isInterrogation: course.codeMatiere === "MATHS",
                isDone: course.devoirAFaire ? false : null,
                hasHomework: course.devoirAFaire,
                homeworkContent: course.devoirAFaire ? toBase64("<p>Exercices 4 et 5 page 112. Relire la leçon avant le cours.</p>") : "",
                sessionContent: course.contenuDeSeance ? toBase64("<p>Correction du devoir, puis début du chapitre suivant.</p>") : "",
                files: [],
                sessionFiles: [],
            }];
        }
        abortControllers.current.push(controller);

        try {
            const courseDate = getLocalISODate(course.start);
            const response = await edpFetch(
                `${apiRoot()}/v3/Eleves/${accountsListState[activeAccount].id}/cahierdetexte/${courseDate}.awp?verbe=get&v=${apiVersion}`,
                {
                    method: "POST",
                    headers: {
                        "X-Token": tokenState,
                        "2FA-Token": token2faState,
                        "Content-Type": bodyContentType(),
                    },
                    body: "data={}",
                    signal: controller.signal,
                    referrerPolicy: "no-referrer",
                },
                "json",
            );

            if (response.code === 520 || response.code === 525) {
                requireLogin();
                throw new Error("Votre session a expiré. Reconnectez-vous pour afficher le travail associé.");
            }
            if (response.code !== 200) {
                throw new Error(response.message || "Le cahier de texte n’a pas pu être chargé.");
            }

            setTokenState((old) => response.token || old);

            return (response.data?.matieres ?? [])
                .filter((item) => homeworkMatchesCourse(item, course))
                .map((item) => {
                    const homework = item.aFaire && typeof item.aFaire === "object" ? item.aFaire : null;
                    const sessionContent = item.contenuDeSeance || homework?.contenuDeSeance || null;
                    const homeworkId = homework?.idDevoir || item.id;

                    return {
                        id: item.id || homeworkId,
                        subject: item.matiere || course.subject,
                        teacher: item.nomProf || course.teacher,
                        hasHomework: homework !== null,
                        isInterrogation: apiBoolean(item.interrogation),
                        isDone: homework ? apiBoolean(homework.effectue) : null,
                        assignedOn: homework?.donneLe || null,
                        homeworkContent: homework?.contenu || "",
                        sessionContent: sessionContent?.contenu || "",
                        files: (homework?.documents ?? []).map((document) => (
                            new File(document.id, document.type, document.libelle, undefined, { idDevoir: homeworkId })
                        )),
                        sessionFiles: (sessionContent?.documents ?? []).map((document) => (
                            new File(document.id, document.type, document.libelle, undefined, { idDevoir: homeworkId })
                        )),
                    };
                })
                .filter((item) => item.hasHomework || item.homeworkContent || item.sessionContent || item.files.length || item.sessionFiles.length);
        } catch (error) {
            if (error.message === "Unexpected token 'P', \"Proxy error\" is not valid JSON") {
                setProxyError(true);
            }
            throw error;
        } finally {
            const controllerIndex = abortControllers.current.indexOf(controller);
            if (controllerIndex !== -1) {
                abortControllers.current.splice(controllerIndex, 1);
            }
        }
    }

    async function fetchUserGrades(controller = (new AbortController())) {
        abortControllers.current.push(controller);
        const userId = activeAccount;
        const data = {
            anneeScolaire: getUserSettingValue("isSchoolYearEnabled") ? getUserSettingValue("schoolYear").join("-") : "",
        }
        edpFetch(
            `${apiRoot()}/v3/eleves/${accountsListState[userId].id}/notes.awp?verbe=get&v=${apiVersion}`,
            {
                method: "POST",
                headers: {
                    "X-Token": tokenState,
                    "2FA-Token": token2faState,
                },
                body: `data=${JSON.stringify(data)}`,
                signal: controller.signal,
                referrerPolicy: "no-referrer",
            },
            "json"
        )
            .then((response) => {
                let code;
                if (accountsListState[activeAccount].firstName === "Guest") {
                    code = 49969;
                } else {
                    code = response.code;
                }
                if (code === 200) {
                    let usersGrades = structuredClone(grades);
                    usersGrades[userId] = response.data;
                    // usersGrades[userId] = testGrades.data;
                    setGrades(usersGrades);
                } else if (code === 520 || code === 525) {
                    // token invalide
                    requireLogin();
                } else if (code === 49969) {
                    let usersGrades = structuredClone(grades);
                    import("./data/grades.json").then((module) => {
                        usersGrades[userId] = module.data;
                        setGrades(usersGrades);
                    })
                }
                setTokenState((old) => (response?.token || old));
            })
            .finally(() => {
                abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
            })
    }

    async function fetchHomeworks(controller = (new AbortController()), date = "incoming") {
        /**
         * Fetch user homeworks
         * @param controller AbortController
         * @param date fetch the specified date (Date object) ; default value: "incoming": will fetch the incoming homeworks 
         */
        abortControllers.current.push(controller);
        const userId = activeAccount;

        let endpoint;
        if (date === "incoming") {
            endpoint = "cahierdetexte";
        } else {
            endpoint = "cahierdetexte/" + getISODate(date);
        }
        if (accountsListState[activeAccount].firstName === "Guest") {
            if (date === "incoming") {
                import("./data/homeworks.json").then((module) => {
                    changeUserData("sortedHomeworks", sortNextHomeworks(buildGuestHomeworks(module.data)))
                })
            } else {
                import("./data/homeworks.json").then((module) => {
                    const day = getISODate(date);
                    changeUserData("sortedHomeworks", { ...getUserData("sortedHomeworks"), ...sortDayHomeworks({ [day]: buildGuestHomeworkDay(day, buildGuestHomeworks(module.data)) }) })
                })
            }
            abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
        } else {
            edpFetch(
                `${apiRoot()}/v3/Eleves/${accountsListState[userId].id}/${endpoint}.awp?verbe=get&v=${apiVersion}`,
                {
                    method: "POST",
                    headers: {
                        "X-Token": tokenState,
                        "2FA-Token": token2faState,
                    },
                    body: "data={}",
                    signal: controller.signal
                },
                "json"
            )
                .then((response) => {
                    const code = response.code;
                    if (code === 200) {
                        if (date === "incoming") {
                            changeUserData("sortedHomeworks", { ...sortNextHomeworks(response.data), ...getUserData("sortedHomeworks") })
                        } else {
                            changeUserData("sortedHomeworks", { ...getUserData("sortedHomeworks"), ...sortDayHomeworks({ [response.data.date]: response.data.matieres }) })
                        }
                    } else if (code === 520 || code === 525) {
                        // token invalide
                        console.log("INVALID TOKEN: LOGIN REQUIRED");
                        requireLogin();
                    }
                    setTokenState((old) => (response?.token || old));
                })
                .catch((error) => {
                    if (error.message === "Unexpected token 'P', \"Proxy error\" is not valid JSON") {
                        setProxyError(true);
                    } else {
                        console.error(error)
                    }
                })
                .finally(() => {
                    abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
                })
        }
    }

    async function fetchHomeworksSequentially(controller = new AbortController(), date = "incoming") {
        abortControllers.current.push(controller);
        const userId = activeAccount;

        let endpoint;
        if (date === "incoming") {
            endpoint = "cahierdetexte";
        } else {
            endpoint = "cahierdetexte/" + getISODate(date);
        }

        if (accountsListState[activeAccount].firstName === "Guest") {
            if (date === "incoming") {
                const module = await import("./data/homeworks.json");
                changeUserData("sortedHomeworks", sortNextHomeworks(buildGuestHomeworks(module.data)));
            } else {
                const module = await import("./data/homeworks.json");
                const day = getISODate(date);
                changeUserData("sortedHomeworks", {
                    ...getUserData("sortedHomeworks"),
                    ...sortDayHomeworks({ [day]: buildGuestHomeworkDay(day, buildGuestHomeworks(module.data)) })
                });
            }
            abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
        } else {
            try {
                const response = await edpFetch(
                    `${apiRoot()}/v3/Eleves/${accountsListState[userId].id}/${endpoint}.awp?verbe=get&v=${apiVersion}`,
                    {
                        method: "POST",
                        headers: {
                            "X-Token": tokenState,
                            "2FA-Token": token2faState,
                        },
                        body: "data={}",
                        signal: controller.signal
                    },
                    "json"
                );
                const responseData = await response;
                const code = responseData.code;
                if (code === 200) {
                    if (date === "incoming") {
                        changeUserData("sortedHomeworks", {
                            ...sortNextHomeworks(responseData.data),
                            ...getUserData("sortedHomeworks")
                        });
                    } else {
                        changeUserData("sortedHomeworks", {
                            ...getUserData("sortedHomeworks"),
                            ...sortDayHomeworks({ [responseData.data.date]: responseData.data.matieres })
                        });
                    }
                } else if (code === 520 || code === 525) {
                    console.log("INVALID TOKEN: LOGIN REQUIRED");
                    requireLogin();
                }
                setTokenState(old => responseData?.token || old);
            } finally {
                abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
            }
        }
    }


    async function fetchHomeworksDone({ tasksDone = [], tasksNotDone = [] }, controller = (new AbortController())) {
        /**
         * Change the state of selected homeworks
         * @param tasksDone Tasks switched to true 
         * @param tasksNotDone Tasks switched to false
         * These two paramerters are in a single object 
         * @param controller AbortController
         */
        abortControllers.current.push(controller);
        const userId = activeAccount;

        return edpFetch(
            `${apiRoot()}/v3/Eleves/${accountsListState[userId].id}/cahierdetexte.awp?verbe=put&v=${apiVersion}`,
            {
                method: "POST",
                headers: {
                    "X-Token": tokenState,
                    "2FA-Token": token2faState,
                },
                body: "data=" + JSON.stringify({ idDevoirsEffectues: tasksDone, idDevoirsNonEffectues: tasksNotDone }),
                signal: controller.signal
            },
            "json"
        )
            .then((response) => {
                let code;
                if (accountsListState[activeAccount].firstName === "Guest") {
                    code = 49969;
                } else {
                    code = response.code;
                }
                if (code === 520 || code === 525) {
                    // token invalide
                    console.log("INVALID TOKEN: LOGIN REQUIRED");
                    requireLogin();
                }
                setTokenState((old) => (response?.token || old));
            })
            .finally(() => {
                abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
            })
    }


    async function fetchMessages(folderId = 0, controller = (new AbortController())) {

        const oldMessageFolders = useUserData("messageFolders").get();
        if (oldMessageFolders && oldMessageFolders?.length > 0) {
            if (oldMessageFolders.find((item) => item.id === folderId)?.fetchInitiated) {
                return;
            } else {
                oldMessageFolders.find((item) => item.id === folderId).fetchInitiated = true;
                useUserData("messageFolders").set(oldMessageFolders)
            }
        }

        abortControllers.current.push(controller);
        const userId = activeAccount;
        const data = {
            anneeMessages: getCurrentSchoolYear().join("-"),
        }
        // handle special folders (this is done that way because special folders are not considered as folders by EcoleDirecte but need to be fetched differently)
        let specialFolderType = "received";
        if (folderId === -1) {
            specialFolderType = "sent";
            // set the folderId to 0 to avoid errors
            folderId = 0;
        } else if (folderId === -2) {
            specialFolderType = "archived";
            folderId = 0;
        } else if (folderId === -4) {
            specialFolderType = "draft";
            folderId = 0;
        }
        edpFetch(
            `${apiRoot()}/v3/${accountsListState[userId].accountType === "E" ? "eleves/" + accountsListState[userId].id : "familles/" + accountsListState[userId].familyId}/messages.awp?force=false&typeRecuperation=${specialFolderType}&idClasseur=${folderId}&orderBy=date&order=desc&query=&onlyRead=&getAll=1&verbe=get&v=${apiVersion}`,
            {
                method: "POST",
                headers: {
                    "X-Token": tokenState,
                    "2FA-Token": token2faState,
                },
                body: `data=${JSON.stringify(data)}`,
                signal: controller.signal,
                referrerPolicy: "no-referrer",
            },
            "json"
        )
            .then((response) => {
                let code;
                if (accountsListState[activeAccount].firstName === "Guest") {
                    code = 49969;
                } else {
                    code = response.code;
                }
                if (code === 200) {
                    let oldSortedMessages = useUserData("sortedMessages").get();
                    if (oldSortedMessages === undefined) {
                        oldSortedMessages = [];
                    }

                    // we've added the specialFolderType to the function to handle the special folders (to handle different data path for special folders and special folderId)
                    oldSortedMessages.push(sortMessages(response.data, specialFolderType));
                    // if in oldSortedMessages there is multiple times the same message, we remove the duplicates
                    oldSortedMessages = oldSortedMessages.flat().filter((item, index, self) => self.findIndex((item2) => item2.id === item.id) === index);
                    if (specialFolderType === "sent") {
                        // set the folderId back to -1 to than handle the special folders
                        folderId = -1;
                    } else if (specialFolderType === "archived") {
                        folderId = -2;
                    } else if (specialFolderType === "draft") {
                        folderId = -4;
                    }
                    changeUserData("sortedMessages", oldSortedMessages.flat());
                    changeUserData("messageFolders", sortMessageFolders(response.data, folderId));
                } else if (code === 520 || code === 525) {
                    // token invalide
                    requireLogin();
                } else if (code === 49969) {
                    // Compte invite : messages fictifs de src/data/messages.json,
                    // uniquement dans la boite de reception.
                    import("./data/messages.json").then((module) => {
                        const guestMessages = specialFolderType === "received" ? sortMessages(module.data, "received") : [];
                        const oldSortedMessages = useUserData("sortedMessages").get() ?? [];
                        const merged = oldSortedMessages.concat(guestMessages).filter((item, index, self) => self.findIndex((item2) => item2.id === item.id) === index);
                        const guestFolderId = { sent: -1, archived: -2, draft: -4 }[specialFolderType] ?? folderId;
                        changeUserData("sortedMessages", merged);
                        changeUserData("messageFolders", sortMessageFolders(module.data, guestFolderId));
                    })
                }
                setTokenState((old) => (response?.token || old));
            })
            .finally(() => {
                abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
            })
    }

    async function fetchMessageContent(id, controller) {
        const oldSortedMessages = useUserData("sortedMessages").get();
        if (oldSortedMessages && oldSortedMessages?.length > 0) {
            const targetMessageIdx = oldSortedMessages.findIndex((item) => item.id === id);
            if (oldSortedMessages[targetMessageIdx].content !== null) {
                return;
            }
        }
        abortControllers.current.push(controller);
        const userId = activeAccount;
        const data = {
            anneeMessages: getCurrentSchoolYear().join("-"),
        }

        const mode = (oldSortedMessages.find((item) => item.id === id).folderId === -1 || oldSortedMessages.find((item) => item.id === id).folderId === -4) ? "expediteur" : "destinataire";

        edpFetch(
            `${apiRoot()}/v3/${accountsListState[userId].accountType === "E" ? "eleves/" + accountsListState[userId].id : "familles/" + accountsListState[userId].familyId}/messages/${id}.awp?verbe=get&mode=${mode}&v=${apiVersion}`,
            {
                method: "POST",
                headers: {
                    "X-Token": tokenState,
                    "2FA-Token": token2faState,
                },
                body: `data=${JSON.stringify(data)}`,
                signal: controller.signal,
                referrerPolicy: "no-referrer",
            },
            "json"
        )
            .then((response) => {
                let code;
                if (accountsListState[activeAccount].firstName === "Guest") {
                    code = 49969;
                } else {
                    code = response.code;
                }
                if (code === 200) {
                    sortMessageContent(response.data)
                } else if (code === 520 || code === 525) {
                    // token invalide
                    requireLogin();
                } else if (code === 49969) {
                    import("./data/messages.json").then((module) => {
                        sortMessageContent(module.contents[id]);
                    })
                }
                setTokenState((old) => (response?.token || old));
            })
            .finally(() => {
                abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
            })
    }

    async function fetchMessageMarkAsUnread(ids = [], controller) {
        if (ids.length < 1) {
            return;
        }
        abortControllers.current.push(controller);
        const userId = activeAccount;
        const data = {
            anneeMessages: getCurrentSchoolYear().join("-"),
            action: "marquerCommeNonLu",
            ids: ids
        }
        edpFetch(
            `${apiRoot()}/v3/${accountsListState[userId].accountType === "E" ? "eleves/" + accountsListState[userId].id : "familles/" + accountsListState[userId].familyId}/messages.awp?verbe=put&v=${apiVersion}`,
            {
                method: "POST",
                headers: {
                    "X-Token": tokenState,
                    "2FA-Token": token2faState,
                },
                body: `data=${JSON.stringify(data)}`,
                signal: controller.signal,
                referrerPolicy: "no-referrer",
            },
            "json"
        )
            .then((response) => {
                let code;
                if (accountsListState[activeAccount].firstName === "Guest") {
                    code = 49969;
                } else {
                    code = response.code;
                }
                if (code === 200) {
                    // message successfully marked as unread
                } else if (code === 520 || code === 525) {
                    // token invalide
                    requireLogin();
                }
                setTokenState((old) => (response?.token || old));
            })
            .finally(() => {
                abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
            })
    }


    async function fetchSchoolLife(controller = (new AbortController())) {
        abortControllers.current.push(controller);
        const data = {
            anneeScolaire: ""
        }

        edpFetch(`${apiRoot()}/v3/eleves/${accountsListState[activeAccount].id}/viescolaire.awp?verbe=get&v=${apiVersion}`,
            {
                method: "POST",
                headers: {
                    // "user-agent": navigator.userAgent,
                    "X-Token": tokenState,
                    "2FA-Token": token2faState,
                },
                body: `data=${JSON.stringify(data)}`,
                signal: controller.signal,
                referrerPolicy: "no-referrer"
            },
            "json")
            .then((response) => {
                let code;
                if (accountsListState[activeAccount].firstName === "Guest") {
                    code = 403;
                } else {
                    code = response.code;
                }
                if (code === 200 || code === 210) { // 210: quand l'utilisateur n'a pas de retard/absence/sanction
                    const oldSchoolLife = structuredClone(schoolLife);
                    oldSchoolLife[activeAccount] = response.data;
                    setSchoolLife(oldSchoolLife);
                    setTokenState(response.token);
                } else if (code === 520 || code === 525) {
                    // token invalide
                    console.log("INVALID TOKEN: LOGIN REQUIRED");
                    requireLogin();
                } else if (code === 403) {
                    setTokenState((old) => (response.token || old));
                }
            })
            .catch((error) => {
                if (error.message === "Unexpected token 'P', \"Proxy error\" is not valid JSON") {
                    setProxyError(true);
                }
            })
            .finally(() => {
                abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
            })
    }

    function fetchA2F({ method = "get", choice = "", callback = (() => { }), errorCallback = (() => { }), controller = (new AbortController()) }) {
        abortControllers.current.push(controller);
        fetch(
            `${apiRoot()}/v3/connexion/doubleauth.awp?verbe=${method}&v=${apiVersion}`,
            {
                method: "POST",
                headers: {
                    "X-Token": tokenState,
                    "2FA-Token": token2faState,
                    "Content-Type": bodyContentType()
                },
                body: `data=${choice ? JSON.stringify({ choix: choice }) : "{}"}`,
                signal: controller.signal,
                referrerPolicy: "no-referrer",
            },
            "json"
        )
            .then(response =>
              response.json().then(json => [response.headers, json])
            )
            .then(([headers, response]) => {
                const rtoken = headers.get("x-token")
                const rtoken2fa = headers.get("2fa-token")

                let code = response.code;
                if (code === 200) {
                    if (method === "post") {
                        setA2FInfo(response.data);
                    }

                    callback(response);
                } else if (code === 520 || code === 525) {
                    console.log("INVALID TOKEN: LOGIN REQUIRED");
                    requireLogin();
                } else {
                    errorCallback(response)
                }
                setTokenState((old) => (rtoken || old));
                setToken2faState((old) => (rtoken2fa || old))
            })
            .finally(() => {
                abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
            })
    }

    async function createFolderStorage(name) {
        const data = {
            libelle: name,
        }
        edpFetch(`${apiRoot()}/v3/messagerie/classeurs.awp?verbe=post%26v=4.52.0`,
            {
                method: "POST",
                headers: {
                    "X-Token": tokenState,
                    "2FA-Token": token2faState,
                },
                body: `data=${JSON.stringify(data)}`,
                referrerPolicy: "no-referrer"
            },
        )
    }

    async function fetchFile(id, type, specialParams) {
        const { idDevoir } = specialParams
        const blob = await edpFetch(
            `${apiRoot()}/v3/telechargement.awp?verbe=get&fichierId=${id}&leTypeDeFichier=${type}${idDevoir ? `&idDevoir=${idDevoir}` : ""}`,
            {
                method: "POST",
                headers: {
                    "X-Token": tokenState,
                    "2FA-Token": token2faState,
                    "Content-Type": bodyContentType(),
                },
                body: `data=${JSON.stringify({ forceDownload: 0 })}`,
                referrerPolicy: "no-referrer"
            },
            "blob"
        ).catch(() => {
            throw new Error("Pas de réponse : vérifie ta connexion internet.");
        });
        if (!(blob instanceof Blob) || blob.size === 0) {
            throw new Error("Le fichier reçu est vide.");
        }
        // EcoleDirecte repond en JSON quand il refuse (session expiree...) :
        // on ne l'enregistre pas sous le nom du fichier.
        if (/json|text\/html/i.test(blob.type) || blob.size < 600) {
            const text = await blob.text().catch(() => "");
            let error = null;
            try { error = JSON.parse(text); } catch { /* vrai fichier texte */ }
            if (error && typeof error === "object" && "code" in error) {
                if (error.code === 520 || error.code === 525) {
                    throw new Error("Ta session a expiré : rouvre l'appli puis réessaie.");
                }
                throw new Error(error.message || `EcoleDirecte a refusé le téléchargement (code ${error.code}).`);
            }
            if (/text\/html/i.test(blob.type)) {
                throw new Error("EcoleDirecte n'a pas renvoyé le fichier. Réessaie dans un instant.");
            }
        }
        return blob;
    }

    async function fetchAdministrativeDocuments(selectedYear, controller = (new AbortController())) {
        abortControllers.current.push(controller);
        return edpFetch(`${apiRoot()}/v3/${accountsListState[activeAccount].accountType === "E" ? "eleves" : "famille"}Documents.awp?archive=${selectedYear}&verbe=get&v=${apiVersion}`,
            {
                method: "POST",
                headers: {
                    "X-Token": tokenState,
                    "2FA-Token": token2faState,
                    'Content-Type': bodyContentType()
                },
                body: 'data={}',
                signal: controller.signal,
                referrerPolicy: "no-referrer",
            },
            "json"
        )
            .then((response) => {
                let code = response.code;
                if (code === 200) {

                    const formatDocument = (documents) =>
                        documents.map((e) => {
                            const [year, month, day] = e.date.split('-');
                            const formattedDate = `${day}/${month}/${year}`;
                            return new File(e.id, e.type, `${e.libelle}.pdf`, undefined, { date: formattedDate });
                        });

                    const administrativeDocuments = formatDocument(response.data?.administratifs ?? []);
                    const notesDocuments = formatDocument(response.data?.notes ?? []);
                    const vieScolaireDocuments = formatDocument(response.data?.viescolaire ?? []);
                    const entrepriseDocuments = formatDocument(response.data?.entreprises ?? []);
                    const facturesDocuments = formatDocument(response.data?.factures ?? []);
                    // const insReinsDocuments = formatDocument(response.data.inscriptionsReinscriptions);


                    const responseDocuments = {
                        administratifs: administrativeDocuments,
                        notes: notesDocuments,
                        viescolaire: vieScolaireDocuments,
                        entreprises: entrepriseDocuments,
                        factures: facturesDocuments,
                        // inscriptionsReinscriptions: insReinsDocuments
                    }

                    changeUserData("administrativeDocuments", responseDocuments);
                } else if (code === 520 || code === 525) {
                    console.log("INVALID TOKEN: LOGIN REQUIRED");
                    requireLogin();
                }
                setTokenState((old) => (response?.token || old));
            })
            .finally(() => {
                abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
            });
    }

    async function renameFolder(id, name, controller = (new AbortController())) {
        abortControllers.current.push(controller);
        return edpFetch(
            `${apiRoot()}/v3/messagerie/classeur/${id}.awp?verbe=put&v=${apiVersion}`,
            {
                method: "POST",
                headers: {
                    "x-token": tokenState
                },
                body: `data=${JSON.stringify({ id, type: "classeur", icon: "fa-folder", order: 1, libelle: name, expired: Date.now() + 3600000 })}`,
                referrerPolicy: "no-referrer",
            },
            "json"
        ).then(response => {
            if (response.code === 200) {
                const oldMessageFolders = useUserData("messageFolders").get();
                // the updated folder should be edited in order no modify the libelle of the correct folder
                const updatedFolders = oldMessageFolders.map(folder => {
                    if (folder.id === id) {
                        return { ...folder, name };
                    }
                    return folder;
                });
                useUserData("messageFolders").set(updatedFolders);
            }
            // TODO: handle errors
        }).finally(() => {
            abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
        });
    }

    async function deleteFolder(id, controller = new AbortController()) {
        abortControllers.current.push(controller);
        return edpFetch(
            `${apiRoot()}/v3/messagerie/classeur/${id}.awp?verbe=delete&v=${apiVersion}`,
            {
                method: "POST",
                headers: {
                    "x-token": tokenState
                },
                body: "data={}",
                signal: controller.signal,
                referrerPolicy: "no-referrer",
            },
            "json"
        ).then(response => {
            if (response.code === 200) {
                const oldMessageFolders = useUserData("messageFolders").get();
                // delete the folder from the list of folders
                const updatedFolders = oldMessageFolders.filter(folder => folder.id !== id);
                useUserData("messageFolders").set(updatedFolders);
                return true;
            }
            // TODO: handle errors (ex: "Dossier non vide")
        }).finally(() => {
            abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
        });
    }

    async function createFolder(name, controller = new AbortController()) {
        abortControllers.current.push(controller);
        return edpFetch(
            `${apiRoot()}/v3/messagerie/classeurs.awp?verbe=post&v=${apiVersion}`,
            {
                method: "POST",
                headers: {
                    "x-token": tokenState
                },
                body: `data=${JSON.stringify({ libelle: name })}`,
                signal: controller.signal,
                referrerPolicy: "no-referrer",
            },
            "json"
        ).then(response => {
            if (response.code === 200) {
                const oldMessageFolders = useUserData("messageFolders").get();
                const newFolder = {
                    id: response.data.id,
                    name: response.data.libelle,
                    fetchInitiated: false,
                    fetched: false
                };
                const updatedFolders = [...oldMessageFolders, newFolder];
                useUserData("messageFolders").set(updatedFolders);
                return response.data.id;
            }
        }).finally(() => {
            abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
        });
    }

    async function archiveMessage(id, controller = new AbortController()) {
        abortControllers.current.push(controller);
        return edpFetch(
            `${apiRoot()}/v3/${accountsListState[activeAccount].accountType === "E" ? "eleves/" + accountsListState[activeAccount].id : "familles/" + accountsListState[activeAccount].familyId}/messages.awp?verbe=put&v=${apiVersion}`,
            {
                method: "POST",
                headers: {
                    "x-token": tokenState
                },
                body: `data=${encodeURIComponent(JSON.stringify({ action: "archiver", ids: [id], anneeMessages: getCurrentSchoolYear().join("-") }))}`,
                signal: controller.signal,
                referrerPolicy: "no-referrer",
            },
            "json"
        ).then(response => {
            if (response.code === 200) {
                //move the message to the -3 folder
                const oldSortedMessages = useUserData("sortedMessages").get();
                const updatedMessages = oldSortedMessages.map(message => {
                    if (message.id === id) {
                        return { ...message, folderId: -2 };
                    }
                    return message;
                });
                updatedMessages.sort((a, b) => new Date(b.date) - new Date(a.date));
                changeUserData("sortedMessages", updatedMessages);
                console.log("Message archivé avec succès");
                return true;
            }
        }).finally(() => {
            abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
        });
    }

    async function unarchiveMessage(id, controller = new AbortController()) {
        abortControllers.current.push(controller);
        return edpFetch(
            `${apiRoot()}/v3/${accountsListState[activeAccount].accountType === "E" ? "eleves/" + accountsListState[activeAccount].id : "familles/" + accountsListState[activeAccount].familyId}/messages.awp?verbe=put&v=${apiVersion}`,
            {
                method: "POST",
                headers: {
                    "x-token": tokenState
                },
                body: `data=${encodeURIComponent(JSON.stringify({ action: "desarchiver", ids: [id], anneeMessages: getCurrentSchoolYear().join("-") }))}`,
                signal: controller.signal,
                referrerPolicy: "no-referrer",
            },
            "json"
        ).then(response => {
            if (response.code === 200) {
                // move the message to the 0 folder
                const oldSortedMessages = useUserData("sortedMessages").get();
                const updatedMessages = oldSortedMessages.map(message => {
                    if (message.id === id) {
                        return { ...message, folderId: 0 };
                    }
                    return message;
                });
                // re-sort the messages by date
                updatedMessages.sort((a, b) => new Date(b.date) - new Date(a.date));
                changeUserData("sortedMessages", updatedMessages);
                console.log("Message désarchivé avec succès");
                return true;
            }
        }).finally(() => {
            abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
        });
    }

    async function moveMessage(ids, folderId, controller = new AbortController()) {
        abortControllers.current.push(controller);
        const userId = activeAccount;
        return edpFetch(
            `${apiRoot()}/v3/${accountsListState[userId].accountType === "E" ? "eleves/" + accountsListState[userId].id : "familles/" + accountsListState[userId].familyId}/messages.awp?verbe=put&v=${apiVersion}`,
            {
                method: "POST",
                headers: {
                    "x-token": tokenState
                },
                body: `data=${JSON.stringify({ action: "deplacer", idClasseur: folderId, ids: ids.map((id) => `${id}:-1`) })}`,
                signal: controller.signal,
                referrerPolicy: "no-referrer",
            },
            "json"
        ).then(response => {
            if (response.code === 200) {
                // move the message to the specified folder
                const oldSortedMessages = useUserData("sortedMessages").get();
                const updatedMessages = oldSortedMessages.map(message => {
                    if (ids.includes(message.id)) {
                        return { ...message, folderId };
                    }
                    return message;
                });
                updatedMessages.sort((a, b) => new Date(b.date) - new Date(a.date));
                changeUserData("sortedMessages", updatedMessages);
                console.log("Message déplacé avec succès");
                return true;
            }
        }).finally(() => {
            abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
        });
    }

    async function deleteMessage(id, controller = new AbortController()) {
        abortControllers.current.push(controller);
        // the data is:
        // data = {
        //     "action": "supprimer",
        //     "ids": [
        //         16199
        //     ],
        //     "anneeMessages": "2024-2025",
        //     "idDossier": -5
        // }
        const userId = activeAccount;
        return edpFetch(
            `${apiRoot()}/v3/${accountsListState[userId].accountType === "E" ? "eleves/" + accountsListState[userId].id : "familles/" + accountsListState[userId].familyId}/messages.awp?verbe=put&v=${apiVersion}`,
            {
                method: "POST",
                headers: {
                    "x-token": tokenState
                },
                body: `data=${JSON.stringify({ action: "supprimer", ids: [id], anneeMessages: getCurrentSchoolYear().join("-"), idDossier: -5 })}`,
                signal: controller.signal,
                referrerPolicy: "no-referrer",
            },
            "json"
        ).then(response => {
            if (response.code === 200) {
                // delete the message from the list of messages
                const oldSortedMessages = useUserData("sortedMessages").get();
                const updatedMessages = oldSortedMessages.filter(message => message.id !== id);
                changeUserData("sortedMessages", updatedMessages);
                console.log("Message supprimé avec succès");
                return true;
            }
        }).finally(() => {
            abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
        });
    }

    /*
     * Ecriture de messages.
     *
     * Format releve dans le code du site officiel (messagerie-compose) :
     *   - contacts : POST messagerie/contacts/{professeurs|personnels}.awp?verbe=get
     *     (professeurs : + nom=<recherche>&idClasse=<id>), reponse data.contacts
     *   - envoi    : POST {eleves|familles}/{id}/messages.awp?verbe=post
     *     data = { message: {...}, anneeMessages: "" }
     *     `brouillon: true` enregistre un brouillon au lieu d'envoyer.
     */

    const isGuestAccount = () => accountsListState[activeAccount]?.firstName === "Guest";

    async function fetchMessageContacts(kind = "professeurs", search = "", controller = new AbortController()) {
        if (isGuestAccount()) {
            const module = await import("./data/messageContacts.json");
            const contacts = module[kind] ?? [];
            const query = removeAccents(search.toLowerCase());
            return contacts.filter((contact) => removeAccents(`${contact.prenom} ${contact.nom}`.toLowerCase()).includes(query));
        }

        const account = accountsListState[activeAccount];
        const params = new URLSearchParams({ verbe: "get", v: apiVersion });
        if (kind === "professeurs") {
            if (account.classId === undefined) {
                // Comptes connectes avant l'ajout de classId : il faut se reconnecter.
                throw new Error("NO_CLASS_ID");
            }
            params.set("nom", search);
            params.set("idClasse", account.classId);
        }

        abortControllers.current.push(controller);
        try {
            const response = await edpFetch(
                `${apiRoot()}/v3/messagerie/contacts/${kind}.awp?${params.toString()}`,
                {
                    method: "POST",
                    headers: {
                        "X-Token": tokenState,
                        "2FA-Token": token2faState,
                        "Content-Type": bodyContentType(),
                    },
                    body: "data={}",
                    signal: controller.signal,
                    referrerPolicy: "no-referrer",
                },
                "json"
            );
            setTokenState((old) => (response?.token || old));
            if (response.code === 520 || response.code === 525) {
                requireLogin();
                throw new Error("SESSION_EXPIRED");
            }
            if (response.code !== 200) {
                throw new Error(response.message || "CONTACTS_ERROR");
            }
            return response.data?.contacts ?? [];
        } finally {
            abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
        }
    }

    function encodeMessageContent(html) {
        // Comme le site officiel : caracteres non ASCII (et $ % @) en entites
        // HTML, puis base64. Apres l'echappement tout est ASCII, btoa suffit.
        let escaped = "";
        for (const char of html) {
            const codePoint = char.codePointAt(0);
            escaped += (codePoint > 127 || char === "$" || char === "%" || char === "@") ? `&#${codePoint};` : char;
        }
        return btoa(escaped);
    }

    async function sendMessage({ subject, htmlContent, recipients, responseId, isDraft = false }, controller = new AbortController()) {
        const account = accountsListState[activeAccount];

        const groupsByType = {};
        for (const recipient of recipients) {
            (groupsByType[recipient.type] ??= []).push({ ...recipient, isSelected: true, to_cc_cci: "to" });
        }
        const message = {
            subject,
            content: encodeMessageContent(htmlContent),
            groupesDestinataires: Object.entries(groupsByType).map(([type, destinataires]) => ({ destinataires, selection: { type } })),
            transfertFiles: [],
            files: [],
            read: true,
            from: { role: account.accountType === "E" ? "E" : "1", id: account.accountType === "E" ? account.id : account.familyId, read: true },
            brouillon: isDraft,
        };
        if (responseId) {
            message.responseId = responseId;
        }

        if (isGuestAccount()) {
            // Mode demonstration : rien n'est envoye.
            await new Promise((resolve) => setTimeout(resolve, 600));
            return { ok: true, guest: true };
        }

        abortControllers.current.push(controller);
        try {
            const response = await edpFetch(
                `${apiRoot()}/v3/${account.accountType === "E" ? "eleves/" + account.id : "familles/" + account.familyId}/messages.awp?verbe=post&v=${apiVersion}`,
                {
                    method: "POST",
                    headers: {
                        "X-Token": tokenState,
                        "2FA-Token": token2faState,
                        "Content-Type": bodyContentType(),
                    },
                    // encodeURIComponent obligatoire : le base64 contient des "+"
                    // qu'un corps form-urlencoded transformerait en espaces.
                    body: `data=${encodeURIComponent(JSON.stringify({ message, anneeMessages: "" }))}`,
                    signal: controller.signal,
                    referrerPolicy: "no-referrer",
                },
                "json"
            );
            setTokenState((old) => (response?.token || old));
            if (response.code === 520 || response.code === 525) {
                requireLogin();
                return { ok: false, message: "Votre session a expiré, reconnectez-vous." };
            }
            if (response.code !== 200) {
                return { ok: false, message: response.message || "EcoleDirecte a refusé le message." };
            }

            // Les dossiers Envoyes / Brouillons seront recharges a la prochaine ouverture.
            const folders = useUserData("messageFolders").get();
            if (folders) {
                changeUserData("messageFolders", folders.map((folder) => (folder.id === -1 || folder.id === -4) ? { ...folder, fetchInitiated: false, fetched: false } : folder));
                changeUserData("sortedMessages", (useUserData("sortedMessages").get() ?? []).filter((item) => item.folderId !== -1 && item.folderId !== -4));
            }
            return { ok: true, id: response.data?.id, message: response.message };
        } catch (error) {
            return { ok: false, message: "Impossible de contacter EcoleDirecte. Vérifiez votre connexion." };
        } finally {
            abortControllers.current.splice(abortControllers.current.indexOf(controller), 1);
        }
    }


    /////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
    //                                                                                                                                                                                 //
    //                                                                              End Of Fetch Functions                                                                             //
    //                                                                                                                                                                                 //
    /////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////


    /* ################################ CONNEXION/DÉCONNEXION ################################ */

    function setUserInfo(token, accountsList) {
        console.log("LOGGED IN ; TOKEN & ACCOUNTSLIST GOT");
        setTokenState(token);
        setAccountsListState(accountsList);
        setGrades(createUserLists(accountsList.length));
        setHomeworks(createUserLists(accountsList.length));
        setTimeline(createUserLists(accountsList.length));
        setSchoolLife(createUserLists(accountsList.length));
        setUserSettings(initSettings(accountsList));
        setUserData(initData(accountsList.length));
        // localStorage.setItem("token", token);
        // localStorage.setItem("accountsList", JSON.stringify(accountsList));
    }

    // Annee des notes changee : on oublie les notes deja chargees (et leur tri)
    // pour que l'onglet Notes recharge celles de la nouvelle annee.
    function resetGrades() {
        setGrades([]);
        changeUserData("sortedGrades", undefined);
        changeUserData("generalAverageHistory", undefined);
        changeUserData("lastGrades", undefined);
    }

    function resetUserData(hard = true) {
        if (hard) {
            setUserIds({});
            setActiveAccount(0);
            // localStorage.removeItem(lsIdName);
            localStorage.removeItem("encryptedUserIds");
        }
        setUserData([])
        setGrades([]);
        setHomeworks([]);
        setTimeline([]);
        setSchoolLife([]);
        // setKeepLoggedIn(false);
    }

    function logout() {
        // Donnees gardees pour le mode hors ligne : effacees.
        clearOfflineCache().catch(() => {});
        clearSettingsSync();
        offlineModeRef.current = false;
        // suppression des informations de connexion
        localStorage.removeItem("token");
        localStorage.removeItem("accountsList");
        localStorage.removeItem("oldActiveAccount");
        // suppression des paramètres locaux et globaux
        localStorage.removeItem("userSettings");
        localStorage.removeItem("keepLoggedIn");
        writeReloginToken(null);
        // réinitialisation des States
        setTokenState("");
        setAccountsListState([]);
        resetUserData();
        setIsLoggedIn(false);
        // abort tous les fetch en cours pour éviter une reconnexion à partir du nouveau token renvoyé par l'API
        for (let controller of abortControllers.current) {
            controller.abort();
        }
        abortControllers.current = [];
    }


    /* ################################ THEME ################################ */

    // Dernier toucher / clic : le changement de theme part de cet endroit.
    const lastPointer = useRef(null);
    useEffect(() => {
        const remember = (event) => { lastPointer.current = { x: event.clientX, y: event.clientY, at: Date.now() }; };
        window.addEventListener("pointerdown", remember, { capture: true, passive: true });
        return () => window.removeEventListener("pointerdown", remember, { capture: true });
    }, []);

    const themeChangeCount = useRef(0);
    const isFirstThemeApply = useRef(true);
    useEffect(() => {
        const apply = () => {
            const metaThemeColor = document.getElementById("theme-color");
            const setting = getUserSettingValue("displayTheme");
            const dark = setting === "dark" || (setting !== "light" && window.matchMedia('(prefers-color-scheme: dark)').matches);
            document.documentElement.classList.add(dark ? "dark" : "light");
            document.documentElement.classList.remove(dark ? "light" : "dark");
            metaThemeColor.content = dark ? "#181829" : "#e4e4ff";
        };
        const animated = !isFirstThemeApply.current;
        isFirstThemeApply.current = false;
        animateThemeChange(apply, animated);
    }, [getUserSettingValue("displayTheme")]);


    function getActualDisplayTheme() {
        const displayTheme = getUserSettingValue("displayTheme");
        if (displayTheme === "auto") {
            return window.matchMedia('(prefers-color-scheme: dark)').matches ? "dark" : "light";
        }
        return displayTheme;
    }



    /**
     * Change de theme avec un cercle qui s'ouvre depuis le dernier toucher.
     * Avant : chaque element de la page animait sa couleur, son fond et son
     * ombre (classe .switching-theme) : des milliers de transitions a la fois,
     * quelques images par seconde sur telephone. Desormais une "View
     * Transition" : le navigateur capture l'ecran avant / apres et anime les
     * deux images (carte graphique), quelle que soit la taille de la page.
     * Sans cette API (anciens navigateurs), mode performance ou animations
     * reduites : changement immediat.
     */
    function animateThemeChange(apply, animated) {
        const canAnimate = animated
            && typeof document.startViewTransition === "function"
            && getUserSettingValue("displayMode") !== "performance"
            && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
            && document.visibilityState === "visible";
        if (!canAnimate) {
            apply();
            return;
        }
        const pointer = lastPointer.current && Date.now() - lastPointer.current.at < 2000
            ? lastPointer.current
            : { x: window.innerWidth / 2, y: 0 };
        const radius = Math.hypot(Math.max(pointer.x, window.innerWidth - pointer.x), Math.max(pointer.y, window.innerHeight - pointer.y));
        // Chrome (Android, PC) redessine tout l'ecran a chaque image d'un cercle
        // "clip-path". Meme cercle, fait seulement de "scale" : carte graphique.
        const root = document.documentElement;
        const gpuCircle = /Chrome\//.test(navigator.userAgent);
        // Les elements ne lancent pas en plus leurs propres transitions de couleur.
        root.classList.add("theme-changing");
        // Ancien et nouvel ecran captures sous deux noms : deux calques separes.
        if (gpuCircle) root.classList.add("theme-before");
        themeChangeCount.current += 1;
        const change = themeChangeCount.current;
        const done = () => {
            if (change === themeChangeCount.current) root.classList.remove("theme-changing", "theme-before", "theme-after", "theme-circle");
        };
        try {
            const transition = document.startViewTransition(() => {
                apply();
                if (gpuCircle) root.classList.replace("theme-before", "theme-after");
            });
            transition.finished.then(done, done);
            transition.ready.then(() => {
                if (gpuCircle) {
                    openThemeCircle(pointer);
                    return;
                }
                root.animate(
                    { clipPath: [`circle(0px at ${pointer.x}px ${pointer.y}px)`, `circle(${radius}px at ${pointer.x}px ${pointer.y}px)`] },
                    { duration: 550, easing: "cubic-bezier(.4, 0, .2, 1)", pseudoElement: "::view-transition-new(root)" },
                );
            }).catch(() => {});
        } catch {
            done();
            apply();
        }
    }

    /**
     * Cercle du nouveau theme : un disque qui grandit (scale) et, dedans, la
     * page a l'echelle inverse (elle reste donc immobile). Les etapes sont
     * rapprochees (5 % d'ecart) pour que les deux echelles se compensent.
     */
    function openThemeCircle(pointer) {
        const root = document.documentElement;
        const box = getComputedStyle(root, "::view-transition-group(theme-new)");
        const width = parseFloat(box.width);
        const height = parseFloat(box.height);
        const x = pointer.x;
        const y = pointer.y + Math.max(0, height - window.innerHeight);
        const radius = Math.ceil(Math.hypot(Math.max(x, width - x), Math.max(y, height - y)));
        for (const [name, value] of Object.entries({ x, y, radius, width, height })) {
            root.style.setProperty(`--theme-circle-${name}`, `${value}px`);
        }
        root.classList.add("theme-circle");

        // Temps auquel chaque echelle est atteinte (acceleration puis ralenti).
        const timeOf = (scale) => scale < .5 ? Math.cbrt(scale / 4) : 1 - Math.cbrt(2 * (1 - scale)) / 2;
        const first = .02;
        const scales = [];
        for (let scale = first; scale < 1; scale *= 1.05) scales.push(scale);
        scales.push(1);
        const frames = (getScale) => scales.map((scale) => ({
            transform: `scale(${getScale(scale)})`,
            offset: (timeOf(scale) - timeOf(first)) / (1 - timeOf(first)),
        }));
        const play = (pseudoElement, getScale) => root.animate(frames(getScale), { duration: 550, fill: "both", pseudoElement });
        play("::view-transition-group(theme-new)", (scale) => scale);
        play("::view-transition-image-pair(theme-new)", (scale) => 1 / scale);
    }

    /* ################################ AMIS : CE QUE JE PARTAGE ################################ */

    // Dernieres versions (jeton qui tourne a chaque requete EcoleDirecte).
    const friendsShareRefs = useRef({});
    friendsShareRefs.current = {
        fetchTimetable,
        session: { token: tokenState, token2fa: token2faState, setToken: setTokenState },
        sortedGrades: userData?.[activeAccount]?.sortedGrades,
        activePeriod: userData?.[activeAccount]?.activePeriod,
        rawGrades: grades?.[activeAccount],
    };

    // Reglages du compte : synchronises apres la connexion, au retour dans
    // l'appli, a la reconnexion et peu apres chaque changement.
    const settingsSyncRef = useRef(null);
    settingsSyncRef.current = { userSettings, session: { token: tokenState, token2fa: token2faState, setToken: setTokenState } };
    useEffect(() => {
        const account = settingsAccount();
        if (!isLoggedIn || !account) return undefined;
        let timer = null;
        let running = false;
        let again = false;
        let stopped = false;
        let lastSync = 0;
        const sync = async () => {
            if (running) {
                again = true;
                return;
            }
            running = true;
            lastSync = Date.now();
            const { userSettings: current, session } = settingsSyncRef.current;
            const local = {};
            for (const name of SYNCED_SETTINGS) local[name] = current[activeAccount]?.[name]?.value;
            const remote = await syncAccountSettings(account.id, { local, defaults: defaultSettings, session });
            running = false;
            if (stopped) return;
            const changed = Object.entries(remote ?? {}).filter(([name, value]) => settingsSyncRef.current.userSettings[activeAccount]?.[name]?.value !== value);
            if (changed.length > 0) {
                setUserSettings((oldSettings) => oldSettings.map((profile, index) => {
                    if (!shareSettings && index !== activeAccount) return profile;
                    const updated = { ...profile };
                    for (const [name, value] of changed) updated[name] = { ...updated[name], value };
                    return updated;
                }));
            }
            if (again) {
                again = false;
                schedule(500);
            }
        };
        const schedule = (delay) => {
            clearTimeout(timer);
            timer = setTimeout(sync, delay);
        };
        const onChange = () => schedule(1000);
        const onReturn = () => {
            if (document.visibilityState === "visible" && Date.now() - lastSync > 15_000) schedule(300);
        };
        const onOnline = () => schedule(1000);
        schedule(1500);
        window.addEventListener(SETTINGS_CHANGED_EVENT, onChange);
        window.addEventListener("online", onOnline);
        document.addEventListener("visibilitychange", onReturn);
        return () => {
            stopped = true;
            clearTimeout(timer);
            window.removeEventListener(SETTINGS_CHANGED_EVENT, onChange);
            window.removeEventListener("online", onOnline);
            document.removeEventListener("visibilitychange", onReturn);
        };
    }, [isLoggedIn, activeAccount, shareSettings, accountsListState[shareSettings ? 0 : activeAccount]?.id]);

    // Page Amis ouverte ou partage modifie : on publie sans attendre.
    useEffect(() => {
        const account = accountsListState[activeAccount];
        if (!isLoggedIn || !account) return undefined;
        const onShareChange = (event) => {
            const force = event.detail?.force === true;
            const { fetchTimetable: fetchNow, session, sortedGrades, activePeriod } = friendsShareRefs.current;
            shareTimetableWithFriends(account, session, ({ startDate, endDate }) => fetchNow({ startDate, endDate }), { force }).catch(() => {});
            if (sortedGrades) shareGradesWithFriends(account, session, sortedGrades, activePeriod, { force, raw: friendsShareRefs.current.rawGrades }).catch(() => {});
            registerFriendsDevice(account, session).catch(() => {});
        };
        window.addEventListener("edp-friends-share", onShareChange);
        return () => window.removeEventListener("edp-friends-share", onShareChange);
    }, [isLoggedIn, activeAccount]);

    // Emploi du temps : peu apres la connexion et au retour dans l'appli
    // (au plus toutes les 2 h). Et cet appareil recoit les notifications Amis.
    useEffect(() => {
        const account = accountsListState[activeAccount];
        if (!isLoggedIn || !account) return undefined;
        const controller = new AbortController();
        const sync = () => {
            const { fetchTimetable: fetchNow, session } = friendsShareRefs.current;
            shareTimetableWithFriends(account, session, ({ startDate, endDate }) => fetchNow({ startDate, endDate, controller }))
                .catch(() => {});
            registerFriendsDevice(account, session).catch(() => {});
        };
        const timer = setTimeout(sync, 6000);
        const onVisible = () => {
            if (document.visibilityState === "visible") sync();
        };
        document.addEventListener("visibilitychange", onVisible);
        return () => {
            clearTimeout(timer);
            document.removeEventListener("visibilitychange", onVisible);
            controller.abort();
        };
    }, [isLoggedIn, activeAccount]);

    // Duels : notes des controles en duel, envoyees des qu'elles arrivent.
    const rawNotesForDuels = grades?.[activeAccount]?.notes;
    useEffect(() => {
        const account = accountsListState[activeAccount];
        if (!isLoggedIn || !account || !rawNotesForDuels) return;
        reportDuelGrades(account, friendsShareRefs.current.session, rawNotesForDuels).catch(() => {});
    }, [isLoggedIn, activeAccount, rawNotesForDuels]);

    // Duels : mes controles a venir (pour trouver ceux en commun avec mes amis).
    const sortedHomeworksForDuels = userData?.[activeAccount]?.sortedHomeworks;
    useEffect(() => {
        const account = accountsListState[activeAccount];
        if (!isLoggedIn || !account || !sortedHomeworksForDuels) return;
        shareUpcomingTests(account, friendsShareRefs.current.session, sortedHomeworksForDuels).catch(() => {});
    }, [isLoggedIn, activeAccount, sortedHomeworksForDuels]);

    // Moyennes : des qu'elles sont chargees (aucune requete EcoleDirecte en plus).
    const sortedGradesForFriends = userData?.[activeAccount]?.sortedGrades;
    const activePeriodForFriends = userData?.[activeAccount]?.activePeriod;
    useEffect(() => {
        const account = accountsListState[activeAccount];
        if (!isLoggedIn || !account || !sortedGradesForFriends) return;
        shareGradesWithFriends(account, friendsShareRefs.current.session, sortedGradesForFriends, activePeriodForFriends, { raw: friendsShareRefs.current.rawGrades }).catch(() => {});
    }, [isLoggedIn, activeAccount, sortedGradesForFriends, activePeriodForFriends]);

    /* ################################ MODE HORS LIGNE ################################ */

    // Retour du reseau apres une entree hors ligne : reconnexion (silencieuse
    // si "rester connecte"), puis les pages rechargent des donnees fraiches.
    useEffect(() => {
        const onOnline = () => {
            if (!offlineModeRef.current) return;
            offlineModeRef.current = false;
            requireLogin();
        };
        window.addEventListener("online", onOnline);
        return () => window.removeEventListener("online", onOnline);
    }, []);

    /* ################################ MODE D'AFFICHAGE ################################ */

    useEffect(() => {
        document.documentElement.classList.remove("quality");
        document.documentElement.classList.remove("balanced");
        document.documentElement.classList.remove("performance");

        document.documentElement.classList.add(getUserSettingValue("displayMode"));
    }, [getUserSettingValue("displayMode")]);

    /* ################################################################################### */

    function refreshApp() {
        // permet de refresh l'app sans F5
        setAppKey(crypto.randomUUID());
    }

    // routing system
    const router = createBrowserRouter([
        {
            path: "/",
            element:
                <Root
                    currentEDPVersion={currentEDPVersion}
                    token={tokenState}
                    accountsList={accountsListState}
                    fakeLogin={fakeLogin}
                    resetUserData={resetUserData}

                    setDisplayTheme={(value) => { changeUserSettings("displayTheme", value) }}
                    displayTheme={getUserSettingValue("displayTheme")}

                    setDisplayModeState={(value) => { changeUserSettings("displayMode", value) }}
                    displayMode={getUserSettingValue("displayMode")}

                    activeAccount={activeAccount}
                    setActiveAccount={setActiveAccount}
                    logout={logout}
                    isStandaloneApp={isStandaloneApp}
                    isTabletLayout={isTabletLayout}

                    fetchHomeworks={fetchHomeworks}

                    setIsFullScreen={setIsFullScreen}
                    globalSettings={globalSettings}
                    useUserSettings={useUserSettings}
                    entryURL={entryURL}
                    setting={userSettings}
                    syncSettings={syncSettings}
                    createFolderStorage={createFolderStorage}

                    handleEdBan={handleEdBan}
                    isEDPUnblockInstalled={isEDPUnblockInstalled}
                    setIsEDPUnblockInstalled={setIsEDPUnblockInstalled}
                    isEDPUnblockActuallyInstalled={isEDPUnblockActuallyInstalled}
                    setIsEDPUnblockActuallyInstalled={setIsEDPUnblockActuallyInstalled}
                    requireA2F={requireA2F}
                    setRequireA2F={setRequireA2F}
                    fetchA2F={fetchA2F}

                    proxyError={proxyError}
                />
            ,

            errorElement: <ErrorPage sardineInsolente={sardineInsolente} />,
            children: [
                {
                    element: <LandingPage token={tokenState} accountsList={accountsListState} />,
                    path: "/",
                },
                {
                    element: <Feedback activeUser={(accountsListState.length > 0 && accountsListState[activeAccount])} carpeConviviale={carpeConviviale} isTabletLayout={isTabletLayout} />,
                    path: "feedback",
                },
                {
                    element: <EdpUnblock isEDPUnblockActuallyInstalled={isEDPUnblockActuallyInstalled} />,
                    path: "edp-unblock",
                },
                {
                    element: <Canardman />,
                    path: "quackquack",
                },
                {
                    element: <Lab fetchGrades={fetchUserGrades} />,
                    path: "lab",
                },
                {
                    element: <Museum />,
                    path: "museum",
                },
                {
                    element: <UnsubscribeEmails activeUser={(accountsListState.length > 0 && accountsListState[activeAccount])} thonFrustre={thonFrustre} />,
                    path: "unsubscribe-emails",
                },
                {
                    element: <Login keepLoggedIn={keepLoggedIn} setKeepLoggedIn={setKeepLoggedIn} A2FInfo={A2FInfo} setRequireA2F={setRequireA2F} bufferUserIds={bufferUserIds} fetchLogin={fetchLogin} logout={logout} loginFromOldAuthInfo={loginFromOldAuthInfo} isEDPUnblockInstalledActuallyInstalled={isEDPUnblockActuallyInstalled} currentEDPVersion={currentEDPVersion} />,
                    path: "login",
                },
                {
                    element: <Navigate to={`/app/${activeAccount}/dashboard`} />,
                    path: "app",
                },
                {
                    element: ((!tokenState || accountsListState.length < 1)
                        ? <Navigate to="/login" replace={true} />
                        : <>
                            <Header
                                currentEDPVersion={currentEDPVersion}
                                token={tokenState}
                                accountsList={accountsListState}
                                setActiveAccount={setActiveAccount}
                                activeAccount={activeAccount}
                                carpeConviviale={carpeConviviale}
                                isLoggedIn={isLoggedIn}
                                fetchUserTimeline={fetchUserTimeline}
                                timeline={timeline}
                                isTabletLayout={isTabletLayout}
                                isFullScreen={isFullScreen}
                                logout={logout}
                            />
                            {(!isLoggedIn && <LoginBottomSheet keepLoggedIn={keepLoggedIn} setKeepLoggedIn={setKeepLoggedIn} A2FInfo={A2FInfo} setRequireA2F={setRequireA2F} bufferUserIds={bufferUserIds} fetchLogin={fetchLogin} logout={logout} loginFromOldAuthInfo={loginFromOldAuthInfo} backgroundTask={keepLoggedIn && (!!readReloginToken() || (!!userIds.username && !!userIds.password)) && !requireA2F} onClose={() => setIsLoggedIn(true)} close={keepLoggedIn && (!!readReloginToken() || (!!userIds.username && !!userIds.password)) && !requireA2F} />)}
                        </>),
                    path: "app",
                    children: [
                        {
                            element: <Navigate to={`/app/${activeAccount}/account`} replace={true} />,
                            path: "account",
                        },
                        {
                            element: <Account activeAccount={activeAccount} />,
                            path: ":userId/account"
                        },
                        {
                            element: <Navigate to={`/app/${activeAccount}/friends`} replace={true} />,
                            path: "friends",
                        },
                        {
                            element: <Friends account={accountsListState[activeAccount]} token={tokenState} token2fa={token2faState} setToken={setTokenState} isLoggedIn={isLoggedIn} sortedHomeworks={userData?.[activeAccount]?.sortedHomeworks} fetchHomeworks={fetchHomeworks} rawNotes={grades?.[activeAccount]?.notes} />,
                            path: ":userId/friends"
                        },
                        {
                            element: <Navigate to={`/app/${activeAccount}/school-life`} replace={true} />,
                            path: "school-life",
                        },
                        {
                            element: <SchoolLife schoolLife={schoolLife} fetchSchoolLife={fetchSchoolLife} isLoggedIn={isLoggedIn} activeAccount={activeAccount} />,
                            path: ":userId/school-life"
                        },
                        {
                            element: <Navigate to={`/app/${activeAccount}/documents`} replace={true} />,
                            path: "documents",
                        },
                        {
                            element: <Documents fetchAdministrativeDocuments={fetchAdministrativeDocuments} isLoggedIn={isLoggedIn} activeAccount={activeAccount} />,
                            path: ":userId/documents"
                        },
                        {
                            element: <Navigate to={`/app/${activeAccount}/settings`} replace={true} />,
                            path: "settings",
                        },
                        {
                            element: <Settings usersSettings={userSettings[activeAccount]} accountsList={accountsListState} getCurrentSchoolYear={getCurrentSchoolYear} resetUserData={resetUserData} />,
                            path: ":userId/settings"
                        },
                        {
                            element: <Navigate to={`/app/${activeAccount}/dashboard`} replace={true} />,
                            path: ":userId",
                        },
                        {
                            element: <Navigate to={`/app/${activeAccount}/dashboard`} replace={true} />,
                            path: "dashboard",
                        },
                        {
                            element: <Dashboard fetchUserGrades={fetchUserGrades} grades={grades} fetchHomeworks={fetchHomeworks} activeAccount={activeAccount} isLoggedIn={isLoggedIn} useUserData={useUserData} sortGrades={sortGrades} isTabletLayout={isTabletLayout} fetchTimetable={fetchTimetable} accountId={accountsListState[activeAccount]?.id} />,
                            path: ":userId/dashboard"
                        },
                        {
                            element: <Navigate to={`/app/${activeAccount}/grades`} replace={true} />,
                            path: "grades"
                        },
                        {
                            element: <Grades fetchUserGrades={fetchUserGrades} grades={grades} activeAccount={activeAccount} isLoggedIn={isLoggedIn} useUserData={useUserData} sortGrades={sortGrades} isTabletLayout={isTabletLayout} resetGrades={resetGrades} />,
                            path: ":userId/grades"
                        },
                        {
                            element: <Navigate to={`/app/${activeAccount}/homeworks`} replace={true} />,
                            path: "homeworks"
                        },
                        {
                            element: <Homeworks isLoggedIn={isLoggedIn} activeAccount={activeAccount} fetchHomeworks={fetchHomeworks} homeworks={homeworks} setHomeworks={setHomeworks} />,
                            path: ":userId/homeworks"
                        },
                        {
                            element: <Navigate to={`/app/${activeAccount}/timetable`} replace={true} />,
                            path: "timetable"
                        },
                        {
                            element: <Timetable isLoggedIn={isLoggedIn} activeAccount={activeAccount} fetchTimetable={fetchTimetable} fetchCoursework={fetchTimetableCoursework} fetchSubjectColors={fetchSubjectColors} saveSubjectColors={saveSubjectColors} accountId={accountsListState[activeAccount]?.id} />,
                            path: ":userId/timetable"
                        },
                        {
                            element: <Navigate to={`/app/${activeAccount}/messaging`} replace={true} />,
                            path: "messaging"
                        },
                        {
                            element: <Messaging isLoggedIn={isLoggedIn} activeAccount={activeAccount} fetchMessages={fetchMessages} fetchMessageContent={fetchMessageContent} fetchMessageMarkAsUnread={fetchMessageMarkAsUnread} renameFolder={renameFolder} deleteFolder={deleteFolder} createFolder={createFolder} archiveMessage={archiveMessage} unarchiveMessage={unarchiveMessage} moveMessage={moveMessage} deleteMessage={deleteMessage} fetchMessageContacts={fetchMessageContacts} sendMessage={sendMessage} />,
                            path: ":userId/messaging"
                        },
                    ],
                },
            ],
        },
    ]);

    /* ---------- Nouveautes (notifications sans serveur) ---------- */

    const UPDATES_CHECK_INTERVAL_MS = 10 * 60_000;
    const UPDATES_MIN_DELAY_MS = 5 * 60_000;
    const [updatesFeed, setUpdatesFeed] = useState([]);
    const updatesCheckRunning = useRef(false);
    const lastUpdatesCheck = useRef(0);
    const updatesRetries = useRef(0);

    // Donnees brutes utiles a la detection. Une requete qui echoue renvoie
    // undefined pour sa partie : la comparaison l'ignore simplement.
    async function fetchUpdatesData(controller) {
        const account = accountsListState[activeAccount];
        const today = new Date();
        const weekLater = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7);

        if (account?.firstName === "Guest") {
            const [grades, homeworks, messages] = await Promise.all([
                import("./data/grades.json"),
                import("./data/homeworks.json"),
                import("./data/messages.json"),
            ]);
            return {
                grades: grades.data.notes,
                homeworks: homeworks.data,
                messages: messages.data.messages.received,
                courses: buildGuestTimetable(today, weekLater),
            };
        }

        let token = tokenState;
        const post = async (url, body) => {
            try {
                const response = await edpFetch(url, {
                    method: "POST",
                    headers: {
                        "X-Token": token,
                        "2FA-Token": token2faState,
                        "Content-Type": bodyContentType(),
                    },
                    body,
                    signal: controller.signal,
                    referrerPolicy: "no-referrer",
                }, "json");
                if (response?.token) token = response.token;
                if (response?.code === 210) return response.data ?? {};
                return response?.code === 200 ? response.data : undefined;
            } catch (error) {
                if (error?.name === "AbortError") throw error;
                return undefined;
            }
        };

        const messagesPath = account.accountType === "E" ? `eleves/${account.id}` : `familles/${account.familyId}`;
        // Les 6 requetes en meme temps (avant : l'une apres l'autre, les
        // nouveautes n'apparaissaient qu'une dizaine de secondes apres le lancement).
        const [grades, homeworks, messages, courses, schoolLife, documents] = await Promise.all([
            post(`${apiRoot()}/v3/eleves/${account.id}/notes.awp?verbe=get&v=${apiVersion}`, `data=${JSON.stringify({ anneeScolaire: "" })}`),
            post(`${apiRoot()}/v3/Eleves/${account.id}/cahierdetexte.awp?verbe=get&v=${apiVersion}`, "data={}"),
            post(
                `${apiRoot()}/v3/${messagesPath}/messages.awp?force=false&typeRecuperation=received&idClasseur=0&orderBy=date&order=desc&query=&onlyRead=&getAll=1&verbe=get&v=${apiVersion}`,
                `data=${JSON.stringify({ anneeMessages: getCurrentSchoolYear().join("-") })}`,
            ),
            post(
                `${apiRoot()}/v3/E/${account.id}/emploidutemps.awp?verbe=get&v=${apiVersion}`,
                `data=${JSON.stringify({ dateDebut: getLocalISODate(today), dateFin: getLocalISODate(weekLater), avecTrous: false })}`,
            ),
            post(
                `${apiRoot()}/v3/eleves/${account.id}/viescolaire.awp?verbe=get&v=${apiVersion}`,
                `data=${JSON.stringify({ anneeScolaire: "" })}`,
            ),
            post(
                `${apiRoot()}/v3/${account.accountType === "E" ? "eleves" : "famille"}Documents.awp?archive=&verbe=get&v=${apiVersion}`,
                "data={}",
            ),
        ]);
        setTokenState((old) => token || old);
        if (Array.isArray(courses)) rememberDefaultSubjectColors(account.id, courses);

        return {
            grades: grades?.notes,
            homeworks: homeworks && typeof homeworks === "object" ? homeworks : undefined,
            messages: messages?.messages?.received,
            courses: Array.isArray(courses) ? courses : undefined,
            schoolLife: schoolLife && typeof schoolLife === "object" ? schoolLife : undefined,
            documents: documents && typeof documents === "object" ? documents : undefined,
        };
    }

    async function checkForUpdates({ force = false } = {}) {
        const account = accountsListState[activeAccount];
        if (!isLoggedIn || !account || updatesCheckRunning.current) return;
        if (!force && Date.now() - lastUpdatesCheck.current < UPDATES_MIN_DELAY_MS) return;

        updatesCheckRunning.current = true;
        lastUpdatesCheck.current = Date.now();
        const controller = new AbortController();
        abortControllers.current.push(controller);
        try {
            const raw = await fetchUpdatesData(controller);
            // Tout a echoue (jeton pas encore renouvele au lancement, reseau) :
            // on reessaie bientot au lieu d'attendre la verification suivante.
            if (Object.values(raw).every((value) => value === undefined)) {
                lastUpdatesCheck.current = 0;
                if (updatesRetries.current < 3) {
                    updatesRetries.current += 1;
                    setTimeout(() => checkForUpdatesRef.current(), 3000);
                }
                return;
            }
            updatesRetries.current = 0;
            const previous = readSnapshot(account.id);
            const next = buildSnapshot(raw, previous);
            const enabledTypes = NOTIFICATION_TYPES
                .filter(({ setting }) => getUserSettingValue(setting) !== false)
                .map(({ type }) => type);
            const events = diffSnapshots(previous, next, raw).filter((event) => enabledTypes.includes(event.type));
            writeSnapshot(account.id, next);

            if (events.length > 0) {
                const oldFeed = readFeed(account.id);
                const known = new Set(oldFeed.map((event) => event.id));
                const fresh = events.filter((event) => !known.has(event.id));
                writeFeed(account.id, [...fresh, ...oldFeed]);
                setUpdatesFeed(readFeed(account.id));
                // Si le serveur suit deja ce compte sur cet appareil, il a
                // envoye ces notifications (ou va le faire) : les renvoyer ici
                // les faisait arriver en double, "apres coup", a l'ouverture.
                // Elles restent dans le fil des nouveautes de l'accueil.
                if (!(await isServerPushActiveFor(account.id))) {
                    notifyEvents(fresh, activeAccount);
                }
            }
        } catch (error) {
            if (error?.name !== "AbortError") {
                console.warn("Vérification des nouveautés impossible.", error);
            }
        } finally {
            updatesCheckRunning.current = false;
            const index = abortControllers.current.indexOf(controller);
            if (index !== -1) abortControllers.current.splice(index, 1);
        }
    }

    // L'ile des nouveautes (UpdatesIsland) ne rejoue pas ce qu'elle a deja montre.
    function markUpdatesShown(ids) {
        const account = accountsListState[activeAccount];
        if (!account || ids.length === 0) return;
        const feed = readFeed(account.id).map((event) => (ids.includes(event.id) ? { ...event, shownInIsland: true } : event));
        writeFeed(account.id, feed);
        setUpdatesFeed(feed);
    }

    // Pour l'abonnement push (utils/push.js) : identifiants de la session et
    // jetons de double authentification. Jamais stockes par cette fonction.
    function getPushCredentials() {
        return { username: userIds?.username, password: userIds?.password, cn: A2FInfo?.cn, cv: A2FInfo?.cv };
    }

    function dismissUpdates() {
        const account = accountsListState[activeAccount];
        if (account) writeFeed(account.id, []);
        setUpdatesFeed([]);
    }

    const checkForUpdatesRef = useRef(checkForUpdates);
    checkForUpdatesRef.current = checkForUpdates;

    // Push du serveur recu pendant que l'appli est a l'ecran : le service
    // worker ne montre pas de notification systeme et nous l'envoie ; on
    // l'affiche facon Xbox (UpdatesIsland).
    const handlePushInAppRef = useRef(null);
    handlePushInAppRef.current = (payload) => {
        const url = String(payload?.url ?? "");
        const match = url.match(/^\/app\/(\d+)\/([^/?#]+)/);
        const event = {
            id: payload?.tag || `push-${Date.now()}`,
            type: payload?.type || "test",
            at: Date.now(),
            title: payload?.title ?? "",
            body: payload?.body ?? "",
            path: payload?.path || match?.[2] || "dashboard",
        };
        const account = accountsListState[activeAccount];
        const otherAccount = match && Number(match[1]) !== Number(activeAccount);
        if (otherAccount || !account) {
            // Nouveaute d'un autre compte que celui ouvert : notification systeme.
            navigator.serviceWorker?.getRegistration().then((registration) => registration?.showNotification(event.title, {
                body: event.body,
                tag: event.id,
                icon: "/images/EDP-logo-192.png",
                badge: "/images/EDP-notification-badge.png",
                data: { url: url || "/" },
            })).catch(() => {});
            return;
        }
        if (event.type === "friends") {
            // Amis (demande recue / acceptee) : animation, et la page Amis se met a jour.
            window.dispatchEvent(new CustomEvent("edp-island-preview", { detail: [event] }));
            window.dispatchEvent(new CustomEvent("edp-friends-changed"));
            return;
        }
        if (event.type === "test" || event.type === "summary") {
            // Tests et resumes : seulement l'animation, pas dans le fil.
            window.dispatchEvent(new CustomEvent("edp-island-preview", { detail: [event] }));
            return;
        }
        const oldFeed = readFeed(account.id);
        if (oldFeed.some((item) => item.id === event.id)) return;
        writeFeed(account.id, [event, ...oldFeed]);
        setUpdatesFeed(readFeed(account.id));
    };

    useEffect(() => {
        if (!("serviceWorker" in navigator)) return undefined;
        const onMessage = (message) => {
            if (message.data?.type === "edp-push") handlePushInAppRef.current?.(message.data.payload);
        };
        navigator.serviceWorker.addEventListener("message", onMessage);
        return () => navigator.serviceWorker.removeEventListener("message", onMessage);
    }, []);

    // Secours du cron des notifications (voir kickServerCheckIfStale).
    useEffect(() => {
        if (!isLoggedIn) return undefined;
        const timer = setTimeout(() => kickServerCheckIfStale(), 5000);
        return () => clearTimeout(timer);
    }, [isLoggedIn]);

    // Appli Android (APK) : notification Firebase recue appli ouverte.
    useEffect(() => {
        initNativePush();
        syncNativeNotificationPermission().catch(() => {});
        const onNativePush = (event) => handlePushInAppRef.current?.(event.detail);
        window.addEventListener("edp-native-push", onNativePush);
        return () => window.removeEventListener("edp-native-push", onNativePush);
    }, []);

    useEffect(() => {
        const account = accountsListState[activeAccount];
        setUpdatesFeed(account ? readFeed(account.id) : []);
        if (!isLoggedIn) return undefined;

        lastUpdatesCheck.current = 0;
        updatesRetries.current = 0;
        // Des le lancement (juste le temps que la page s'affiche).
        const firstCheck = setTimeout(() => checkForUpdatesRef.current(), 800);
        const interval = setInterval(() => {
            if (document.visibilityState === "visible") checkForUpdatesRef.current();
        }, UPDATES_CHECK_INTERVAL_MS);
        const onVisible = () => {
            if (document.visibilityState === "visible") checkForUpdatesRef.current();
        };
        document.addEventListener("visibilitychange", onVisible);

        return () => {
            clearTimeout(firstCheck);
            clearInterval(interval);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [isLoggedIn, activeAccount]);

    const appContextValue = useMemo(() => ({
        useUserData,
        useUserSettings,
        refreshApp,
        addNewGrade,
        deleteFakeGrade,
        fetchHomeworksDone,
        fetchHomeworks,
        fetchHomeworksSequentially,
        promptInstallPWA,
        activeAccount,
        accountsListState,
        isLoggedIn,
        isMobileLayout,
        isTabletLayout,
        isStandaloneApp,
        isDevChannel,
        globalSettings,
        actualDisplayTheme,
        currentEDPVersion,
        updatesFeed,
        dismissUpdates,
        checkForUpdates,
        markUpdatesShown,
        getPushCredentials,
    }), [
        useUserData,
        useUserSettings,
        refreshApp,
        addNewGrade,
        deleteFakeGrade,
        fetchHomeworksDone,
        fetchHomeworks,
        fetchHomeworksSequentially,
        promptInstallPWA,
        activeAccount,
        accountsListState,
        isLoggedIn,
        isMobileLayout,
        isTabletLayout,
        isStandaloneApp,
        isDevChannel,
        globalSettings,
        actualDisplayTheme,
        currentEDPVersion,
        updatesFeed,
        tokenState,
        userSettings,
        userIds,
        A2FInfo,
    ]);

    return (
        <AppContext.Provider value={appContextValue} key={appKey}>
            <Suspense fallback={<AppLoading currentEDPVersion={currentEDPVersion} />}>
                <RouterProvider router={router} />
            </Suspense>
        </AppContext.Provider>
    );
}
