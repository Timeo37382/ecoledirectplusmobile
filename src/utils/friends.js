import { getSessionIdentity, SESSION_IDENTITY_HEADER } from "./api";

/**
 * Amis, cote appli (serveur : api/friends.js, route /edp-friends).
 * Cle de session amis gardee par compte EcoleDirecte sur l'appareil.
 */

const ENDPOINT = "/edp-friends";
const sessionKey = (accountId) => `edp-friends-session-${accountId}`;
const closedKey = (accountId) => `edp-friends-closed-${accountId}`;

/** "Prénom N." : seul nom jamais affiche a ses amis. */
export function friendDisplayName(account) {
    const first = String(account?.firstName ?? "").trim().split(/\s+/)[0] ?? "";
    const firstName = first ? first.charAt(0).toUpperCase() + first.slice(1).toLowerCase() : "";
    const initial = String(account?.lastName ?? "").trim().charAt(0).toUpperCase();
    return firstName && initial ? `${firstName} ${initial}.` : "";
}

/** Ce compte a-t-il deja ouvert les Amis sur cet appareil ? */
export function hasFriendsSession(accountId) {
    return !!localStorage.getItem(sessionKey(accountId));
}

/** Profil supprime (ou session expiree) : jamais recree sans un appui de l'utilisateur. */
export function isFriendsClosed(accountId) {
    return !!localStorage.getItem(closedKey(accountId));
}

export function reopenFriends(accountId) {
    localStorage.removeItem(closedKey(accountId));
}

/** Plus de profil : on oublie tout ce qui le concerne sur cet appareil. */
function forgetFriends(accountId) {
    for (const key of Object.keys(localStorage)) {
        if (key.startsWith(`edp-friends-pub-${accountId}-`)) localStorage.removeItem(key);
    }
    for (const key of [sessionKey(accountId), `edp-friends-share-${accountId}`, `edp-friends-device-${accountId}`, `edp-duels-report-${accountId}`]) {
        localStorage.removeItem(key);
    }
    localStorage.setItem(closedKey(accountId), "1");
}

export function formatFriendCode(code) {
    return code ? `${code.slice(0, 4)}-${code.slice(4)}` : "";
}

export function inviteLink(code) {
    return `${window.location.origin}/app/friends?ami=${code}`;
}

export function initials(name) {
    return String(name ?? "?").split(/\s+/).map((part) => part.charAt(0)).join("").slice(0, 2).toUpperCase();
}

class FriendsError extends Error {
    constructor(message, status) {
        super(message);
        this.status = status;
    }
}

async function call(action, { method = "POST", body, headers = {} } = {}) {
    const response = await fetch(`${ENDPOINT}?action=${action}`, {
        method,
        headers: { "Content-Type": "application/json", ...headers },
        body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
        cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.code !== 200) {
        throw new FriendsError(data.message || "Le serveur des amis ne répond pas.", response.status);
    }
    return { data, response };
}

/**
 * Client lie a un compte. `session` : { token, token2fa, setToken } pour
 * prouver le compte au premier usage (ou si la cle amis a expire).
 */
export function friendsClient(account, session) {
    const storageKey = sessionKey(account.id);
    const secret = () => localStorage.getItem(storageKey);

    async function register() {
        const { data, response } = await call("register", {
            headers: {
                "X-Token": session.token ?? "",
                "2FA-Token": session.token2fa ?? "",
                [SESSION_IDENTITY_HEADER]: getSessionIdentity(),
            },
            body: { accountId: String(account.id), displayName: friendDisplayName(account) },
        });
        const newToken = data.token || response.headers.get("x-token");
        if (newToken) session.setToken?.(newToken);
        localStorage.setItem(storageKey, data.session);
        return data;
    }

    async function authed(action, options = {}) {
        if (!secret()) {
            if (isFriendsClosed(account.id)) throw new FriendsError("Tu n'as plus de profil Amis.", 401);
            await register();
        }
        try {
            return (await call(action, { ...options, headers: { "x-edp-friends": secret() } })).data;
        } catch (error) {
            if (error.status !== 401) throw error;
            // Supprime depuis un autre appareil (ou cle expiree) : ne pas recreer
            // le profil tout seul, l'onglet Amis le propose.
            forgetFriends(account.id);
            throw error;
        }
    }

    return {
        me: () => authed("me", { method: "GET" }),
        request: (code) => authed("request", { body: { code } }),
        respond: (userId, accept) => authed("respond", { body: { userId, accept } }),
        remove: (userId) => authed("remove", { body: { userId } }),
        settings: (share) => authed("settings", { body: { share } }),
        newCode: () => authed("new-code"),
        publish: (parts) => authed("publish", { body: parts }),
        device: (endpoint) => authed("device", { body: { endpoint } }),
        duels: () => authed("duels", { method: "GET" }),
        friendsGrades: () => authed("friends-grades", { method: "GET" }),
        duelCreate: (duel) => authed("duel-create", { body: duel }),
        duelTests: (friends, mine) => authed("duel-tests", { body: { friends, ...(mine ? { mine } : {}) } }),
        duelRespond: (id, accept, estimate) => authed("duel-respond", { body: { id, accept, estimate } }),
        duelReport: (id, grade) => authed("duel-report", { body: { id, grade } }),
        duelCancel: (id) => authed("duel-cancel", { body: { id } }),
        friend: (userId) => authed(`friend&userId=${encodeURIComponent(userId)}`, { method: "GET" }),
        deleteProfile: async () => {
            const data = await authed("delete", { body: { accountId: String(account.id) } });
            forgetFriends(account.id);
            return data;
        },
    };
}
