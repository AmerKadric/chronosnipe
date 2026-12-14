// Normalization helpers for references, brands and free text.

import type { ListingCondition, MovementType } from "@/lib/domain/types";

/** Upper-case alphanumerics only: "T137.407.11.041.00" -> "T1374071104100". */
export function compactReference(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Brand-aware canonical reference. Strips suffixes that identify the market or
 * strap packaging but not a different watch:
 *   Seiko   SRPB41J1 / SRPB41K1 / SSC813P1  -> SRPB41 / SSC813
 *   Orient  RA-AA0003R19B                   -> RAAA0003R
 * Dial, size and movement codes are part of the base reference for every brand
 * here, so different variants never collapse into the same key.
 */
export function normalizeReference(raw: string, brandSlug?: string | null): string {
  const compact = compactReference(raw);
  switch (brandSlug) {
    case "seiko": {
      const m = compact.match(/^([A-Z]{3,4}\d{2,3})[JKP]\d$/);
      return m ? m[1] : compact;
    }
    case "orient": {
      const m = compact.match(/^(R[AN][A-Z]{2}\d{4}[A-Z])\d{2}[A-Z]$/);
      return m ? m[1] : compact;
    }
    case "casio": {
      // OCW-T200S-1AJF (JDM) vs OCW-T200S-1A: the trailing JF / ER etc. is a market code.
      const m = compact.match(/^(OCW[A-Z0-9]+\d[A-Z])(JF|ER|DR|PR|ADR)$/);
      return m ? m[1] : compact;
    }
    default:
      return compact;
  }
}

/** Lower-case, accent-free, single-spaced text for keyword matching. */
export function normalizeText(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9.\-/ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const DIAL_COLORS: Record<string, string[]> = {
  Black: ["black"],
  Blue: ["blue", "navy"],
  White: ["white", "panda"],
  Silver: ["silver"],
  Green: ["green", "olive"],
  Red: ["red", "burgundy", "maroon"],
  Grey: ["grey", "gray", "anthracite", "slate"],
  Brown: ["brown", "chocolate"],
  Champagne: ["champagne", "gold dial"],
  Copper: ["copper", "salmon"],
  Yellow: ["yellow"],
  Orange: ["orange"],
};

/** Dial colours mentioned in a title (may be more than one, e.g. "black/blue bezel"). */
export function extractDialColors(text: string): string[] {
  const t = ` ${normalizeText(text)} `;
  const found: string[] = [];
  for (const [color, words] of Object.entries(DIAL_COLORS)) {
    if (words.some((w) => t.includes(` ${w} `) || t.includes(` ${w}-`) || t.includes(`-${w} `))) found.push(color);
  }
  return found;
}

/** Case sizes in millimetres mentioned in a title: "40mm", "38.4 mm". */
export function extractSizesMm(text: string): number[] {
  const out: number[] = [];
  for (const m of text.toLowerCase().matchAll(/(\d{2}(?:\.\d)?)\s?mm\b/g)) {
    const n = Number(m[1]);
    if (n >= 20 && n <= 55) out.push(n);
  }
  return out;
}

export function extractMovement(text: string): MovementType | null {
  const t = normalizeText(text);
  if (/\bspring ?drive\b/.test(t)) return "spring_drive";
  if (/\b(solar|eco-drive|eco drive|lightmaster)\b/.test(t)) return "solar";
  if (/\bkinetic\b/.test(t)) return "kinetic";
  if (/\bmeca-?quartz|mechaquartz\b/.test(t)) return "mechaquartz";
  if (/\b(automatic|self-winding|powermatic|auto)\b/.test(t)) return "automatic";
  if (/\b(hand-?wound|manual wind|manual-wind|hand wind)\b/.test(t)) return "manual";
  if (/\bquartz\b/.test(t)) return "quartz";
  return null;
}

/** Best-effort condition from free text; "unknown" when nothing is stated. */
export function classifyCondition(text: string): ListingCondition {
  const t = normalizeText(text);
  if (/\b(unworn|nos|new old stock|never worn)\b/.test(t)) return "unworn";
  if (/\b(pre-?owned|used|preowned|second hand|worn)\b/.test(t)) {
    if (/\b(mint|excellent|like new|near mint)\b/.test(t)) return "pre_owned_excellent";
    if (/\b(fair|heavy wear|scratches|scratched)\b/.test(t)) return "pre_owned_fair";
    return "pre_owned_good";
  }
  if (/\b(brand new|new with tags|nwt|new in box|bnib|\bnew\b)\b/.test(t)) return "new";
  return "unknown";
}
