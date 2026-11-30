import "./graphics.css"

// Deux personnes : les amis.
export default function FriendsIcon({ className = "", id = "", alt, ...props }) {
    return (
        <svg aria-label={alt} className={className} id={id} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 35 35" fill="none" {...props}>
            <circle cx="13.5" cy="12.5" r="4" stroke="currentColor" className="stroke-text-alt" strokeWidth="2" />
            <path d="M6 26c0-4 3.4-6.5 7.5-6.5S21 22 21 26" stroke="currentColor" className="stroke-text-alt" strokeWidth="2" strokeLinecap="round" />
            <circle cx="23" cy="13.5" r="3.2" stroke="currentColor" className="stroke-text-alt" strokeWidth="2" />
            <path d="M23.5 20.2c3.2.3 5.5 2.5 5.5 5.8" stroke="currentColor" className="stroke-text-alt" strokeWidth="2" strokeLinecap="round" />
        </svg>
    )
}
