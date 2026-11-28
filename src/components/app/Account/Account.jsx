import { useRef, useEffect, useContext, useState } from "react";
import { pictureUrl } from "../../../utils/api";
import { framePhoto } from "../../../utils/photoFraming";
import CanteenBadge, { CanteenMeals } from "./CanteenBadge";
import { AppContext } from "../../../App";


import "./Account.css";

// "aujourd'hui à 16:50", "hier à 08:12", sinon "samedi 28 novembre 2026 à 16:50".
function formatLastConnection(date) {
    const time = date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86400000);
    if (days === 0) return `aujourd'hui à ${time}`;
    if (days === 1) return `hier à ${time}`;
    const day = date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return `${day} à ${time}`;
}

export default function Account({ activeAccount }) {
    const { accountsListState, useUserSettings } = useContext(AppContext)

    const settings = useUserSettings();


    const profilePictureRefs = useRef([]);


    useEffect(() => {
        document.title = "Profil • Ecole Directe Plus";
    }, []);

    useEffect(() => {
        profilePictureRefs.current = [...profilePictureRefs.current]; // Met à jour les références

        for (let profilePictureRef of profilePictureRefs.current) {
            const imageLoaded = () => {
                profilePictureRef?.classList.add("loaded");
                profilePictureRef?.removeEventListener("load", imageLoaded);
            }
            profilePictureRef?.addEventListener("load", imageLoaded);
        }
    }, [profilePictureRefs.current]);

    // Profil
    const account = accountsListState[activeAccount];
    const isStreamer = settings.get("isStreamerModeEnabled") && account.firstName !== "Guest";
    const className = isStreamer ? "Classe" : (account.class?.[1] && account.class[1] !== "inconnu" ? account.class[1] : "");
    const schoolName = isStreamer ? "Établissement" : (account.schoolName ?? "");
    // "2026-11-28 16:50:12" : Safari ne lit pas l'espace, on met un "T".
    const lastConnectionDate = account.lastConnection ? new Date(typeof account.lastConnection === "string" ? account.lastConnection.replace(" ", "T") : account.lastConnection) : null;
    const lastConnection = lastConnectionDate && !Number.isNaN(lastConnectionDate.getTime()) ? lastConnectionDate : null;

    return (
        <div id="account">
            <h1 className="account-title">Profil</h1>
            <section className="frame" id="profile">
                <div className="profile-hero">
                    <div id="profile-picture-container">
                        <img
                            ref={(el) => (profilePictureRefs.current[0] = el)}
                            className="profile-picture"
                            onLoad={(event) => framePhoto(event.currentTarget)}
                            src={(isStreamer ? "/images/scholar-canardman.png" : pictureUrl(account.picture))}
                            alt={"Photo de profil de " + account.firstName}
                        />
                    </div>
                    <div className="profile-identity">
                        <h2 className="profile-name">
                            {isStreamer ? "Canardman" : <>{account.firstName} <span className="profile-last-name">{(account.lastName ?? "").toUpperCase()}</span></>}
                        </h2>
                        {className && <span className="profile-class">{className}</span>}
                        {schoolName && <span className="profile-school">{schoolName}</span>}
                        <span className="profile-badge">{account.accountType === "P" ? "Compte parent" : "Compte élève"}</span>
                    </div>
                </div>

                <dl className="profile-details">
                    <div className="profile-detail">
                        <dt>Dernière connexion</dt>
                        <dd>{lastConnection ? <time dateTime={lastConnection.toISOString()}>{formatLastConnection(lastConnection)}</time> : "Inconnue"}</dd>
                    </div>
                    {(isStreamer || account.email) && <div className="profile-detail">
                        <dt>Email</dt>
                        <dd className="profile-email">{isStreamer ? "contact@ecole-directe.plus" : account.email}</dd>
                    </div>}
                    {account.phoneNumber && <div className="profile-detail">
                        <dt>Téléphone</dt>
                        <dd>{isStreamer ? "00 00 00 00 00" : account.phoneNumber}</dd>
                    </div>}
                </dl>

                <CanteenBadge account={account} isStreamer={isStreamer} />
                <CanteenMeals account={account} isStreamer={isStreamer} />
            </section>
        </div>
    )
}
