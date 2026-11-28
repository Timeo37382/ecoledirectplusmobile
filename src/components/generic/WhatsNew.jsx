import InfoPopUp from "./PopUps/InfoPopUp";

// Version de la liste des nouveautés — à incrémenter à chaque nouvelle liste
export const WHATS_NEW_VERSION = "1.0.0-mobile";

const features = [
    {
        title: "Paramètres repensés",
        description: "L'interface des paramètres a été améliorée pour être plus claire et agréable à utiliser.",
    },
    {
        title: "Badge scannable",
        description: "Un badge scannable a été ajouté à votre profil.",
    },
    {
        title: "Vie scolaire",
        description: "Retrouvez votre vie scolaire détaillée dans le menu de votre profil (touchez votre photo en haut).",
    },
    {
        title: "Documents",
        description: "Vos documents ont leur propre page, dans le menu de votre profil (touchez votre photo en haut).",
    },
    {
        title: "Cahier de texte repensé",
        description: "Le cahier de texte a été entièrement refondu : contenu masqué par défaut, pop-up pour les contrôles et les devoirs.",
    },
    {
        title: "Notifications vie scolaire & documents",
        description: "Recevez des notifications pour les nouveaux événements de vie scolaire et les nouveaux documents.",
    },
];

export default function WhatsNew({ onClose }) {
    return (
        <InfoPopUp
            type="info"
            header="Nouveautés de l'app"
            subHeader="Ecole Directe Plus Mobile"
            contentTitle="Quoi de nouveau :"
            onClose={onClose}
        >
            <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "12px", marginTop: "8px" }}>
                {features.map((f, i) => (
                    <li key={i} style={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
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
