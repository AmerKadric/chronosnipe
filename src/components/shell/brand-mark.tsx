import Link from "next/link";

export function BrandMark() {
  return (
    <Link href="/" className="flex items-center gap-2.5 rounded-sm focus-visible:outline-2 focus-visible:outline-ring" aria-label="ChronoSniper home">
      <svg viewBox="0 0 32 32" className="size-7 text-gold" aria-hidden>
        <circle cx="16" cy="16" r="13.25" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="16" cy="16" r="9" fill="none" stroke="currentColor" strokeWidth="0.6" opacity="0.5" />
        <path d="M16 4v3.5M16 24.5V28M4 16h3.5M24.5 16H28" stroke="currentColor" strokeWidth="1.2" />
        <path d="M16 16l5.5-6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        <circle cx="16" cy="16" r="1.4" fill="currentColor" />
      </svg>
      <span className="font-serif text-[1.15rem] tracking-tight">
        Chrono<span className="italic text-gold">Sniper</span>
      </span>
    </Link>
  );
}
