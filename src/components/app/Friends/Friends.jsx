import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import qrcode from "qrcode-generator";

import { formatFriendCode, friendsClient, initials, inviteLink } from "../../../utils/friends";
import Switch from "../../generic/UserInputs/Switch";

import "./Friends.css";

/**
 * Amis (route /app/:userId/friends).
 *
 * On s'ajoute uniquement avec un code ami, son QR code ou un lien
 * d'invitation (aucune recherche par nom) ; toute demande doit etre acceptee.
 * Nom affiche : "Prénom N." seulement. Ce qu'on partage se regle ici (le
 * contenu partage arrive dans une prochaine etape).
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

function Avatar({ name }) {
    return <span className="fr-avatar" aria-hidden="true">{initials(name)}</span>;
}

export default function Friends({ account, token, token2fa, setToken, isLoggedIn }) {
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
    const inviteHandled = useRef(false);

    const run = async (label, action, success) => {
        setBusy(label);
        setMessage(null);
        try {
            const result = await action();
            if (result?.profile) setData(result);
            if (success) setMessage({ ok: true, text: typeof success === "function" ? success(result) : success });
            return result;
        } catch (failure) {
            setMessage({ ok: false, text: failure.message });
            return null;
        } finally {
            setBusy("");
        }
    };

    useEffect(() => {
        if (!client || !isLoggedIn) return;
        client.me().then(setData).catch((failure) => setError(failure.message));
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
            result.status === "friends" ? "Vous êtes maintenant amis 🎉"
                : result.status === "already-friends" ? "Vous êtes déjà amis."
                    : "Demande envoyée ✓"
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
        if (navigator.share) {
            try {
                await navigator.share({ title: "Ajoute-moi sur EDP Mobile", text: `Mon code ami EDP Mobile : ${formatFriendCode(profile.code)}`, url: link });
                return;
            } catch {
                // partage annule : on copie a la place
            }
        }
        try {
            await navigator.clipboard.writeText(link);
            setMessage({ ok: true, text: "Lien copié ✓" });
        } catch {
            setMessage({ ok: false, text: link });
        }
    };

    const sendRequest = (event) => {
        event.preventDefault();
        if (!codeInput.trim()) return;
        run("request", () => client.request(codeInput), (result) => (
            result.status === "friends" ? "Vous êtes maintenant amis 🎉"
                : result.status === "already-friends" ? "Vous êtes déjà amis."
                    : "Demande envoyée ✓"
        )).then((result) => { if (result) setCodeInput(""); });
    };

    const setShare = (field, value) => run("share", () => client.settings({ ...profile.share, [field]: value }));

    return (
        <div id="friends">
            <div id="friends-box">
                <h1>Amis</h1>

                {error && !data && <p className="fr-empty">{error}</p>}
                {!data && !error && <section className="fr-card skeleton" />}

                {message && <p className={`fr-message ${message.ok ? "ok" : "error"}`} role="status">{message.text}</p>}

                {profile && (
                    <>
                        {/* Demandes recues, en premier */}
                        {data.incoming.length > 0 && (
                            <section className="fr-card fr-incoming" style={{ "--order": 0 }}>
                                <h2 className="fr-card-title">Demandes reçues</h2>
                                <ul className="fr-list">
                                    {data.incoming.map((person, index) => (
                                        <li key={person.userId} style={{ "--order": index }}>
                                            <Avatar name={person.name} />
                                            <span className="fr-name">{person.name}</span>
                                            <button type="button" className="fr-button primary" disabled={busy !== ""} onClick={() => run("respond", () => client.respond(person.userId, true), `${person.name} est maintenant ton ami 🎉`)}>Accepter</button>
                                            <button type="button" className="fr-button" disabled={busy !== ""} onClick={() => run("respond", () => client.respond(person.userId, false))} aria-label={`Refuser ${person.name}`}>✕</button>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}

                        {/* Mon code */}
                        <section className="fr-card fr-mycode" style={{ "--order": 1 }}>
                            <h2 className="fr-card-title">Mon code ami</h2>
                            <p className="fr-hint">Tes amis t'ajoutent avec ce code, ton QR code ou ton lien. Tu apparais comme <strong>{profile.name}</strong>.</p>
                            <button type="button" className="fr-code" onClick={() => setShowQr((value) => !value)} aria-expanded={showQr}>
                                {formatFriendCode(profile.code)}
                            </button>
                            {showQr && <QrCode text={link} />}
                            <div className="fr-actions">
                                <button type="button" className="fr-button primary" onClick={share}>Partager mon lien</button>
                                <button type="button" className="fr-button" onClick={() => setShowQr((value) => !value)}>{showQr ? "Masquer le QR" : "QR code"}</button>
                                <button type="button" className="fr-button" disabled={busy !== ""} onClick={() => run("code", () => client.newCode(), "Nouveau code créé : l'ancien ne marche plus.")}>Nouveau code</button>
                            </div>
                        </section>

                        {/* Ajouter */}
                        <section className="fr-card" style={{ "--order": 2 }}>
                            <h2 className="fr-card-title">Ajouter un ami</h2>
                            <form className="fr-add" onSubmit={sendRequest}>
                                <input
                                    className="fr-input"
                                    value={codeInput}
                                    onChange={(event) => setCodeInput(event.target.value.toUpperCase())}
                                    placeholder="Code ami (ex. ABCD-2345)"
                                    autoCapitalize="characters"
                                    autoComplete="off"
                                    spellCheck={false}
                                    maxLength={120}
                                />
                                <button type="submit" className="fr-button primary" disabled={busy !== "" || !codeInput.trim()}>{busy === "request" ? "…" : "Envoyer"}</button>
                            </form>
                            <p className="fr-hint">Pour scanner un QR code, utilise l'appareil photo du téléphone : il ouvre le lien d'invitation.</p>
                        </section>

                        {/* Mes amis */}
                        <section className="fr-card" style={{ "--order": 3 }}>
                            <h2 className="fr-card-title">Mes amis{data.friends.length ? ` (${data.friends.length})` : ""}</h2>
                            {data.friends.length === 0
                                ? <p className="fr-empty">Pas encore d'amis : partage ton code !</p>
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

                        {/* Partage */}
                        <section className="fr-card" style={{ "--order": 4 }}>
                            <h2 className="fr-card-title">Ce que je partage</h2>
                            <div className="fr-switches">
                                <Switch id="fr-share-timetable" label="Emploi du temps" checked={profile.share.timetable} onChange={(event) => setShare("timetable", event.target.checked)} disabled={busy === "share"} />
                                <Switch id="fr-share-homework" label="Devoirs et contrôles" checked={profile.share.homework} onChange={(event) => setShare("homework", event.target.checked)} disabled={busy === "share"} />
                                <Switch id="fr-share-grades" label="Moyennes" checked={profile.share.grades} onChange={(event) => setShare("grades", event.target.checked)} disabled={busy === "share"} />
                            </div>
                            <p className="fr-hint">Seuls tes amis acceptés voient ce que tu partages. Désactiver un partage l'enlève tout de suite chez eux.</p>
                        </section>
                    </>
                )}
            </div>

            {openFriend && (
                <div className="fr-sheet-backdrop" onClick={(event) => { if (event.target === event.currentTarget) setOpenFriend(null); }}>
                    <section className="fr-sheet" role="dialog" aria-modal="true" aria-labelledby="fr-sheet-title">
                        <header className="fr-sheet-header">
                            <Avatar name={openFriend.name} />
                            <h2 id="fr-sheet-title">{openFriend.name}</h2>
                            <button type="button" className="fr-sheet-close" onClick={() => setOpenFriend(null)} aria-label="Fermer">✕</button>
                        </header>
                        <p className="fr-hint">Bientôt ici : son emploi du temps, vos cours en commun, ses devoirs et ses moyennes s'il les partage.</p>
                        <button
                            type="button"
                            className="fr-button danger"
                            disabled={busy !== ""}
                            onClick={() => run("remove", () => client.remove(openFriend.userId), `${openFriend.name} n'est plus dans tes amis.`).then(() => setOpenFriend(null))}
                        >
                            Retirer de mes amis
                        </button>
                    </section>
                </div>
            )}
        </div>
    );
}
