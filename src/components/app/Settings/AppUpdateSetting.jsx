import { useEffect, useState } from "react";

import { EdpDevice, isNativeApp } from "../../../utils/native";
import Button from "../../generic/UserInputs/Button";

/**
 * Appli Android (APK) : version installee et "Rechercher une mise a jour"
 * (la fenetre AppUpdatePrompt s'ouvre s'il y en a une).
 */
export default function AppUpdateSetting() {
    const [version, setVersion] = useState("");
    const [state, setState] = useState("");

    useEffect(() => {
        if (!isNativeApp()) return undefined;
        EdpDevice.appVersion().then((info) => setVersion(info.versionName)).catch(() => {});
        const onResult = (event) => setState(event.detail ? `Version ${event.detail.latest.version} disponible` : "À jour ✓");
        window.addEventListener("edp-app-update-result", onResult);
        return () => window.removeEventListener("edp-app-update-result", onResult);
    }, []);

    if (!isNativeApp()) return null;

    return (
        <section className="settings-section" id="app-settings">
            <h2 className="heading">Application</h2>
            <div className="setting" id="app-update">
            <div className="setting-label">
                <span>Appli EDP Mobile {version && `(${version})`}</span>
                {state && <span className="notification-check-state">{state}</span>}
            </div>
            <Button onClick={() => { setState("Recherche…"); window.dispatchEvent(new Event("edp-check-app-update")); }}>Mettre à jour</Button>
            </div>
        </section>
    );
}
