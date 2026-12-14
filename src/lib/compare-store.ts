// Client-side compare tray (up to four watch slugs), persisted in localStorage
// and mirrored in the /compare URL so comparisons are shareable.

export const COMPARE_KEY = "chronosniper:compare";
export const COMPARE_MAX = 4;

export function readCompare(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const v = JSON.parse(localStorage.getItem(COMPARE_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((s) => typeof s === "string").slice(0, COMPARE_MAX) : [];
  } catch {
    return [];
  }
}

export function writeCompare(slugs: string[]) {
  localStorage.setItem(COMPARE_KEY, JSON.stringify([...new Set(slugs)].slice(0, COMPARE_MAX)));
}

export function addToCompare(slug: string) {
  const cur = readCompare().filter((s) => s !== slug);
  // Newest replaces the oldest when the tray is full.
  writeCompare([...cur, slug].slice(-COMPARE_MAX));
}
