import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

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

    useEffect(() => {
        let stream = null;
        let stopped = false;
        let frame = 0;

        const stop = () => {
            stopped = true;
            cancelAnimationFrame(frame);
            stream?.getTracks().forEach((track) => track.stop());
        };

        (async () => {
            try {
                if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
                stream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
                    audio: false,
                });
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
                setError(failure?.name === "NotAllowedError"
                    ? "Autorise l'appareil photo pour scanner un QR code."
                    : "Impossible d'ouvrir l'appareil photo sur cet appareil.");
            }
        })();

        return stop;
    }, []);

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
            <button type="button" className="fr-scanner-close" onClick={onClose} aria-label="Fermer le lecteur">✕</button>
        </div>,
        document.body,
    );
}
