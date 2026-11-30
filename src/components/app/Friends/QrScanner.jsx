import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { EdpDevice, isNativeApp } from "../../../utils/native";

/**
 * Lecteur de QR code plein ecran (camera arriere).
 * - BarcodeDetector quand le navigateur l'a (Chrome / Android, l'APK) ;
 * - sinon jsQR (iPhone), charge seulement a l'ouverture du lecteur.
 * onResult(texte) au premier QR lu, puis le lecteur se ferme.
 */
export default function QrScanner({ onResult, onClose }) {
    const videoRef = useRef(null);
    const canvasRef = useRef(null);
    const [error, setError] = useState("");
    // Lecture bloquee sans toucher (certaines WebView Android, ancienne APK) :
    // un bouton "Activer la camera" relance la video.
    const [needsTap, setNeedsTap] = useState(false);
    // Etat de la camera affiche en petit (pour comprendre un ecran noir).
    const [status, setStatus] = useState("Ouverture de la caméra…");
    const [denied, setDenied] = useState(false);
    const [retryKey, setRetryKey] = useState(0);

    // Secours : une photo du QR prise avec l'appareil photo du telephone.
    async function decodePhoto(file) {
        if (!file) return;
        setStatus("Lecture de la photo…");
        try {
            const bitmap = await createImageBitmap(file);
            let text = null;
            if ("BarcodeDetector" in window) {
                text = (await new window.BarcodeDetector({ formats: ["qr_code"] }).detect(bitmap))[0]?.rawValue ?? null;
            }
            if (!text) {
                const { default: jsQR } = await import("jsqr");
                const canvas = canvasRef.current;
                const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
                canvas.width = Math.round(bitmap.width * scale);
                canvas.height = Math.round(bitmap.height * scale);
                const context = canvas.getContext("2d", { willReadFrequently: true });
                context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
                const image = context.getImageData(0, 0, canvas.width, canvas.height);
                text = jsQR(image.data, image.width, image.height)?.data ?? null;
            }
            if (text) {
                onResult(text);
            } else {
                setStatus("Aucun QR code trouvé sur la photo, réessaie de plus près.");
            }
        } catch {
            setStatus("Impossible de lire cette photo.");
        }
    }

    useEffect(() => {
        let stream = null;
        let stopped = false;
        let frame = 0;
        const stopFns = [];

        const stop = () => {
            stopped = true;
            stopFns.forEach((fn) => fn());
            cancelAnimationFrame(frame);
            stream?.getTracks().forEach((track) => track.stop());
        };

        (async () => {
            let androidGranted = false;
            try {
                if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
                // APK : l'autorisation Android d'abord (fenetre du systeme).
                if (isNativeApp() && typeof EdpDevice.requestCamera === "function") {
                    setStatus("Autorisation de l'appareil photo…");
                    const permission = await EdpDevice.requestCamera().catch(() => null);
                    if (permission && !permission.granted) {
                        const denied = new Error("denied");
                        denied.name = "NotAllowedError";
                        throw denied;
                    }
                    if (permission?.granted) androidGranted = true;
                }
                setStatus("Ouverture de la caméra…");
                const openCamera = (videoConstraints, timeoutMs = 8000) => Promise.race([
                    navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false }),
                    new Promise((_, reject) => setTimeout(() => {
                        const timeout = new Error("timeout");
                        timeout.name = "TimeoutError";
                        reject(timeout);
                    }, timeoutMs)),
                ]);
                try {
                    stream = await openCamera({ facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } });
                } catch (firstError) {
                    if (stopped || firstError?.name === "NotAllowedError") throw firstError;
                    setStatus("Nouvelle tentative caméra…");
                    stream = await openCamera(true);
                }
                if (stopped) return stop();
                const video = videoRef.current;
                video.muted = true;
                video.setAttribute("playsinline", "true");
                video.setAttribute("muted", "true");
                video.srcObject = stream;
                try {
                    await video.play();
                } catch {
                    setNeedsTap(true);
                }
                const track = stream.getVideoTracks()[0];
                const report = () => {
                    if (stopped) return;
                    setStatus(`Caméra : ${track?.readyState ?? "?"}${track?.muted ? " (muette)" : ""} · image ${video.videoWidth}×${video.videoHeight} · ${video.paused ? "en pause" : "en lecture"}`);
                };
                report();
                const reportTimer = setInterval(report, 1000);
                stopFns.push(() => clearInterval(reportTimer));

                let detect;
                if ("BarcodeDetector" in window) {
                    const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
                    detect = async () => (await detector.detect(video))[0]?.rawValue ?? null;
                } else {
                    const { default: jsQR } = await import("jsqr");
                    const canvas = canvasRef.current;
                    const context = canvas.getContext("2d", { willReadFrequently: true });
                    detect = async () => {
                        const width = video.videoWidth;
                        const height = video.videoHeight;
                        if (!width || !height) return null;
                        // Image reduite : decodage rapide sur telephone.
                        const scale = Math.min(1, 640 / Math.max(width, height));
                        canvas.width = Math.round(width * scale);
                        canvas.height = Math.round(height * scale);
                        context.drawImage(video, 0, 0, canvas.width, canvas.height);
                        const image = context.getImageData(0, 0, canvas.width, canvas.height);
                        return jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" })?.data ?? null;
                    };
                }

                const loop = async () => {
                    if (stopped) return;
                    try {
                        const text = await detect();
                        if (text) {
                            if (navigator.vibrate) navigator.vibrate(40);
                            stop();
                            onResult(text);
                            return;
                        }
                    } catch {
                        // image pas encore prete : on continue
                    }
                    frame = requestAnimationFrame(loop);
                };
                loop();
            } catch (failure) {
                const details = [failure?.name, failure?.message].filter(Boolean).join(" : ");
                setStatus(details);
                const isPermissionError = failure?.name === "NotAllowedError";
                setError(isPermissionError && !androidGranted
                    ? "Autorise l'appareil photo pour EDP Mobile, ou prends une photo du QR code."
                    : failure?.name === "TimeoutError"
                        ? "La caméra ne répond pas : prends plutôt une photo du QR code."
                        : "Impossible d'ouvrir l'appareil photo ici : prends plutôt une photo du QR code.");
                setDenied(isPermissionError && !androidGranted);
            }
        })();

        return stop;
    }, [retryKey]);

    return createPortal(
        <div className="fr-scanner" role="dialog" aria-modal="true" aria-label="Scanner un QR code">
            {/* poster transparent : pas de gros bouton "lecture" gris avant l'image */}
            <video ref={videoRef} className="fr-scanner-video" muted playsInline autoPlay poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" />
            <canvas ref={canvasRef} hidden />
            <div className="fr-scanner-frame" aria-hidden="true" />
            {needsTap && !error && (
                <button
                    type="button"
                    className="fr-scanner-start"
                    onClick={() => videoRef.current?.play().then(() => setNeedsTap(false)).catch(() => {})}
                >
                    Activer la caméra
                </button>
            )}
            <p className="fr-scanner-hint">{error || "Vise le QR code de ton ami"}</p>
            {denied && isNativeApp() && (
                <button type="button" className="fr-scanner-start" onClick={() => EdpDevice.openAppSettings().catch(() => {})}>
                    Autoriser dans les réglages
                </button>
            )}
            {error && !denied && (
                <button
                    type="button"
                    className="fr-scanner-start"
                    onClick={() => { setError(""); setStatus("Ouverture de la caméra…"); setRetryKey((k) => k + 1); }}
                >
                    Réessayer
                </button>
            )}
            <label className="fr-scanner-photo">
                <input type="file" accept="image/*" capture="environment" hidden onChange={(event) => decodePhoto(event.target.files?.[0])} />
                Ou prendre une photo du QR code
            </label>
            <p className="fr-scanner-status">{status}</p>
            <button type="button" className="fr-scanner-close" onClick={onClose} aria-label="Fermer le lecteur">✕</button>
        </div>,
        document.body,
    );
}
