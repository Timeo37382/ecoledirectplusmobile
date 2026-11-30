/**
 * iPhone / iPad : un toucher net doit toujours produire un clic.
 *
 * Sur iOS (surtout en appli sur l'ecran d'accueil), Safari "avale" parfois le
 * clic qui suit un toucher : l'element s'eclaircit (etat survole), mais rien ne
 * s'ouvre, et il faut toucher une deuxieme fois (barre d'onglets, mails...).
 *
 * Ici : si un toucher bref, sans glisser, n'est suivi d'aucun clic, on declenche
 * nous-memes le clic sur l'element cliquable touche. Si le vrai clic arrive
 * quand meme apres, il est ignore (pas de double action). Le reste du temps,
 * Safari fait son travail et ce code ne fait rien.
 */

const CLICKABLE = "a[href], button, [role='button'], [role='tab'], [role='link'], label, summary, [onclick]";
const MAX_MOVE_PX = 10;
const MAX_PRESS_MS = 700;
const CLICK_WAIT_MS = 350;

function isAppleTouchDevice() {
    const ua = navigator.userAgent;
    return /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function installIosTapFix() {
    if (typeof window === "undefined" || !isAppleTouchDevice()) return;

    let press = null; // { target, x, y, at }
    let pending = null; // { element, timer }
    let synthetic = null; // { element, at } : clic declenche par nous

    const clickableFrom = (node) => {
        const element = node?.closest?.(CLICKABLE);
        if (!element || element.closest("input, textarea, select, [contenteditable='true']")) return null;
        if (element.matches(":disabled, [aria-disabled='true']")) return null;
        return element;
    };

    document.addEventListener("pointerdown", (event) => {
        if (event.pointerType !== "touch" || !event.isPrimary) return;
        press = { target: event.target, x: event.clientX, y: event.clientY, at: Date.now() };
    }, { capture: true, passive: true });

    document.addEventListener("pointercancel", () => { press = null; }, { capture: true, passive: true });

    document.addEventListener("pointerup", (event) => {
        if (event.pointerType !== "touch" || !press) return;
        const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y);
        const duration = Date.now() - press.at;
        const element = clickableFrom(press.target);
        press = null;
        if (!element || moved > MAX_MOVE_PX || duration > MAX_PRESS_MS) return;
        if (pending) clearTimeout(pending.timer);
        pending = {
            element,
            timer: setTimeout(() => {
                pending = null;
                if (!element.isConnected) return;
                synthetic = { element, at: Date.now() };
                element.click();
            }, CLICK_WAIT_MS),
        };
    }, { capture: true, passive: true });

    document.addEventListener("click", (event) => {
        // Vrai clic arrive a temps : rien a faire.
        if (pending && (pending.element === event.target || pending.element.contains(event.target))) {
            clearTimeout(pending.timer);
            pending = null;
            return;
        }
        // Vrai clic arrive APRES le notre : on l'ignore (pas de double action).
        if (synthetic && event.isTrusted && Date.now() - synthetic.at < 800
            && (synthetic.element === event.target || synthetic.element.contains(event.target))) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    }, { capture: true });
}
