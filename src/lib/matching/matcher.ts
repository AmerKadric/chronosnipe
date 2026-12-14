// Watch matching engine.
//
// The manufacturer reference is the primary key. Everything else (model text,
// dial colour, size, movement) can only lower confidence or flag a conflict;
// it never merges two references. Accessories and non-watch items are excluded
// before any matching happens.

import type { MovementType } from "@/lib/domain/types";
import {
  compactReference,
  extractDialColors,
  extractMovement,
  extractSizesMm,
  normalizeReference,
  normalizeText,
} from "./normalize";

export interface MatchableWatch {
  id: string;
  brandSlug: string;
  brandName: string;
  brandAliases: string[];
  model: string;
  collection: string;
  reference: string;
  dialColor: string | null;
  caseDiameterMm: number | null;
  movementType: MovementType | null;
}

export interface RawListingInput {
  title: string;
  brand?: string | null;
  reference?: string | null;
  /** Free text such as item specifics; used only for conflict detection. */
  details?: string | null;
}

export type MatchDecision = "matched" | "review" | "unmatched" | "excluded";

export interface MatchResult {
  decision: MatchDecision;
  watchId: string | null;
  confidence: number;
  reasons: string[];
  exclusionReason?: string;
  extractedReference: string | null;
  brandSlug: string | null;
}

export const AUTO_MATCH_THRESHOLD = 0.85;
export const REVIEW_THRESHOLD = 0.5;

// Phrases that mark a listing as something other than a complete watch.
const EXCLUSION_PATTERNS: Array<[RegExp, string]> = [
  [/\b(replica|fake|homage|aaa quality|super clone|1:1)\b/, "Counterfeit or homage"],
  [/\bfor parts\b|\bparts only\b|\bnot working\b|\bneeds repair\b|\bfor repair\b/, "Parts or non-working"],
  [/\b(empty )?box only\b|\bempty box\b|\bpresentation box\b|\bbox and papers only\b|\bpapers only\b/, "Box or papers only"],
  [/\b(strap|band|bracelet|nato|deployant|buckle|clasp) only\b/, "Strap or bracelet only"],
  [/\b(replacement|aftermarket|compatible with|fits)\b.{0,40}\b(strap|band|bracelet|bezel|crystal|insert|crown|links?)\b/, "Accessory or replacement part"],
  [/^(\d{2}mm )?(leather|rubber|silicone|nato|steel|mesh|canvas) (watch )?(strap|band)\b/, "Strap or bracelet only"],
  [/\b(spring bars?|end links?|extra links?|bezel insert|case back|caseback only|dial only|movement only|hands only)\b/, "Watch part"],
  [/\b(watch winder|winder|watch roll|watch case|display case|travel case|screen protector)\b/, "Watch accessory"],
  [/\b(manual|booklet|warranty card) only\b/, "Documentation only"],
  [/\blot of\b|\bbundle of \d+\b|\b\d+ watches\b/, "Multi-watch lot"],
];

export function exclusionReason(text: string): string | null {
  const t = normalizeText(text);
  for (const [re, reason] of EXCLUSION_PATTERNS) if (re.test(t)) return reason;
  return null;
}

/** Find the brand mentioned in a listing, longest alias first ("Grand Seiko" before "Seiko"). */
export function detectBrand(
  input: RawListingInput,
  brands: Array<{ slug: string; name: string; aliases: string[] }>,
): string | null {
  const candidates = brands
    .flatMap((b) => [b.name, ...b.aliases].map((alias) => ({ slug: b.slug, alias: normalizeText(alias) })))
    .sort((a, b) => b.alias.length - a.alias.length);
  const sources = [input.brand, input.title].filter(Boolean).map((s) => ` ${normalizeText(s as string)} `);
  for (const src of sources) {
    for (const c of candidates) if (src.includes(` ${c.alias} `)) return c.slug;
  }
  return null;
}

/** Tokens that look like references: contain a digit, 5+ compact chars. */
export function referenceCandidates(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.toUpperCase().matchAll(/[A-Z0-9][A-Z0-9.\-/]{3,}[A-Z0-9]/g)) {
    const token = m[0];
    const compact = compactReference(token);
    if (compact.length >= 5 && /\d/.test(compact) && /[A-Z]|\d{6,}/.test(compact)) out.add(token);
  }
  return [...out];
}

