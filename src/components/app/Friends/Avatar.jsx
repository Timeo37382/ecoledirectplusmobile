import { initials } from "../../../utils/friends";

/** Couleur stable par prenom (meme ami = meme couleur partout). */
function avatarHue(name) {
    let hash = 0;
    for (const char of String(name ?? "")) hash = (hash * 31 + char.charCodeAt(0)) | 0;
    return Math.abs(hash) % 360;
}

export function Avatar({ name }) {
    return <span className="fr-avatar" style={{ "--avatar-hue": avatarHue(name) }} aria-hidden="true">{initials(name)}</span>;
}
