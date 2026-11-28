import InfoPopUp from "./PopUps/InfoPopUp";

// Version de la liste des nouveautés — à incrémenter à chaque nouvelle liste
export const WHATS_NEW_VERSION = "1.0.0-mobile";

const features = [
    {
        emoji: "⚙️",
        title: "Paramètres repensés",
        description: "L'interface des paramètres a été améliorée pour être plus claire et agréable à utiliser.",
    },
    {
        emoji: "🎫",
        title: "Badge scannable",
        description: "Un badge QR code scannable a été ajouté à votre profil.",
    },
    {
        emoji: "🏫",
        title: "Vie scolaire",
        description: "Un nouvel onglet \"Vie scolaire\" est disponible dans la navigation.",
    },
    {
        emoji: "📄",
        title: "Documents",
        description: "Accédez à vos documents directement depuis le nouvel onglet dédié.",
    },
    {
        emoji: "📓",
        title: "Cahier de texte repensé",
        description: "Le cahier de texte a été entièrement refondu : contenu masqué par défaut, pop-up pour les contrôles et les devoirs.",
    },
    {
        emoji: "🔔",
        title: "Notifications vie scolaire & documents",
        description: "Recevez des notifications pour les nouveaux événements de vie scolaire et les nouveaux documents.",
    },
];

export default function WhatsNew({ onClose }) {
    return (
        <InfoPopUp
            type="info"
            header="Nouveautés de l'app 🎉"
            subHeader="Ecole Directe Plus Mobile"
            contentTitle="Ce qui a changé :"
            onClose={onClose}
        >
            <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "12px", marginTop: "8px" }}>
                {features.map((f, i) => (
                    <li key={i} style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                        <span style={{ fontSize: "1.4rem", lineHeight: 1.2, flexShrink: 0 }}>{f.emoji}</span>
                        <div>
                            <strong style={{ display: "block", marginBottom: "2px" }}>{f.title}</strong>
                            <span style={{ color: "rgb(var(--text-color-alt))", fontSize: "var(--font-size-14)" }}>{f.description}</span>
                        </div>
                    </li>
                ))}
            </ul>
        </InfoPopUp>
    );
}
