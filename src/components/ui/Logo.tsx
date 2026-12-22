interface LogoProps {
  className?: string;
  showWordmark?: boolean;
  dark?: boolean;
  logoUrl?: string | null;
}

export function Logo({ className = '', showWordmark = true, dark = false, logoUrl = null }: LogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      {logoUrl ? (
        <img
          src={logoUrl}
          alt="School logo"
          referrerPolicy="no-referrer"
          className="h-8 w-8 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
        />
      ) : (
        <svg
          width="32"
          height="32"
          viewBox="0 0 36 36"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <rect width="36" height="36" rx="9" fill={dark ? '#1d4ed8' : '#0b1933'} />
          <path d="M9 14.5L18 9.5L27 14.5L18 19.5L9 14.5Z" fill="#ffffff" />
          <path d="M12.5 18.2V23.2C12.5 24.4 15 26 18 26C21 26 23.5 24.4 23.5 23.2V18.2L18 21.2L12.5 18.2Z" fill="#93c5fd" />
          <rect x="26" y="14.8" width="2.2" height="8.2" rx="1.1" fill="#14b8a6" />
        </svg>
      )}
      {showWordmark && (
        <span
          className={`font-display text-lg font-extrabold tracking-tight ${
            dark ? 'text-white' : 'text-[#0b1933] dark:text-white'
          }`}
        >
          SCHOOLDESK
        </span>
      )}
    </span>
  );
}
