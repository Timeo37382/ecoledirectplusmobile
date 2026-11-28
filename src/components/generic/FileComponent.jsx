import { useState } from "react"

import "./FileComponent.css"
import DefaultFileIcon from "../graphics/file/DefaultFileIcon";

/**
 * Fichier telechargeable (documents, pieces jointes...).
 *
 * Avant : appui long d'une seconde a la souris (mousedown -> 1 s ->
 * telechargement, annule au mouseup). Sur telephone, un toucher envoie
 * mousedown et mouseup au meme instant : le telechargement etait annule a
 * chaque fois. Desormais un simple toucher / clic suffit ; la barre se
 * remplit pendant la recuperation du fichier.
 */
export default function FileComponent({ file, className = "", ...props }) {
    // "idle" | "loading" | "done"
    const [state, setState] = useState("idle");

    const download = async () => {
        if (state === "loading") return;
        setState("loading");
        const ok = await file.download();
        setState(ok ? "done" : "idle");
        if (ok) setTimeout(() => setState("idle"), 900);
    };

    const onKeyDown = (event) => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            download();
        }
    };

    const stateClass = state === "loading" ? " clicked" : state === "done" ? " filled" : "";

    return <div
        className={`file-component${stateClass} ${className}`.trim()}
        role="button"
        tabIndex={0}
        aria-busy={state === "loading"}
        aria-label={`Télécharger ${file.name}.${file.extension}`}
        onClick={download}
        onKeyDown={onKeyDown}
        {...props}
    >
        <DefaultFileIcon extension={file.extension} className="file-icon"/>
        <span className="file-name" >{file.name}.{file.extension}</span>
    </div>
}
