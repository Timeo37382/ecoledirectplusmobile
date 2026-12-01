import { useEffect, useMemo, useState } from "react";
import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";

import { Avatar } from "./Avatar";
import { upcomingTests } from "../../../utils/duels";

import "./Duels.css";
import LineIcon from "../../graphics/LineIcon";

/**
 * Duels de pronostics : chacun estime sa note d'un controle, le plus proche
 * gagne des points, la meilleure note un bonus (api/friends.js). Points
 * virtuels uniquement.
 */

const formatScore = (value) => (typeof value === "number" ? Number(value.toFixed(2)).toLocaleString("fr-FR") : "–");

function dateLabel(iso) {
    const date = parseISO(iso);
    const delta = differenceInCalendarDays(date, new Date());
    if (delta === 0) return "aujourd'hui";
    if (delta === 1) return "demain";
    if (delta === -1) return "hier";
    return format(date, "EEEE d MMMM", { locale: fr });
}

/** Choix de la note estimee (0 a 20, demi-points). */
function scoreTone(value) {
    if (typeof value !== "number") return "";
    if (value >= 15) return " good";
    if (value < 10) return " low";
    return "";
}

export function EstimatePicker({ value, onChange }) {
    return (
        <div className={`duel-estimate${scoreTone(value)}`} style={{ "--fill": `${(value / 20) * 100}%` }}>
            <button type="button" className="duel-estimate-step" onClick={() => onChange(Math.max(0, value - 0.5))} aria-label="Moins">−</button>
            <div className="duel-estimate-value">
                <strong key={value}>{formatScore(value)}</strong><span>/20</span>
            </div>
            <button type="button" className="duel-estimate-step" onClick={() => onChange(Math.min(20, value + 0.5))} aria-label="Plus">+</button>
            <input
                type="range"
                min="0"
                max="20"
                step="0.5"
                value={value}
                onChange={(event) => onChange(Number(event.target.value))}
                aria-label="Note estimée"
            />
        </div>
    );
}

/* ---------- Lancer un duel ---------- */

