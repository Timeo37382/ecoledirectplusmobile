import { EdpDevice, isNativeApp } from "./native";

/**
 * Partage et copie qui marchent aussi dans l'appli Android : la WebView
 * n'a pas navigator.share, et navigator.clipboard y echoue parfois.
 */

/** Copie un texte. true si c'est fait. */
export async function copyText(text) {
    if (isNativeApp()) {
        try {
            await EdpDevice.copyText({ text });
            return true;
        } catch {
            // ancienne APK : solutions web ci-dessous
        }
    }
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        // presse-papiers refuse : ancienne methode
    }
    try {
        const area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        area.setSelectionRange(0, text.length);
        const done = document.execCommand("copy");
        area.remove();
        return done;
    } catch {
        return false;
    }
}

/**
 * Fenetre de partage du telephone (WhatsApp, SMS...).
 * "shared" | "cancelled" | "copied" (pas de partage : lien copie) | "failed".
 */
export async function shareText({ title, text, url }) {
    const full = [text, url].filter(Boolean).join("\n");
    if (isNativeApp()) {
        try {
            await EdpDevice.shareText({ title, text: full });
            return "shared";
        } catch {
            // ancienne APK sans partage natif
        }
    }
    if (navigator.share) {
        try {
            await navigator.share({ title, text, url });
            return "shared";
        } catch (error) {
            if (error?.name === "AbortError") return "cancelled";
        }
    }
    return (await copyText(url || full)) ? "copied" : "failed";
}
