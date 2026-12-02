import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import qrcode from "qrcode-generator";

import { formatFriendCode, friendsClient, inviteLink, isFriendsClosed, reopenFriends } from "../../../utils/friends";
import { EdpDevice, isNativeApp } from "../../../utils/native";
import { shareText } from "../../../utils/share";
import Switch from "../../generic/UserInputs/Switch";
import { Avatar } from "./Avatar";
import DuelsCard, { DuelCreator } from "./Duels";
import Leaderboard from "./Leaderboard";
import FriendSheet from "./FriendSheet";
import QrScanner from "./QrScanner";

import "./Friends.css";
import LineIcon from "../../graphics/LineIcon";

/**
 * Amis (route /app/:userId/friends).
 *
 * On s'ajoute uniquement avec un code ami, son QR code ou un lien
 * d'invitation (aucune recherche par nom) ; toute demande doit etre acceptee.
 * Nom affiche : "Prénom N." seulement. Ce qu'on partage se regle ici ;
 * l'apercu partage est envoye par App.jsx (utils/friendsShare.js) et se lit
 * dans la fiche de chaque ami (FriendSheet).
 */

function QrCode({ text }) {
    const svg = useMemo(() => {
        const qr = qrcode(0, "M");
        qr.addData(text);
        qr.make();
        return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    }, [text]);
    return <div className="fr-qr" aria-label="QR code de ton invitation" dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** Code tape : "abcd2345" -> "ABCD-2345". Un lien colle reste tel quel. */
function formatCodeInput(value) {
    if (/[:/?=.]/.test(value)) return value.trim();
    const raw = value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
    return raw.length > 4 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw;
}

function ScanIcon() {
    return (
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
            <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <path d="M8 12h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
    );
}

/** Code complet (8 caracteres) ou lien d'invitation colle. */
function isCompleteCode(value) {
    return /ami=/.test(value) || value.replace(/[^A-Z0-9]/gi, "").length === 8;
}

export default function Friends({ account, token, token2fa, setToken, isLoggedIn, sortedHomeworks, fetchHomeworks }) {
    const location = useLocation();
    const navigate = useNavigate();
    const isGuest = account?.firstName === "Guest";
    const client = useMemo(
        () => (account && !isGuest ? friendsClient(account, { token, token2fa, setToken }) : null),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [account?.id, isGuest, token],
    );

    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [message, setMessage] = useState(null);
    const [codeInput, setCodeInput] = useState("");
    const [busy, setBusy] = useState("");
    const [showQr, setShowQr] = useState(false);
    const [openFriend, setOpenFriend] = useState(null);
    const [scanning, setScanning] = useState(false);
    const [confirmNewCode, setConfirmNewCode] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [closed, setClosed] = useState(() => !!account && isFriendsClosed(account.id));
    const [duels, setDuels] = useState({ list: [], points: 0 });
    const [duelTarget, setDuelTarget] = useState(undefined); // undefined = ferme, null = sans ami choisi
    const [reload, setReload] = useState(0);
    const inviteHandled = useRef(false);
    const dataRef = useRef(null);
    const busyRef = useRef("");
    dataRef.current = data;
    busyRef.current = busy;

    // Partage choisi, garde sur l'appareil : App.jsx publie l'apercu en consequence.
    const announceShare = (result, force = false) => {
        if (!result?.profile || !account) return;
        localStorage.setItem(`edp-friends-share-${account.id}`, JSON.stringify(result.profile.share));
        window.dispatchEvent(new CustomEvent("edp-friends-share", { detail: { force } }));
    };

    const loadDuels = () => client?.duels()
        .then((result) => setDuels({ list: result.duels ?? [], points: result.points ?? 0 }))
        .catch(() => {});

    // Profil supprime (ici ou depuis un autre appareil) : ecran pour le recreer.
    const checkClosed = () => {
        const isClosed = !!account && isFriendsClosed(account.id);
        setClosed(isClosed);
        if (isClosed) {
            setData(null);
            setOpenFriend(null);
            setDuelTarget(undefined);
        }
        return isClosed;
    };

    const run = async (label, action, success) => {
        setBusy(label);
        setMessage(null);
        try {
            const result = await action();
            if (result?.profile) setData(result);
            if (success) setMessage({ ok: true, text: typeof success === "function" ? success(result) : success });
            return result;
        } catch (failure) {
            checkClosed();
            setMessage({ ok: false, text: failure.message });
            return null;
        } finally {
            setBusy("");
        }
    };

    useEffect(() => {
        if (!client || !isLoggedIn) return;
        setError("");
        if (checkClosed()) return;
        client.me().then((result) => {
            setData(result);
            announceShare(result);
            loadDuels();
        }).catch((failure) => { if (!checkClosed()) setError(failure.message); });
    }, [client, isLoggedIn, reload]);

    // Les messages s'effacent tout seuls.
    useEffect(() => {
        if (!message) return undefined;
        const timer = setTimeout(() => setMessage(null), message.ok ? 3500 : 6000);
        return () => clearTimeout(timer);
    }, [message]);

    // Demandes a jour sans recharger : toutes les 15 s quand la page est
    // visible, au retour dans l'appli et a chaque notification Amis.
    useEffect(() => {
        if (!client || !isLoggedIn) return undefined;
        let stopped = false;
        const refresh = () => {
            if (document.visibilityState !== "visible" || busyRef.current || !dataRef.current) return;
            client.me().then((result) => {
                if (stopped || busyRef.current) return;
                const before = dataRef.current;
                const waiting = new Set((before?.outgoing ?? []).map((person) => person.userId));
                const accepted = result.friends.filter((person) => waiting.has(person.userId));
                if (accepted.length > 0) {
                    setMessage({ ok: true, text: `${accepted.map((person) => person.name).join(", ")} ${accepted.length > 1 ? "ont" : "a"} accepté ta demande` });
                }
                setData(result);
            }).catch(checkClosed);
            loadDuels();
        };
        const timer = setInterval(refresh, 15000);
        document.addEventListener("visibilitychange", refresh);
        window.addEventListener("edp-friends-changed", refresh);
        return () => {
            stopped = true;
            clearInterval(timer);
            document.removeEventListener("visibilitychange", refresh);
            window.removeEventListener("edp-friends-changed", refresh);
        };
    }, [client, isLoggedIn]);

    // Lien d'invitation : /app/friends?ami=CODE -> demande envoyee.
    useEffect(() => {
        if (!client || !data || inviteHandled.current) return;
        const code = new URLSearchParams(location.search).get("ami") || localStorage.getItem("edp-pending-friend-code");
        if (!code) return;
        inviteHandled.current = true;
        localStorage.removeItem("edp-pending-friend-code");
        if (location.search) navigate(location.pathname, { replace: true });
        run("request", () => client.request(code), (result) => (
            result.status === "friends" ? "Vous êtes maintenant amis !"
                : result.status === "already-friends" ? "Vous êtes déjà amis."
                    : "Demande envoyée"
        ));
    }, [client, data]);

    if (isGuest) {
        return (
            <div id="friends">
                <div id="friends-box">
                    <h1>Amis</h1>
                    <p className="fr-empty">Les amis ne sont pas disponibles avec le compte de démonstration.</p>
                </div>
            </div>
        );
    }

    const profile = data?.profile;
    const link = profile ? inviteLink(profile.code) : "";

    const share = async () => {
        const result = await shareText({
            title: "Ajoute-moi sur EDP Mobile",
            text: `Mon code ami EDP Mobile : ${formatFriendCode(profile.code)}`,
            url: link,
        });
        if (result === "copied") setMessage({ ok: true, text: "Lien d'invitation copié" });
        if (result === "failed") setMessage({ ok: false, text: link });
    };

    const sendRequest = (event) => {
        event.preventDefault();
        if (!isCompleteCode(codeInput)) return;
        run("request", () => client.request(codeInput), (result) => (
            result.status === "friends" ? "Vous êtes maintenant amis !"
                : result.status === "already-friends" ? "Vous êtes déjà amis."
                    : "Demande envoyée"
        )).then((result) => { if (result) setCodeInput(""); });
    };

    const setShare = (field, value) => run("share", () => client.settings({ ...profile.share, [field]: value }))
        .then((result) => announceShare(result, value));

    const deleteProfile = () => run("delete", () => client.deleteProfile(), "Profil Amis supprimé.").then((result) => {
        setConfirmDelete(false);
        if (result) checkClosed();
    });

    const handleScannedQr = (text) => {
        // Le QR code contient l'URL complète (ex: https://…/app/friends?ami=CODE).
        // On extrait le code du paramètre "ami" si présent, sinon on utilise le texte brut.
        let code = text;
        try {
            const url = new URL(text);
            const ami = url.searchParams.get("ami");
            if (ami) code = ami;
        } catch {
            // text n'est pas une URL : c'est déjà un code brut, on le garde.
        }
        run("request", () => client.request(code), (result) => (
            result.status === "friends" ? "Vous êtes maintenant amis !"
                : result.status === "already-friends" ? "Vous êtes déjà amis."
                    : "Demande envoyée"
        ));
    };

    const startScan = async () => {
        if (isNativeApp() && typeof EdpDevice.scanQr === "function") {
            try {
                const res = await EdpDevice.scanQr();
                if (res?.text) handleScannedQr(res.text);
                return;
            } catch (failure) {
                if (failure?.message === "not_allowed") {
                    setMessage({ ok: false, text: "Autorise l'appareil photo pour EDP Mobile dans les réglages." });
                    return;
                }
                // Ancienne APK sans scanQr natif : on bascule sur le lecteur web.
            }
        }
        setScanning(true);
    };

    return (
        <div id="friends">
            <div id="friends-box">
                <h1>Amis</h1>

                {error && !data && (
                    <div className="fr-error-box">
                        <p className="fr-empty">{error}</p>
                        <button type="button" className="fr-button primary" onClick={() => setReload((value) => value + 1)}>Réessayer</button>
                    </div>
                )}
                {closed && (
                    <div className="fr-error-box">
                        <p className="fr-empty">Tu n'as pas de profil Amis actif sur cet appareil. En ouvrir un te donne un code ami et partage ton emploi du temps avec les amis que tu acceptes.</p>
                        <button type="button" className="fr-button primary" onClick={() => { reopenFriends(account.id); setReload((value) => value + 1); }}>Ouvrir mon profil Amis</button>
                    </div>
                )}
                {!data && !error && !closed && <section className="fr-card skeleton" />}


                {profile && (
                    <>
                        {/* Mes amis (et demandes recues) */}
                        <section className="fr-card" style={{ "--order": 0 }}>
                            <h2 className="fr-card-title">Mes amis{data.friends.length ? ` (${data.friends.length})` : ""}</h2>
                            {data.incoming.length > 0 && (
                                <>
                                    <h3 className="fr-subtitle">Demandes reçues</h3>
                                    <ul className="fr-list fr-incoming">
                                        {data.incoming.map((person, index) => (
                                            <li key={person.userId} style={{ "--order": index }}>
                                                <Avatar name={person.name} />
                                                <span className="fr-name">{person.name}</span>
                                                <button type="button" className="fr-button primary" disabled={busy !== ""} onClick={() => run("respond", () => client.respond(person.userId, true), `${person.name} est maintenant ton ami !`)}>Accepter</button>
                                                <button type="button" className="fr-button" disabled={busy !== ""} onClick={() => run("respond", () => client.respond(person.userId, false))} aria-label={`Refuser ${person.name}`}>✕</button>
                                            </li>
                                        ))}
                                    </ul>
                                    {data.friends.length > 0 && <h3 className="fr-subtitle">Amis</h3>}
                                </>
                            )}
                            {data.friends.length === 0
                                ? (data.incoming.length === 0 && <p className="fr-empty">Pas encore d'amis.</p>)
                                : (
                                    <ul className="fr-list">
                                        {data.friends.map((person, index) => (
                                            <li key={person.userId} style={{ "--order": index }}>
                                                <button type="button" className="fr-friend" onClick={() => setOpenFriend(person)}>
                                                    <Avatar name={person.name} />
                                                    <span className="fr-name">{person.name}</span>
                                                    <span className="fr-chevron" aria-hidden="true">›</span>
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            {data.outgoing.length > 0 && (
                                <>
                                    <h3 className="fr-subtitle">En attente</h3>
                                    <ul className="fr-list">
                                        {data.outgoing.map((person) => (
                                            <li key={person.userId}>
                                                <Avatar name={person.name} />
                                                <span className="fr-name">{person.name}</span>
                                                <button type="button" className="fr-button" disabled={busy !== ""} onClick={() => run("cancel", () => client.remove(person.userId), "Demande annulée.")}>Annuler</button>
                                            </li>
                                        ))}
                                    </ul>
                                </>
                            )}
                        </section>

                        {/* Duels de pronostics */}
                        <DuelsCard
                            order={1}
                            duels={duels.list}
                            points={duels.points}
                            busy={busy !== ""}
                            onNew={() => (data.friends.length > 0 ? setDuelTarget(null) : setMessage({ ok: false, text: "Ajoute d'abord un ami pour le défier." }))}
                            onRespond={(id, accept, estimate) => run("duel", () => client.duelRespond(id, accept, estimate), accept ? "Défi relevé !" : "Défi refusé.").then(loadDuels)}
                            onCancel={(id) => run("duel", () => client.duelCancel(id), "Duel annulé.").then(loadDuels)}
                        />

                        {/* Classement des duels : mes amis et moi */}
                        <Leaderboard
                            order={2}
                            profile={{ ...profile, points: duels.points ?? profile.points }}
                            friends={data.friends}
                            onOpen={(friend) => setOpenFriend(data.friends.find((item) => item.userId === friend.userId) ?? friend)}
                        />

                        {/* Ajouter : code ou scan du QR */}
                        <section className="fr-card" style={{ "--order": 3 }}>
                            <h2 className="fr-card-title">Ajouter un ami</h2>
                            <form className="fr-add" onSubmit={sendRequest}>
                                <button type="button" className="fr-scan-button" onClick={startScan} aria-label="Scanner le QR code d'un ami">
                                    <ScanIcon />
                                </button>
                                <input
                                    className="fr-input"
                                    value={codeInput}
                                    onChange={(event) => setCodeInput(formatCodeInput(event.target.value))}
                                    placeholder="ABCD-2345"
                                    aria-label="Code ami"
                                    autoCapitalize="characters"
                                    autoComplete="off"
                                    spellCheck={false}
                                    maxLength={120}
                                />
                                <button type="submit" className="fr-button primary" disabled={busy !== "" || !isCompleteCode(codeInput)}>{busy === "request" ? "…" : "Ajouter"}</button>
                            </form>
                        </section>

                        {/* Mon code */}
                        <section className="fr-card fr-mycode" style={{ "--order": 4 }}>
                            <h2 className="fr-card-title">Mon code ami</h2>
                            <button type="button" className="fr-code" onClick={() => setShowQr((value) => !value)} aria-expanded={showQr}>
                                {formatFriendCode(profile.code)}
                            </button>
                            {showQr && <QrCode text={link} />}
                            <p className="fr-hint fr-center">Tu apparais comme <strong>{profile.name}</strong></p>
                            <div className="fr-actions">
                                <button type="button" className="fr-button primary" onClick={share}>Partager</button>
                                <button type="button" className="fr-button" onClick={() => setShowQr((value) => !value)}>{showQr ? "Masquer le QR" : "QR code"}</button>
                                <button type="button" className="fr-button" disabled={busy !== ""} onClick={() => setConfirmNewCode(true)}>Nouveau code</button>
                            </div>
                            {confirmNewCode && (
                                <div className="fr-confirm">
                                    <p className="fr-hint">L'ancien code et son QR ne marcheront plus. Tes amis actuels restent tes amis.</p>
                                    <div className="fr-actions">
                                        <button type="button" className="fr-button" onClick={() => setConfirmNewCode(false)}>Annuler</button>
                                        <button
                                            type="button"
                                            className="fr-button primary"
                                            disabled={busy !== ""}
                                            onClick={() => run("code", () => client.newCode(), "Nouveau code créé.").then(() => setConfirmNewCode(false))}
                                        >
                                            Changer de code
                                        </button>
                                    </div>
                                </div>
                            )}
                        </section>

                        {/* Partage */}
                        <section className="fr-card" style={{ "--order": 5 }}>
                            <h2 className="fr-card-title">Ce que je partage</h2>
                            <div className="fr-switches">
                                <Switch id="fr-share-timetable" label="Emploi du temps" checked={profile.share.timetable} onChange={(event) => setShare("timetable", event.target.checked)} disabled={busy === "share"} />
                                <Switch id="fr-share-grades" label="Moyennes" checked={profile.share.grades} onChange={(event) => setShare("grades", event.target.checked)} disabled={busy === "share"} />
                            </div>
                        </section>

                        {/* Suppression du profil */}
                        <section className="fr-card" style={{ "--order": 6 }}>
                            <h2 className="fr-card-title">Supprimer mon profil</h2>
                            {confirmDelete ? (
                                <div className="fr-confirm">
                                    <p className="fr-hint">Ton code, tes amis, tes partages, tes points, et tes estimations et notes de duel seront effacés du serveur, pour tous tes appareils. C'est définitif.</p>
                                    <div className="fr-actions">
                                        <button type="button" className="fr-button" onClick={() => setConfirmDelete(false)}>Annuler</button>
                                        <button type="button" className="fr-button danger-solid" disabled={busy !== ""} onClick={deleteProfile}>Supprimer définitivement</button>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <p className="fr-hint">Ton compte EcoleDirecte n'est pas touché.</p>
                                    <button type="button" className="fr-button danger" disabled={busy !== ""} onClick={() => setConfirmDelete(true)}>Supprimer mon profil Amis</button>
                                </>
                            )}
                        </section>
                    </>
                )}
            </div>

            {message && (
                <p key={message.text} className={`fr-toast ${message.ok ? "ok" : "error"}`} role="status" onClick={() => setMessage(null)}>
                    <LineIcon name={message.ok ? "checkCircle" : "alert"} /> {message.text}
                </p>
            )}

            {scanning && (
                <QrScanner
                    onClose={() => setScanning(false)}
                    onResult={(text) => {
                        setScanning(false);
                        handleScannedQr(text);
                    }}
                />
            )}

            {openFriend && (
                <FriendSheet
                    friend={openFriend}
                    client={client}
                    busy={busy !== ""}
                    onClose={() => setOpenFriend(null)}
                    onRemove={() => run("remove", () => client.remove(openFriend.userId), `${openFriend.name} n'est plus dans tes amis.`).then(() => setOpenFriend(null))}
                    onChallenge={() => { setDuelTarget(openFriend); setOpenFriend(null); }}
                />
            )}

            {duelTarget !== undefined && data && (
                <DuelCreator
                    client={client}
                    friends={data.friends}
                    initialFriend={duelTarget}
                    sortedHomeworks={sortedHomeworks}
                    fetchHomeworks={fetchHomeworks}
                    busy={busy !== ""}
                    onClose={() => setDuelTarget(undefined)}
                    onCreate={(duel) => run("duel", () => client.duelCreate(duel), "Duel lancé ! Tes amis vont recevoir l'invitation.").then((result) => {
                        loadDuels();
                        return Boolean(result);
                    })}
                />
            )}
        </div>
    );
}
