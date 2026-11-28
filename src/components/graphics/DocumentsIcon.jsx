import "./graphics.css"

// Feuille avec un coin plie et des lignes : les documents.
export default function DocumentsIcon({ className = "", id = "", alt, ...props }) {
    return (
        <svg aria-label={alt} className={className} id={id} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 35 35" fill="none" {...props}>
            <path d="M19.5 7.5h-6.75A2.75 2.75 0 0 0 10 10.25v14.5a2.75 2.75 0 0 0 2.75 2.75h9.5A2.75 2.75 0 0 0 25 24.75V13z" stroke="currentColor" className="stroke-text-alt" strokeWidth="2" strokeLinejoin="round" />
            <path d="M19.5 7.5V11a2 2 0 0 0 2 2H25" stroke="currentColor" className="stroke-text-alt" strokeWidth="2" strokeLinejoin="round" />
            <path d="M14 18h7M14 22h5" stroke="currentColor" className="stroke-text-alt" strokeWidth="2" strokeLinecap="round" />
        </svg>
    )
}
