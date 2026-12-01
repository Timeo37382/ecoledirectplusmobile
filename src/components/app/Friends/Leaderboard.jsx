import { Avatar } from "./Avatar";
import LineIcon from "../../graphics/LineIcon";

import "./Leaderboard.css";

/**
 * Classement des points de duel : tes amis et toi. Egalites : meme rang.
 */
export default function Leaderboard({ profile, friends, order = 0, onOpen }) {
    const players = [
        { userId: profile.userId, name: profile.name, points: profile.points ?? 0, me: true },
        ...friends.map((friend) => ({ ...friend, points: friend.points ?? 0, me: false })),
    ].sort((a, b) => b.points - a.points || (a.me ? -1 : b.me ? 1 : a.name.localeCompare(b.name, "fr")));

    let rank = 0;
    let previous = null;
    const ranked = players.map((player, index) => {
        if (player.points !== previous) {
            rank = index + 1;
            previous = player.points;
        }
        return { ...player, rank };
    });
    const leader = ranked[0]?.points ?? 0;

    return (
        <section className="fr-card leaderboard-card" style={{ "--order": order }}>
            <h2 className="fr-card-title">Classement</h2>
            {friends.length === 0 ? (
                <p className="fr-empty">Ajoute des amis et lancez des duels pour vous classer.</p>
            ) : (
                <ol className="leaderboard">
                    {ranked.map((player, index) => (
                        <li
                            key={player.userId}
                            className={`leaderboard-row rank-${Math.min(player.rank, 4)}${player.me ? " me" : ""}`}
                            style={{ "--order": index, "--share": leader > 0 ? `${(player.points / leader) * 100}%` : "0%" }}
                        >
                            <button type="button" className="leaderboard-button" onClick={() => !player.me && onOpen?.(player)} disabled={player.me}>
                                <span className="leaderboard-rank" aria-label={`${player.rank}e`}>
                                    {player.rank <= 3 && player.points > 0 ? <LineIcon name="trophy" /> : player.rank}
                                </span>
                                <Avatar name={player.name} />
                                <span className="leaderboard-name">{player.me ? `${player.name} (toi)` : player.name}</span>
                                <span className="leaderboard-points"><strong>{player.points}</strong> pt{player.points > 1 ? "s" : ""}</span>
                                <span className="leaderboard-bar" aria-hidden="true" />
                            </button>
                        </li>
                    ))}
                </ol>
            )}
        </section>
    );
}
