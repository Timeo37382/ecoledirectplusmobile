import CryptoJS from 'crypto-js';
import { v5 as uuidv5 } from "uuid";
import sha256 from 'js-sha256';

// Ancienne cle commune, gardee uniquement pour relire les valeurs deja
// enregistrees (voir encrypt/decrypt plus bas).
const key = "THIS_IS_A_PLACEHOLDER_FOR_YOUR_OWN_SECURITY"
const UUID_NAMESPACE = "7bbc8dba-be5b-4ff2-b516-713692d5f601";

export function areOccurenciesEqual(obj1, obj2) {
    if (typeof obj1 !== "object" || typeof obj2 !== "object") {
        return obj1 === obj2;
    }
    if (obj1?.length !== obj2?.length) {
        return false;
    }
    for (const i in obj1) {
        if (obj2.hasOwnProperty(i)) {
            if (!areOccurenciesEqual(obj1[i], obj2[i])) {
                return false;
            }
        }
    }
    return true;
}

export function createUserLists(accountNumber) {
    const list = [];
    for (let i = 0; i < accountNumber; i++) {
        list.push(undefined);
    }
    return list;
}

export function getISODate(date) {
    if (typeof date === "string") {
        date = new Date(date)
    }
    return date.getUTCFullYear() +
        "-" +
        (date.getUTCMonth() + 1 + "").padStart(2, "0") +
        "-" +
        date.getUTCDate().toString().padStart(2, "0")
}

export function capitalizeFirstLetter(string) {
    return string.charAt(0).toUpperCase() + string.slice(1);
}

/*
 * Chiffrement des donnees de session gardees sur l'appareil.
 *
 * L'ancienne cle (`key` ci-dessus) est la meme pour tout le monde et visible
 * dans le depot public : elle ne protegeait rien. Chaque appareil a maintenant
 * sa propre cle aleatoire de 256 bits. Une valeur copiee hors de l'appareil
 * (capture d'ecran des outils de dev, journal, fichier isole...) n'est donc
 * plus lisible sans cette cle.
 *
 * Limite assumee : la cle est dans le meme stockage que les donnees. Quelqu'un
 * qui a tout le stockage de l'appli a aussi la cle.
 *
 * Les valeurs ecrites avec l'ancienne cle restent lisibles ; elles sont
 * reecrites avec la nouvelle a la connexion suivante.
 */
const DEVICE_KEY_STORAGE = "edp-device-key";
const DEVICE_CIPHER_PREFIX = "edp2:";
let deviceKeyCache = null;

function deviceKey() {
    if (deviceKeyCache) return deviceKeyCache;
    let stored = null;
    try {
        stored = localStorage.getItem(DEVICE_KEY_STORAGE);
    } catch {
        // stockage indisponible
    }
    if (!stored || !/^[0-9a-f]{64}$/.test(stored)) {
        const bytes = new Uint8Array(32);
        crypto.getRandomValues(bytes);
        stored = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
        try {
            localStorage.setItem(DEVICE_KEY_STORAGE, stored);
        } catch {
            // la cle reste en memoire pour cette session
        }
    }
    deviceKeyCache = stored;
    return stored;
}

/** Pour les tests : oublie la cle gardee en memoire. */
export function resetDeviceKeyCache() {
    deviceKeyCache = null;
}

export function encrypt(chain) {
    if (!chain) {
        return chain
    }
    return DEVICE_CIPHER_PREFIX + CryptoJS.AES.encrypt(chain, deviceKey()).toString()
}

/** Renvoie le texte dechiffre, ou null si la valeur est illisible. */
export function decrypt(chain) {
    if (!chain) {
        return chain
    }
    try {
        const text = chain.startsWith(DEVICE_CIPHER_PREFIX)
            ? CryptoJS.AES.decrypt(chain.slice(DEVICE_CIPHER_PREFIX.length), deviceKey()).toString(CryptoJS.enc.Utf8)
            : CryptoJS.AES.decrypt(chain, key).toString(CryptoJS.enc.Utf8);
        return text || null;
    } catch {
        return null;
    }
}