export function matchListing(
  input: RawListingInput,
  catalog: MatchableWatch[],
  brands: Array<{ slug: string; name: string; aliases: string[] }>,
): MatchResult {
  const fullText = [input.title, input.details].filter(Boolean).join(" ");
  const excluded = exclusionReason(fullText);
  const brandSlug = detectBrand(input, brands);
  if (excluded) {
    return { decision: "excluded", watchId: null, confidence: 0, reasons: [excluded], exclusionReason: excluded, extractedReference: null, brandSlug };
  }

  const reasons: string[] = [];
  const pool = brandSlug ? catalog.filter((w) => w.brandSlug === brandSlug) : catalog;
  if (!brandSlug) reasons.push("Brand not identified");

  // 1. Reference match (explicit field first, then tokens from the title).
  const refInputs = [input.reference, ...referenceCandidates(fullText)].filter(Boolean) as string[];
  let best: { watch: MatchableWatch; ref: string } | null = null;
  for (const raw of refInputs) {
    for (const w of pool) {
      if (normalizeReference(raw, w.brandSlug) === normalizeReference(w.reference, w.brandSlug)) {
        best = { watch: w, ref: raw };
        break;
      }
    }
    if (best) break;
  }

  if (best) {
    let confidence = brandSlug ? 0.95 : 0.85;
    reasons.push(`Reference ${best.watch.reference} matched${input.reference ? " (structured field)" : " (title)"}`);
    confidence -= conflictPenalty(fullText, best.watch, reasons);
    confidence = clamp(confidence);
    return {
      decision: confidence >= AUTO_MATCH_THRESHOLD ? "matched" : confidence >= REVIEW_THRESHOLD ? "review" : "unmatched",
      watchId: best.watch.id,
      confidence,
      reasons,
      extractedReference: best.ref,
      brandSlug: brandSlug ?? best.watch.brandSlug,
    };
  }

  // 2. No reference: model-name similarity can at most suggest a candidate for review.
  const text = normalizeText(fullText);
  let candidate: { watch: MatchableWatch; score: number } | null = null;
  for (const w of pool) {
    const score = tokenOverlap(normalizeText(`${w.collection} ${w.model}`), text);
    if (!candidate || score > candidate.score) candidate = { watch: w, score };
  }
  if (candidate && brandSlug && candidate.score >= 0.6) {
    // Several catalog variants may share a model name; never auto-match without a reference.
    const siblings = pool.filter((w) => normalizeText(w.model) === normalizeText(candidate!.watch.model)).length;
    let confidence = 0.45 + candidate.score * 0.3 - (siblings > 1 ? 0.15 : 0);
    reasons.push(`No reference found; model name similarity ${(candidate.score * 100).toFixed(0)}%`);
    if (siblings > 1) reasons.push(`${siblings} catalog variants share this model name`);
    confidence -= conflictPenalty(fullText, candidate.watch, reasons);
    confidence = Math.min(clamp(confidence), AUTO_MATCH_THRESHOLD - 0.01);
    return {
      decision: confidence >= REVIEW_THRESHOLD ? "review" : "unmatched",
      watchId: candidate.watch.id,
      confidence,
      reasons,
      extractedReference: null,
      brandSlug,
    };
  }

  reasons.push("No catalog reference or model matched");
  return { decision: "unmatched", watchId: null, confidence: 0, reasons, extractedReference: null, brandSlug };
}

/** Penalties for attributes that contradict the catalog entry. Pushes human-readable reasons. */
function conflictPenalty(text: string, watch: MatchableWatch, reasons: string[]): number {
  let penalty = 0;
  const colors = extractDialColors(text);
  if (watch.dialColor && colors.length > 0 && !colors.includes(watch.dialColor)) {
    penalty += 0.3;
    reasons.push(`Dial colour conflict: listing mentions ${colors.join("/")}, catalog is ${watch.dialColor}`);
  }
  const sizes = extractSizesMm(text);
  if (watch.caseDiameterMm && sizes.length > 0 && !sizes.some((s) => Math.abs(s - watch.caseDiameterMm!) <= 0.6)) {
    penalty += 0.3;
    reasons.push(`Size conflict: listing mentions ${sizes.join("/")}mm, catalog is ${watch.caseDiameterMm}mm`);
  }
  const movement = extractMovement(text);
  if (watch.movementType && movement && movement !== watch.movementType) {
    penalty += 0.3;
    reasons.push(`Movement conflict: listing says ${movement}, catalog is ${watch.movementType}`);
  }
  return penalty;
}

function tokenOverlap(needle: string, haystack: string): number {
  const tokens = needle.split(" ").filter((t) => t.length > 1);
  if (tokens.length === 0) return 0;
  const hay = ` ${haystack} `;
  return tokens.filter((t) => hay.includes(` ${t} `)).length / tokens.length;
}

function clamp(n: number): number {
  return Math.max(0, Math.min(1, Math.round(n * 1000) / 1000));
}

// ---------------------------------------------------------------------------
// Duplicate detection
// ---------------------------------------------------------------------------

export interface DuplicateCandidate {
  id: string;
  retailerId: string;
  url: string;
  watchId: string | null;
  price: number;
  title: string;
}

/** Canonical URL without tracking parameters, fragments or trailing slashes. */
export function canonicalUrl(raw: string): string {
  try {
    const u = new URL(raw);
    u.hash = "";
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_|ref|campaign|affid|aff_|clickid|gclid|fbclid|mkevt|mkcid|mkrid|toolid|customid)/i.test(key)) u.searchParams.delete(key);
    }
    u.hostname = u.hostname.replace(/^www\./, "");
    return `${u.protocol}//${u.hostname}${u.pathname.replace(/\/+$/, "")}${u.search}`;
  } catch {
    return raw.trim();
  }
}

/**
 * Groups listings that describe the same offer (same canonical URL, or same
 * retailer + watch + price + near-identical title). Returns groups of ids with
 * more than one member; the first id in each group is the one to keep.
 */
export function findDuplicateGroups(listings: DuplicateCandidate[]): string[][] {
  const groups = new Map<string, string[]>();
  for (const l of listings) {
    const keys = [`url:${canonicalUrl(l.url)}`];
    if (l.watchId) keys.push(`offer:${l.retailerId}:${l.watchId}:${l.price.toFixed(2)}:${normalizeText(l.title).slice(0, 60)}`);
    const existing = keys.map((k) => groups.get(k)).find(Boolean);
    const group = existing ?? [];
    if (!group.includes(l.id)) group.push(l.id);
    for (const k of keys) groups.set(k, group);
  }
  const unique = new Set<string[]>(groups.values());
  return [...unique].filter((g) => g.length > 1);
}
