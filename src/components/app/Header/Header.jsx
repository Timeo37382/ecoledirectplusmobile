
import { useState, useRef, useEffect, useLayoutEffect, useContext, Suspense } from "react";
import { Link, useLocation, useNavigate, useParams, useMatch, useMatches, Outlet } from "react-router-dom";

import HeaderNavigationButton from "./HeaderNavigationButton";
import AccountSelector from "./AccountSelector";

import EDPLogo from "../../graphics/EDPLogo";
import DashboardIcon from "../../graphics/DashboardIcon";
import HomeworksIconOfficial from "../../graphics/HomeworksIconOfficial";
import GradesIcon from "../../graphics/GradesIcon";
import TimetableIcon from "../../graphics/TimetableIcon";
import MessagingIcon from "../../graphics/MessagingIcon";
import BottomSheet from "../../generic/PopUps/BottomSheet";
import FeedbackForm from "../../Feedback/FeedbackForm";
import PatchNotes from "../../generic/PatchNotes";
import Policy from "../../generic/Policy";


import { AppContext } from "../../../App";

import { currentPeriodEvent } from "../../generic/events/setPeriodEvent";
import Snowfall from "../../generic/events/christmas/Snowfall";
import "../../generic/events/christmas/garland.css";

import "./Header.css";
import UpdatesIsland from "./UpdatesIsland";
import NotificationGuide from "../NotificationGuide/NotificationGuide";