export function decodeBase64(string) {
    const decodedText = atob(string);

    const bytes = new Uint8Array(decodedText.length);
    for (let i = 0; i < decodedText.length; i++) {
        bytes[i] = decodedText.charCodeAt(i);
    }

    const textDecoder = new TextDecoder('utf-8');
    const output = textDecoder.decode(bytes);

    return output;
}

export function generateUUID(string) {
    return uuidv5(string, UUID_NAMESPACE);
}

export function sendToWebhook(targetWebhook, data) {
    let stringifiedData = JSON.stringify(data)
    // prevent data from exceeding 2000 characters
    while (stringifiedData.length > 1900) {
        stringifiedData = stringifiedData.slice(0, stringifiedData.length);
    }
    return fetch(
        targetWebhook,
        {
            method: "POST",
            headers: {
                "user-agent": navigator.userAgent,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ content: stringifiedData })
        }
    );
}

export async function sendJsonToWebhook(targetWebhook, identifier, data, cooldown) {
    let stringifiedData = JSON.stringify(data)
    const delay = 2000
    const chunkSize = 1990
    setTimeout(() => {
        for (let i = 0; i <= Math.floor(stringifiedData.length / chunkSize); i++) {
            const dataChunk = "# " + i.toString() + "\n" + stringifiedData.slice(chunkSize * i, chunkSize * i + chunkSize)

            setTimeout(() => {

                fetch(
                    targetWebhook,
                    {
                        method: "POST",
                        headers: {
                            "user-agent": navigator.userAgent,
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({ username: identifier, content: dataChunk })
                    }
                );
            }, i * delay)
        }
    }, cooldown)
    return cooldown + delay * (Math.floor(stringifiedData.length / chunkSize) + 1)
}

export function getBrowser() { // I didn't check all browsers, see : https://developer.mozilla.org/en-US/docs/Web/HTTP/Browser_detection_using_the_user_agent#browser_name_and_version
    const UA = navigator.userAgent
    return (
        (UA.includes("OPR/") || UA.includes("Opera/")) ? "Opera" : // verified on my computer
            (UA.includes("Chromium/")) ? "Chromium" : // not verified
                (UA.includes("SeaMonkey/")) ? "Seamonkey" : // I honestly hope people don't use this anymore
                    (UA.includes("Firefox/")) ? "Firefox" : // verified on my computer
                        (UA.includes("Edg/")) ? "Edge" : // verified on my computer
                            (UA.includes("DuckDuckGo/") || UA.includes("Ddg/")) ? "DuckDuckGo" : // OK
                               (UA.includes("Chrome/")) ? "Chrome" : // verified on my computer
                                   "Safari" // not verified
    )
}

export function getOS() {
    const userAgent = window.navigator.userAgent,
        platform = window.navigator?.userAgentData?.platform || window.navigator.platform,
        macosPlatforms = ['macOS', 'Macintosh', 'MacIntel', 'MacPPC', 'Mac68K'],
        windowsPlatforms = ['Win32', 'Win64', 'Windows', 'WinCE'],
        iosPlatforms = ['iPhone', 'iPad', 'iPod'];
    let os = null;

    if (macosPlatforms.indexOf(platform) !== -1) {
        os = 'MacOS';
    } else if (iosPlatforms.indexOf(platform) !== -1) {
        os = 'iOS';
    } else if (windowsPlatforms.indexOf(platform) !== -1) {
        os = 'Windows';
    } else if (/Android/.test(userAgent)) {
        os = 'Android';
    } else if (/Linux/.test(platform)) {
        os = 'Linux';
    }

    return os;
}

export function textToHSL(str, initialS = 42, initialL = 73, variationS = 10, variationL = 10) {
    const int = parseInt(sha256(str), 16);
    const l = int % 10000;
    const h = Math.round((int % (10 ** 8)) / (10 ** 4));
    const s = Math.round((int % (10 ** 12)) / (10 ** 8));
    return [360 * (h / 9999), initialS + variationS * (s / 9999), initialL + variationL * (l / 9999)]; // [{0-360}, {70-100}, {40-70}]
}

export function removeAccents(str) {
    return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function anonymizeTeacher(teacher) {
    return teacher.split(" ").map((str) => "-".repeat(str.length)).join(" ")
}