export function DuelCreator({ client, friends, initialFriend, sortedHomeworks, fetchHomeworks, busy, onCreate, onClose }) {
    const [chosen, setChosen] = useState(() => new Set(initialFriend ? [initialFriend.userId] : []));
    const [common, setCommon] = useState({ loading: false, tests: [], unknown: [] });
    const [test, setTest] = useState(null);
    const [estimate, setEstimate] = useState(12);
    const [closing, setClosing] = useState(false);
    const myTests = useMemo(() => (sortedHomeworks ? upcomingTests(sortedHomeworks) : null), [sortedHomeworks]);

    useEffect(() => {
        // Mes controles a venir pas encore charges (accueil pas ouvert) : on les demande.
        if (!sortedHomeworks) fetchHomeworks?.();
    }, []);

    // Controles que TOUS les amis choisis ont aussi dans leur cahier de texte.
    const chosenKey = [...chosen].sort().join(",");
    useEffect(() => {
        setTest(null);
        if (chosen.size === 0) {
            setCommon({ loading: false, tests: [], unknown: [] });
            return undefined;
        }
        let cancelled = false;
        setCommon((value) => ({ ...value, loading: true }));
        client.duelTests([...chosen], myTests ?? undefined)
            .then((result) => { if (!cancelled) setCommon({ loading: false, tests: result.tests ?? [], unknown: result.unknown ?? [] }); })
            .catch(() => { if (!cancelled) setCommon({ loading: false, tests: [], unknown: [] }); });
        return () => { cancelled = true; };
    }, [chosenKey, myTests]);

    const close = () => {
        setClosing(true);
        setTimeout(onClose, 230);
    };
    const toggle = (userId) => setChosen((current) => {
        const next = new Set(current);
        if (next.has(userId)) next.delete(userId);
        else if (next.size < 5) next.add(userId);
        return next;
    });
    const ready = test && chosen.size >= 1 && !busy;

    let testsMessage = "";
    if (chosen.size === 0) testsMessage = "Choisis d'abord qui tu défies.";
    else if (common.loading) testsMessage = "Recherche des contrôles en commun…";
    else if (common.unknown.length > 0) testsMessage = `${common.unknown.join(", ")} doit d'abord ouvrir EDP Mobile (dernière version) pour que ses contrôles soient connus.`;
    else if (common.tests.length === 0) testsMessage = chosen.size > 1 ? "Aucun contrôle à venir que vous avez tous." : "Aucun contrôle à venir en commun.";

    return (
        <div className={`fr-sheet-backdrop${closing ? " closing" : ""}`} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
            <section className={`fr-sheet duel-creator${closing ? " closing" : ""}`} role="dialog" aria-modal="true" aria-labelledby="duel-creator-title">
                <span className="fr-sheet-handle" aria-hidden="true" />
                <header className="fr-sheet-header">
                    <span className="duel-icon" aria-hidden="true"><LineIcon name="swords" /></span>
                    <h2 id="duel-creator-title">Nouveau duel</h2>
                    <button type="button" className="fr-sheet-close" onClick={close} aria-label="Fermer">✕</button>
                </header>
                <div className="fr-sheet-content">
                    <h3 className="duel-step"><span className="duel-step-number">1</span> Qui tu défies <small>({chosen.size}/5)</small></h3>
                    <div className="duel-friends">
                        {friends.map((friend) => (
                            <button
                                key={friend.userId}
                                type="button"
                                className={`duel-friend${chosen.has(friend.userId) ? " active" : ""}`}
                                onClick={() => toggle(friend.userId)}
                                aria-pressed={chosen.has(friend.userId)}
                            >
                                <Avatar name={friend.name} />
                                <span>{friend.name}</span>
                            </button>
                        ))}
                    </div>

                    <h3 className="duel-step"><span className="duel-step-number">2</span> Le contrôle <small>(que vous avez tous)</small></h3>
                    {testsMessage
                        ? <p className="fr-empty">{testsMessage}</p>
                        : (
                            <ul className="duel-tests">
                                {common.tests.map((item) => {
                                    const active = test?.date === item.date && test?.subject === item.subject;
                                    return (
                                        <li key={`${item.date}-${item.subject}`}>
                                            <button type="button" className={`duel-test${active ? " active" : ""}`} onClick={() => setTest(item)}>
                                                <span className="duel-test-subject">{item.subject}</span>
                                                <span className="duel-test-date">{dateLabel(item.date)}</span>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}

                    <h3 className="duel-step"><span className="duel-step-number">3</span> Ta note estimée</h3>
                    <EstimatePicker value={estimate} onChange={setEstimate} />

                    <p className="fr-hint duel-rules">Chacun estime <strong>sa</strong> note. Quand les notes sont publiées : le pronostic le plus juste gagne <strong>10 points</strong>, la meilleure note <strong>5 points</strong> bonus.</p>
                    <button
                        type="button"
                        className="fr-button primary duel-launch"
                        disabled={!ready}
                        onClick={() => onCreate({ subject: test.subject, subjectCode: test.subjectCode, date: test.date, estimate, friends: [...chosen] }).then((ok) => { if (ok) close(); })}
                    >
                        {busy ? "…" : <><LineIcon name="swords" /> Lancer le duel</>}
                    </button>
                </div>
            </section>
        </div>
    );
}

/* ---------- Liste des duels ---------- */

function PlayerRow({ player, duel, index }) {
    const won = duel.result?.closest?.includes(player.userId);
    const best = duel.result?.best?.includes(player.userId);
    return (
        <li className={`duel-player ${player.status}${won ? " won" : ""}${player.me ? " me" : ""}`} style={{ "--order": index }}>
            <Avatar name={player.name} />
            <span className="duel-player-name">
                {player.me ? "Toi" : player.name}
                {player.status === "invited" && <small>en attente de réponse</small>}
                {player.status === "declined" && <small>a refusé</small>}
            </span>
            {player.status === "accepted" && (
                <span className="duel-player-values">
                    <span className="duel-chip estimate" title="Estimation"><LineIcon name="target" />{formatScore(player.estimate)}</span>
                    {typeof player.grade === "number" && <span className={`duel-chip grade${scoreTone(player.grade)}`} title="Note"><LineIcon name="note" />{formatScore(player.grade)}</span>}
                    {player.grade === "hidden" && <span className="duel-chip grade hidden" title="Note reçue, révélée à la fin"><LineIcon name="note" /><LineIcon name="check" /></span>}
                </span>
            )}
            {player.status === "invited" && <LineIcon name="hourglass" className="duel-player-state" />}
            {duel.status === "done" && player.points !== null && (
                <span className={`duel-player-points${player.points > 0 ? " positive" : ""}`}>
                    {won && <LineIcon name="target" title="Meilleur pronostic" />}
                    {best && <LineIcon name="trophy" title="Meilleure note" />}
                    +{player.points}
                </span>
            )}
        </li>
    );
}

function DuelHeader({ duel, pill, pillTone }) {
    return (
        <div className="duel-card-head">
            <span className="duel-card-icon" aria-hidden="true"><LineIcon name="swords" /></span>
            <span className="duel-card-heading">
                <strong>{duel.subject}</strong>
                <small>Contrôle {dateLabel(duel.date)}</small>
            </span>
            {pill && <span className={`duel-pill ${pillTone}`}>{pill}</span>}
        </div>
    );
}

function InvitationRow({ duel, busy, onRespond, index }) {
    const [estimate, setEstimate] = useState(12);
    const creator = duel.players.find((player) => player.userId === duel.creator);
    const others = duel.players.filter((player) => !player.me && player.status === "accepted").length;
    return (
        <li className="duel-card invitation" style={{ "--order": index }}>
            <DuelHeader duel={duel} pill="À toi" pillTone="turn" />
            <p className="duel-card-text"><strong>{creator?.name ?? "Un ami"}</strong> te défie{others > 1 ? ` (avec ${others - 1} autre${others > 2 ? "s" : ""})` : ""}. Quelle note penses-tu avoir ?</p>
            <EstimatePicker value={estimate} onChange={setEstimate} />
            <div className="fr-actions">
                <button type="button" className="fr-button" disabled={busy} onClick={() => onRespond(duel.id, false)}>Refuser</button>
                <button type="button" className="fr-button primary" disabled={busy} onClick={() => onRespond(duel.id, true, estimate)}><LineIcon name="swords" /> Relever le défi</button>
            </div>
        </li>
    );
}

function DuelRow({ duel, busy, onCancel, index }) {
    const me = duel.players.find((player) => player.me);
    const mine = duel.creator === me?.userId;
    const accepted = duel.players.filter((player) => player.status === "accepted");
    const graded = accepted.filter((player) => player.grade !== null).length;
    const upcoming = differenceInCalendarDays(parseISO(duel.date), new Date()) >= 0;

    let pill = "";
    let tone = "";
    let banner = null;
    if (duel.status === "done") {
        const won = duel.result?.closest?.includes(me?.userId);
        const winners = duel.players.filter((player) => duel.result?.closest?.includes(player.userId) && !player.me).map((player) => player.name);
        pill = won ? "Gagné" : "Perdu";
        tone = won ? "won" : "lost";
        banner = (
            <p className={`duel-result ${won ? "won" : "lost"}`}>
                <LineIcon name={won ? "trophy" : "target"} />
                {won ? (winners.length ? `Égalité avec ${winners.join(", ")} : vous gagnez !` : "Tu gagnes ce duel !") : `${winners.join(", ")} ${winners.length > 1 ? "gagnent" : "gagne"} ce duel`}
                {typeof me?.points === "number" && <strong>+{me.points} pts</strong>}
            </p>
        );
    } else if (duel.status === "cancelled") {
        pill = "Annulé";
        tone = "cancelled";
    } else if (upcoming) {
        pill = "À venir";
        tone = "waiting";
    } else {
        pill = `${graded}/${accepted.length} notes`;
        tone = "grading";
    }

    return (
        <li className={`duel-card ${duel.status}`} style={{ "--order": index }}>
            <DuelHeader duel={duel} pill={pill} pillTone={tone} />
            {banner}
            {duel.status === "open" && !upcoming && (
                <div className="duel-progress" aria-label={`${graded} note${graded > 1 ? "s" : ""} reçue${graded > 1 ? "s" : ""} sur ${accepted.length}`}>
                    <span style={{ "--progress": `${accepted.length ? (graded / accepted.length) * 100 : 0}%` }} />
                </div>
            )}
            <ul className="duel-players">
                {duel.players.filter((player) => player.status !== "declined" || duel.status === "open").map((player, playerIndex) => (
                    <PlayerRow key={player.userId} player={player} duel={duel} index={playerIndex} />
                ))}
            </ul>
            {duel.status === "open" && mine && graded === 0 && (
                <button type="button" className="duel-cancel" disabled={busy} onClick={() => onCancel(duel.id)}>Annuler le duel</button>
            )}
        </li>
    );
}

export default function DuelsCard({ duels, points, busy, onRespond, onCancel, onNew, order = 0 }) {
    const [showAll, setShowAll] = useState(false);
    const invitations = duels.filter((duel) => duel.status === "open" && duel.players.find((player) => player.me)?.status === "invited");
    const running = duels.filter((duel) => duel.status === "open" && !invitations.includes(duel));
    const finished = duels.filter((duel) => duel.status === "done");
    const shownFinished = showAll ? finished : finished.slice(0, 3);
    const wins = finished.filter((duel) => duel.result?.closest?.includes(duel.players.find((player) => player.me)?.userId)).length;

    return (
        <section className="fr-card duels-card" style={{ "--order": order }}>
            <h2 className="fr-card-title">Duels</h2>
            <div className="duel-stats">
                <span className="duel-stat points"><LineIcon name="trophy" /><strong key={points}>{points}</strong> point{points > 1 ? "s" : ""}</span>
                <span className="duel-stat"><LineIcon name="target" /><strong>{wins}</strong> victoire{wins > 1 ? "s" : ""}</span>
                <span className="duel-stat"><LineIcon name="swords" /><strong>{finished.length}</strong> duel{finished.length > 1 ? "s" : ""}</span>
            </div>
            {invitations.length > 0 && (
                <>
                    <h3 className="fr-subtitle">À toi de jouer</h3>
                    <ul className="duel-list">
                        {invitations.map((duel, index) => <InvitationRow key={duel.id} duel={duel} busy={busy} onRespond={onRespond} index={index} />)}
                    </ul>
                </>
            )}
            {running.length > 0 && (
                <>
                    <h3 className="fr-subtitle">En cours</h3>
                    <ul className="duel-list">
                        {running.map((duel, index) => <DuelRow key={duel.id} duel={duel} busy={busy} onCancel={onCancel} index={index} />)}
                    </ul>
                </>
            )}
            {finished.length > 0 && (
                <>
                    <h3 className="fr-subtitle">Terminés</h3>
                    <ul className="duel-list">
                        {shownFinished.map((duel, index) => <DuelRow key={duel.id} duel={duel} busy={busy} onCancel={onCancel} index={index} />)}
                    </ul>
                    {finished.length > 3 && (
                        <button type="button" className="duel-cancel" onClick={() => setShowAll((value) => !value)}>
                            {showAll ? "Voir moins" : `Voir les ${finished.length} duels`}
                        </button>
                    )}
                </>
            )}
            {duels.length === 0 && (
                <div className="duel-empty">
                    <span className="duel-empty-icon" aria-hidden="true"><LineIcon name="swords" /></span>
                    <p>Défie un ami sur un contrôle que vous avez tous les deux : chacun estime sa note, le plus juste gagne.</p>
                </div>
            )}
            <button type="button" className="fr-button primary duel-new" onClick={onNew}><LineIcon name="swords" /> Nouveau duel</button>
        </section>
    );
}