export default function Header({ currentEDPVersion, accountsList, setActiveAccount, activeAccount, carpeConviviale, isLoggedIn, fetchUserTimeline, timeline, isFullScreen, isTabletLayout, logout }) {
    const navigate = useNavigate();
    const location = useLocation();

    const { globalSettings, useUserData, isStandaloneApp, useUserSettings } = useContext(AppContext);

    const { userId } = useParams();

    const settings = useUserSettings();

    const isPartyModeEnabled = settings.get("isPartyModeEnabled");

    const isPeriodEventEnabled = settings.get("isPeriodEventEnabled");

    const [easterEggCounter, setEasterEggCounter] = useState(0);
    const [easterEggTimeoutId, setEasterEggTimeoutId] = useState(null);
    const [closeFeedbackBottomSheet, setCloseFeedbackBottomSheet] = useState(false);

    const headerLogoRef = useRef(null);
    // const isFirstFrame = useRef(true);


    const handleUserId = (userId) => {
        if (userId >= 0 && userId < accountsList.length) {
            setActiveAccount(parseInt(userId));
        } else {
            setActiveAccount(parseInt(localStorage.getItem("oldActiveAccount") ?? 0));
        }
    }

    useEffect(() => {
        if (userId !== undefined) {
            handleUserId(parseInt(userId));
        }
    }, [userId]);

    // handle notifications
    // Pastilles Notes / Messagerie : seulement les evenements du fil qui
    // n'etaient pas la a la derniere ouverture de l'onglet (avant : toutes les
    // notes des 3 derniers jours et tous les messages, la pastille ne bougeait
    // pas). On compare les evenements eux-memes : le fil ne donne souvent que
    // la date, sans l'heure.
    const accountKey = accountsList?.[activeAccount]?.id ?? activeAccount;
    const seenKey = (tab) => `edp-badge-seen-${tab}-${accountKey}`;
    const badgeEventKey = (event) => [event.typeElement, event.idElement, event.date, event.titre, event.contenu].join("|");
    const readSeen = (tab) => {
        try {
            return new Set(JSON.parse(localStorage.getItem(seenKey(tab)) ?? "[]"));
        } catch {
            return new Set();
        }
    };
    const TAB_EVENT_TYPE = { grades: "Note", messaging: "Messagerie" };

    function calculateNotificationsNumber(timeline) {
        const notifications = useUserData().get("notifications") ?? {};
        const gradesSeen = readSeen("grades");
        const messagingSeen = readSeen("messaging");
        // reset notifications
        notifications.grades = 0;
        notifications.messaging = 0;
        notifications.account = 0;

        for (const eventKey in timeline[activeAccount]) {
            const event = timeline[activeAccount][eventKey];
            // if ((new Date(accountsList[activeAccount].lastConnection)).getTime() > (new Date(event.date)).getTime()) {
            //     continue;
            // }
            switch (event.typeElement) {
                case "Note":
                    // if ((new Date(accountsList[activeAccount].lastConnection)).getTime() < (new Date(event.date)).getTime()) {
                    if ((Date.now() - (new Date(event.date)).getTime()) < (3 * 1000 * 60 * 60 * 24) && !gradesSeen.has(badgeEventKey(event))) {
                        let newGradesNb = 1;
                        if (event.titre === "Nouvelles évaluations") {
                            newGradesNb = event.contenu.split("/").length;
                        }
                        notifications.grades = (notifications.grades ?? 0) + newGradesNb;
                    }
                    break;

                case "Messagerie":
                    if (!messagingSeen.has(badgeEventKey(event))) {
                        notifications.messaging = (notifications.messaging ?? 0) + 1;
                    }
                    break;

                case "VieScolaire":
                case "Document":
                    notifications.account = (notifications.account ?? 0) + 1;
                    break;
            }
        }
        useUserData().set("notifications", notifications)
    }

    useEffect(() => {
        const controller = new AbortController();
        if (isLoggedIn) {
            if (timeline.length < 1 || timeline[activeAccount] === undefined) {
                fetchUserTimeline(controller);
            } else {
                calculateNotificationsNumber(timeline);
            }
        }

        return () => {
            // console.log("controller.abort")
            controller.abort();
        }
    }, [timeline, isLoggedIn, activeAccount]);

    // Ouvrir Notes / Messagerie remet sa pastille a zero.
    useEffect(() => {
        const tab = location.pathname.endsWith("/grades") ? "grades" : location.pathname.endsWith("/messaging") ? "messaging" : null;
        if (!tab) return;
        const events = Object.values(timeline?.[activeAccount] ?? {}).filter((event) => event.typeElement === TAB_EVENT_TYPE[tab]);
        if (timeline?.[activeAccount] === undefined) return;
        localStorage.setItem(seenKey(tab), JSON.stringify(events.map(badgeEventKey).slice(-200)));
        calculateNotificationsNumber(timeline);
    }, [location.pathname, activeAccount, timeline]);


    // if (isFirstFrame.current) {
    //     handleUserId(parseInt(userId));
    //     isFirstFrame.current = false;
    // }

    // - - - Discodo easter egg - - -
    const handleClick = () => {
        if (easterEggTimeoutId !== null) {
            clearTimeout(easterEggTimeoutId);
        }
        setEasterEggCounter((lastValue) => lastValue + 1);
        const REQUIRED_CPS = 2;
        const timeoutId = setTimeout(setEasterEggCounter, 1 / REQUIRED_CPS * 1000, 0);
        setEasterEggTimeoutId(timeoutId);
    }

    useEffect(() => {
        let audio;
        if (easterEggCounter >= 8) {
            // preload the audio to prevent the ping
            const audios = ["/sfx/quick-fart-reverb.mp3", "/sfx/heavy-fart-reverb.mp3"]
            audio = new Audio(audios[Math.floor(Math.random() * 2)]);
        }
        if (easterEggCounter >= 16) {
            setEasterEggCounter(0);
            audio.play();
        }
    }, [easterEggCounter]);

    const notifications = useUserData().get("notifications");
    const headerNavigationButtons = [
        {
            enabled: true,
            id: 1,
            name: "dashboard",
            title: "Accueil",
            link: `/app/${activeAccount}/dashboard`,
            icon: <DashboardIcon />,
            notifications: notifications?.dashboard || 0,
            isNew: false
        },
        {
            enabled: accountsList[activeAccount]?.modules?.filter((item) => item.code === "NOTES").map((item) => item.enable).includes(true) ?? true,
            id: 2,
            name: "grades",
            title: "Notes",
            link: `/app/${activeAccount}/grades`,
            icon: <GradesIcon />,
            notifications: notifications?.grades || 0,
            isNew: false
        },
        {
            enabled: accountsList[activeAccount]?.modules?.filter((item) => item.code === "CAHIER_DE_TEXTES").map((item) => item.enable).includes(true) ?? true,
            id: 3,
            name: "homeworks",
            title: "Cahier de texte",
            link: `/app/${activeAccount}/homeworks`,
            icon: <HomeworksIconOfficial />,
            notifications: notifications?.homeworks || 0,
            isNew: false
        },
        {
            enabled: accountsList[activeAccount]?.modules?.filter((item) => item.code === "EDT").map((item) => item.enable).includes(true) ?? true,
            id: 4,
            name: "timetable",
            title: "Emploi du temps",
            link: `/app/${activeAccount}/timetable`,
            icon: <TimetableIcon />,
            notifications: notifications?.timetable || 0,
            isNew: false
        },
        {
            enabled: accountsList[activeAccount]?.modules?.filter((item) => item.code === "MESSAGERIE").map((item) => item.enable).includes(true) ?? true,
            id: 5,
            name: "messaging",
            title: "Messagerie",
            link: `/app/${activeAccount}/messaging`,
            icon: <MessagingIcon />,
            notifications: notifications?.messaging || 0,
            isNew: false
        }
    ];
    // Behavior

    const handleCloseAnchorLinks = () => {
        setCloseFeedbackBottomSheet(false);
        navigate("", { replace: false, relative: "path" });
    }

    // JSX

    // Lien d'invitation d'un ami ouvert avant la connexion : page Amis.
    useEffect(() => {
        if (!isLoggedIn || !localStorage.getItem("edp-pending-friend-code")) return;
        if (!location.pathname.endsWith("/friends")) navigate(`/app/${activeAccount}/friends`);
    }, [isLoggedIn, activeAccount]);

    // Indicateur de l'onglet choisi : une pastille qui glisse d'un onglet a
    // l'autre (au lieu d'un fond qui saute). Position mesuree sur le bouton
    // choisi, animee en translate (GPU).
    const navListRef = useRef(null);
    useLayoutEffect(() => {
        const list = navListRef.current;
        if (!list) return undefined;
        const place = () => {
            const selected = list.querySelector(".header-button.selected");
            if (!selected) {
                list.classList.remove("has-selected");
                return;
            }
            const listBox = list.getBoundingClientRect();
            const box = selected.getBoundingClientRect();
            list.style.setProperty("--pill-x", `${box.left - listBox.left}px`);
            list.style.setProperty("--pill-y", `${box.top - listBox.top}px`);
            list.style.setProperty("--pill-w", `${box.width}px`);
            list.style.setProperty("--pill-h", `${box.height}px`);
            list.classList.add("has-pill", "has-selected");
            // Pas de glissement a la toute premiere mise en place.
            if (!list.classList.contains("pill-ready")) {
                requestAnimationFrame(() => requestAnimationFrame(() => list.classList.add("pill-ready")));
            }
        };
        place();
        const observer = new ResizeObserver(place);
        observer.observe(list);
        return () => observer.disconnect();
    }, [location.pathname, isTabletLayout]);
    return (
        <div id="app">
            {isPartyModeEnabled && isPeriodEventEnabled && currentPeriodEvent === "christmas" && (
                <ul className="lightrope">
                    {Array(150).fill(0).map((_, index) => <li key={index} />)}
                </ul>
            )}
            {!isFullScreen && <div className={`header-container${isStandaloneApp ? " standalone" : ""}`}>
                <header className="header-menu">
                    <div className="header-logo-container">
                        <Link to="dashboard" tabIndex="-1" ref={headerLogoRef} onClick={handleClick}>
                            <EDPLogo id="header-logo" />
                            <div id="version-tag">{globalSettings.isDevChannel.value ? "DEV" : currentEDPVersion}</div>
                        </Link>
                    </div>

                    <nav className="navbar">
                        <ul className="header-button-list" ref={navListRef}>
                            {headerNavigationButtons.map((headerButton) => (headerButton.enabled &&
                                <li className={`header-button-container`} key={headerButton.id} id={headerButton.name}>
                                    <HeaderNavigationButton className={location.pathname === headerButton.link ? " selected" : ""} link={headerButton.link} icon={headerButton.icon} title={headerButton.title} notifications={headerButton.notifications} isNew={headerButton.isNew} />
                                </li>
                            )
                            )}
                        </ul>
                    </nav>
                    {isTabletLayout === false &&
                        <div className="account-selection">
                            <AccountSelector accountsList={accountsList} activeAccount={activeAccount} setActiveAccount={setActiveAccount} isTabletLayout={isTabletLayout} logout={logout} />
                        </div>
                    }
                </header>
            </div>}

            <main className="content">
                <Suspense>
                    {isTabletLayout === true &&
                        <div className="account-selection">
                            <AccountSelector accountsList={accountsList} activeAccount={activeAccount} setActiveAccount={setActiveAccount} isTabletLayout={isTabletLayout} logout={logout} />
                        </div>
                    }
                    <Outlet />
                </Suspense>
            </main>
            <UpdatesIsland />
            <NotificationGuide />
            {location.hash === "#feedback" && <BottomSheet className="feedback-bottom-sheet" heading="Faire un retour" onClose={handleCloseAnchorLinks} close={closeFeedbackBottomSheet} ><FeedbackForm activeUser={accountsList[activeAccount]} onSubmit={() => setCloseFeedbackBottomSheet(true)} carpeConviviale={carpeConviviale} /></BottomSheet>}
            {location.hash === "#patch-notes" && <PatchNotes currentEDPVersion={currentEDPVersion} onClose={() => { handleCloseAnchorLinks(); localStorage.setItem("EDPVersion", currentEDPVersion) }} />}
            {location.hash === "#policy" && <Policy onCloseNavigateURL="#" />}
            {
                isPartyModeEnabled
                && isPeriodEventEnabled
                && currentPeriodEvent === "christmas"
                && <Snowfall />
            }
        </div>
    )
}
