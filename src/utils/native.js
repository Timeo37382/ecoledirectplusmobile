import { Capacitor, registerPlugin } from "@capacitor/core";

/**
 * Appli Android (APK Capacitor, voir android/ et capacitor.config.json).
 * L'APK affiche le site normal ; ce module donne acces aux quelques fonctions
 * natives qu'une page web ne peut pas avoir.
 */

export function isNativeApp() {
    try {
        return Capacitor.isNativePlatform();
    } catch {
        return false;
    }
}

/** Raccourcis vers les reglages du telephone (android/.../EdpDevicePlugin.java). */
export const EdpDevice = registerPlugin("EdpDevice");

/**
 * { manufacturer, brand, model, sdk, notificationsEnabled,
 *   ignoringBatteryOptimizations, hasAutostartScreen } ou null hors APK.
 */
export async function nativeDeviceInfo() {
    if (!isNativeApp()) return null;
    try {
        return await EdpDevice.info();
    } catch {
        return null;
    }
}

/** Marque au format du guide des notifications (utils/deviceGuide.jsx). */
export function brandFromNativeInfo(info) {
    const value = `${info?.manufacturer ?? ""} ${info?.brand ?? ""}`.toLowerCase();
    if (/xiaomi|redmi|poco/.test(value)) return "xiaomi";
    if (/samsung/.test(value)) return "samsung";
    if (/huawei|honor/.test(value)) return "huawei";
    if (/oppo|realme|oneplus/.test(value)) return "oppo";
    if (/vivo|iqoo/.test(value)) return "vivo";
    return "android";
}
