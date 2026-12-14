// Rights-clean watch illustration generated from catalog attributes (dial
// colour, movement). Used until licensed product photography is attached via
// watches.image_url. Clearly an illustration, never presented as a photo.

const DIAL: Record<string, [string, string]> = {
  Blue: ["#1f3a63", "#0f1f38"],
  Black: ["#202124", "#0c0c0d"],
  White: ["#efece4", "#d8d3c7"],
  Silver: ["#d9d9d6", "#a9aaa6"],
  Green: ["#20463a", "#0f2620"],
  Red: ["#6e1f22", "#3c0f12"],
  Grey: ["#55575a", "#2d2e30"],
  Brown: ["#4a3324", "#271a11"],
  Champagne: ["#d8c79e", "#a99665"],
  Copper: ["#9b5b3a", "#5f341e"],
};

export function WatchFace({ dialColor, chrono = false, label, className }: { dialColor: string | null; chrono?: boolean; label: string; className?: string }) {
  const [c1, c2] = DIAL[dialColor ?? ""] ?? ["#3a3a3c", "#1c1c1d"];
  const light = dialColor === "White" || dialColor === "Silver" || dialColor === "Champagne";
  const ink = light ? "#1d1d1f" : "#f1ead8";
  const gid = `d-${(dialColor ?? "x").toLowerCase()}-${chrono ? "c" : "s"}`;
  return (
    <svg viewBox="0 0 200 200" role="img" aria-label={`Illustration: ${label}`} className={className}>
      <defs>
        <radialGradient id={gid} cx="40%" cy="35%" r="75%">
          <stop offset="0%" stopColor={c1} />
          <stop offset="100%" stopColor={c2} />
        </radialGradient>
        <linearGradient id="case-steel" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#d9d6cf" />
          <stop offset="50%" stopColor="#8d8a84" />
          <stop offset="100%" stopColor="#c9c5bd" />
        </linearGradient>
      </defs>
      <rect x="78" y="4" width="44" height="30" rx="4" fill="#77746e" opacity="0.55" />
      <rect x="78" y="166" width="44" height="30" rx="4" fill="#77746e" opacity="0.55" />
      <rect x="181" y="93" width="9" height="14" rx="2" fill="url(#case-steel)" />
      <circle cx="100" cy="100" r="78" fill="url(#case-steel)" />
      <circle cx="100" cy="100" r="70" fill={`url(#${gid})`} />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i * Math.PI) / 6;
        const r1 = i % 3 === 0 ? 52 : 57;
        return <line key={i} x1={100 + Math.sin(a) * r1} y1={100 - Math.cos(a) * r1} x2={100 + Math.sin(a) * 63} y2={100 - Math.cos(a) * 63} stroke={ink} strokeWidth={i % 3 === 0 ? 3.2 : 1.6} strokeLinecap="round" opacity="0.9" />;
      })}
      {chrono && (
        <g fill="none" stroke={ink} strokeWidth="1" opacity="0.55">
          <circle cx="72" cy="100" r="13" />
          <circle cx="128" cy="100" r="13" />
          <circle cx="100" cy="128" r="13" />
        </g>
      )}
      <line x1="100" y1="100" x2="100" y2="58" stroke={ink} strokeWidth="3.4" strokeLinecap="round" transform="rotate(305 100 100)" />
      <line x1="100" y1="100" x2="100" y2="44" stroke={ink} strokeWidth="2.4" strokeLinecap="round" transform="rotate(62 100 100)" />
      <line x1="100" y1="112" x2="100" y2="40" stroke="#c9a96a" strokeWidth="1" strokeLinecap="round" transform="rotate(180 100 100)" />
      <circle cx="100" cy="100" r="3" fill="#c9a96a" />
    </svg>
  );
}
