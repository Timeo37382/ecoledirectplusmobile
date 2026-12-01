import { useContext, useEffect, useState } from "react";

import { AppContext } from "../../../App";
import { friendDisplayName, friendsClient, hasFriendsSession } from "../../../utils/friends";
import { Avatar } from "../Friends/Avatar";

import "./SubjectFriends.css";

/**
 * Fiche d'une matiere (Notes) : moyenne de chaque ami qui partage ses
 * moyennes, dans la meme matiere et la meme periode, a cote de la tienne.
 */

const CACHE_MS = 2 * 60_000;
let cache = { key: "", at: 0, friends: null };

const subjectKey = (name) => String(name ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

function onScale(value, scale) {
    return Number((value * scale / 20).toFixed(2)).toLocaleString("fr-FR");
}

function tone(value) {
    if (value >= 15) return " good";
    if (value < 10) return " low";
    return "";
}

export default function SubjectFriends({ subjectName, periodName, mine, scale }) {
    const { accountsListState, activeAccount } = useContext(AppContext);
    const account = accountsListState?.[activeAccount];
    const [friends, setFriends] = useState(() => (cache.key === account?.id && Date.now() - cache.at < CACHE_MS ? cache.friends : null));

    useEffect(() => {
        if (!account || account.firstName === "Guest" || !hasFriendsSession(account.id) || friends) return undefined;
        let cancelled = false;
        friendsClient(account, { token: localStorage.getItem("token") ?? "" }).friendsGrades()
            .then((result) => {
                cache = { key: account.id, at: Date.now(), friends: result.friends ?? [] };
                if (!cancelled) setFriends(cache.friends);
            })
            .catch(() => {});
        return () => { cancelled = true; };
    }, [account?.id]);

    if (!friends) return null;
    const wanted = subjectKey(subjectName);
    const rows = friends.flatMap((friend) => {
        const periods = friend.grades?.periods ?? [];
        const period = periods.find((item) => item.name === periodName) ?? periods[friend.grades?.current ?? 0];
        const subject = period?.subjects?.find((item) => subjectKey(item.name) === wanted);
        return typeof subject?.average === "number" ? [{ userId: friend.userId, name: friend.name, average: subject.average }] : [];
    });
    if (rows.length === 0) return null;
    if (typeof mine === "number") rows.push({ userId: "me", name: "Toi", average: mine, me: true });
    rows.sort((a, b) => b.average - a.average);

    return (
        <>
            <h3 className="mgr-sheet-heading">Tes amis</h3>
            <ul className="mgr-friends">
                {rows.map((row, index) => (
                    <li key={row.userId} className={`mgr-friend${row.me ? " me" : ""}`} style={{ "--order": index, "--share": `${(row.average / 20) * 100}%` }}>
                        <span className="mgr-friend-rank">{index + 1}</span>
                        <Avatar name={row.me ? (friendDisplayName(account) || account?.firstName || "Toi") : row.name} />
                        <span className="mgr-friend-name">{row.name}</span>
                        <span className={`mgr-friend-average${tone(row.average)}`}>{onScale(row.average, scale)}</span>
                        {!row.me && typeof mine === "number" && (
                            <span className={`mgr-friend-gap ${row.average > mine ? "above" : row.average < mine ? "below" : ""}`}>
                                {row.average === mine ? "=" : `${row.average > mine ? "+" : "−"}${onScale(Math.abs(row.average - mine), scale)}`}
                            </span>
                        )}
                        <span className="mgr-friend-bar" aria-hidden="true" />
                    </li>
                ))}
            </ul>
        </>
    );
}
