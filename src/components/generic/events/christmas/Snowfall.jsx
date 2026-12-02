import { useState } from "react";

import "./Snowfall.css";

// Agrandissement du decor dans Chrome (zoom de Snowfall.css).
const ZOOM = 1.25;
const BLUR_STEPS = 10;
const canPrepare = "filter" in CanvasRenderingContext2D.prototype;

/**
 * Flocon flou dessine une seule fois dans une image. Un "filter: blur" sur
 * chaque flocon en mouvement etait recalcule a chaque image par la carte
 * graphique : tres lent sur Android. Le rendu est le meme.
 */
function prepareFlake(blur) {
    const fontSize = Math.max(8, window.innerWidth * .04);
    const pad = Math.ceil(blur * 3) + 2;
    const ratio = Math.min(window.devicePixelRatio || 1, 2) * ZOOM;
    const side = fontSize * 1.4 + pad * 2;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.ceil(side * ratio);
    const context = canvas.getContext("2d");
    context.scale(ratio, ratio);
    context.filter = `blur(${blur * ratio}px)`;
    context.font = `${fontSize}px ${getComputedStyle(document.body).fontFamily}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = "white";
    context.fillText("\u2744", side / 2, side / 2);
    return { image: `url(${canvas.toDataURL()})`, size: `${side / fontSize}em` };
}

function generateSnowfall() {
    const flakes = canPrepare ? Array.from({ length: BLUR_STEPS }, (_, step) => prepareFlake(.1 + 5 * step / (BLUR_STEPS - 1))) : null;
    return Array.from({ length: 50 }, () => {
        const blur = Math.random() * 5 + 0.1;
        return {
            flake: flakes?.[Math.round((blur - .1) / 5 * (BLUR_STEPS - 1))],
            style: {
                "fontSize": `${Math.random() * 1 + 3}vw`,
                "left": `${Math.random() * 100}vw`,
                "filter": flakes ? undefined : `blur(${blur}px)`,
                "opacity": `${Math.random() * 0.5 + 0.3}`,
                "animationDuration": `${Math.random() * 5 + 5}s`,
                "animationDelay": `${Math.random() * 10}s`,
                "--left-ini": `${Math.random() * 20 - 10}vw`,
                "--left-end": `${Math.random() * 20 - 10}vw`,
            },
        };
    });
}

export default function Snowfall({ ...props }) {
    const [snowfall] = useState(generateSnowfall);

    return <div className="initial-snow" {...props} >
        {snowfall.map(({ flake, style }, index) => <div
            key={index}
            className="snow"
            style={style}
        >{flake ? <div className="snow-image" style={{ width: flake.size, height: flake.size, backgroundImage: flake.image }} /> : "\u2744"}</div>)}
    </div>
};
