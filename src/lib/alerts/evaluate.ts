// Price-alert evaluation. Pure: takes an alert plus the latest market state and
// returns the events that should be created. Persistence and email delivery
// live in the job layer; duplicate prevention is two-layered:
//   1. cooldown: nothing fires while the alert is cooling down;
//   2. dedupe key: deterministic per (alert, kind, listing, price/event) and
//      unique in the database, so re-running a job can never double-send.

import type { AlertKind, ListingCondition, ListingWithRetailer, SellerType } from "@/lib/domain/types";
import type { DealClass } from "@/lib/scoring/deal-score";
import { formatMoney } from "@/lib/format";

export interface AlertRule {
  id: string;
  userId: string;
  watchId: string;
  kind: AlertKind;
  targetPrice: number | null;
  percentDrop: number | null;
  baselinePrice: number | null;
  conditions: ListingCondition[];
  sellerTypes: SellerType[];
  retailerIds: string[];
  cooldownHours: number;
  isActive: boolean;
  lastTriggeredAt: string | null;
}

export type ListingChange =
  | { type: "new_listing"; listingId: string; at: string }
  | { type: "back_in_stock"; listingId: string; at: string }
  | { type: "out_of_stock"; listingId: string; at: string }
  | { type: "price_change"; listingId: string; at: string; from: number; to: number };

export interface AlertContext {
  watchName: string;
  /** Current listings for the alert's watch. */
  listings: ListingWithRetailer[];
  /** Changes detected by the sync that just ran. */
  changes: ListingChange[];
  /** Lowest active price observed before this sync, or null if no history. */
  previousObservedLow: number | null;
  /** Deal classifications for current listings, by listing id. */
  dealClasses: Record<string, DealClass | null>;
  preferredRetailerIds: string[];
  now?: Date;
}

export interface AlertTrigger {
  alertId: string;
  userId: string;
  kind: AlertKind;
  listingId: string | null;
  price: number | null;
  message: string;
  dedupeKey: string;
}

export function isCoolingDown(rule: Pick<AlertRule, "lastTriggeredAt" | "cooldownHours">, now: Date): boolean {
  if (!rule.lastTriggeredAt) return false;
  return now.getTime() - new Date(rule.lastTriggeredAt).getTime() < rule.cooldownHours * 3_600_000;
}

export function dedupeKey(alertId: string, kind: AlertKind, listingId: string | null, discriminator: string): string {
  return [alertId, kind, listingId ?? "none", discriminator].join(":");
}

function passesFilters(rule: AlertRule, l: ListingWithRetailer): boolean {
  if (l.watchId !== rule.watchId) return false;
  if (rule.conditions.length && !rule.conditions.includes(l.condition)) return false;
  if (rule.sellerTypes.length && !rule.sellerTypes.includes(l.retailer.sellerType)) return false;
  if (rule.retailerIds.length && !rule.retailerIds.includes(l.retailerId)) return false;
  return true;
}

function cheapest(listings: ListingWithRetailer[]): ListingWithRetailer | null {
  return listings.reduce<ListingWithRetailer | null>((best, l) => (!best || l.price < best.price ? l : best), null);
}

export function evaluateAlert(rule: AlertRule, ctx: AlertContext): AlertTrigger[] {
  const now = ctx.now ?? new Date();
  if (!rule.isActive || isCoolingDown(rule, now)) return [];

  const eligible = ctx.listings.filter((l) => passesFilters(rule, l));
  const active = eligible.filter((l) => l.availability !== "out_of_stock");
  const eligibleIds = new Set(eligible.map((l) => l.id));
  const byId = new Map(eligible.map((l) => [l.id, l]));
  const where = (l: ListingWithRetailer) => `${formatMoney(l.price, l.currency)} at ${l.retailer.name}`;
  const base = { alertId: rule.id, userId: rule.userId, kind: rule.kind };

  switch (rule.kind) {
    case "below_target": {
      if (rule.targetPrice === null) return [];
      const hit = cheapest(active.filter((l) => l.price <= rule.targetPrice!));
      if (!hit) return [];
      return [{
        ...base,
        listingId: hit.id,
        price: hit.price,
        message: `${ctx.watchName} is ${where(hit)}, at or below your target of ${formatMoney(rule.targetPrice, hit.currency)}.`,
        dedupeKey: dedupeKey(rule.id, rule.kind, hit.id, hit.price.toFixed(0)),
      }];
    }
    case "percent_drop": {
      if (rule.percentDrop === null || rule.baselinePrice === null) return [];
      const threshold = rule.baselinePrice * (1 - rule.percentDrop / 100);
      const hit = cheapest(active.filter((l) => l.price <= threshold));
      if (!hit) return [];
      const drop = ((rule.baselinePrice - hit.price) / rule.baselinePrice) * 100;
      return [{
        ...base,
        listingId: hit.id,
        price: hit.price,
        message: `${ctx.watchName} dropped ${drop.toFixed(1)}% from ${formatMoney(rule.baselinePrice, hit.currency)}: now ${where(hit)}.`,
        dedupeKey: dedupeKey(rule.id, rule.kind, hit.id, hit.price.toFixed(0)),
      }];
    }
    case "new_low": {
      // Only meaningful when there is prior history to beat.
      if (ctx.previousObservedLow === null) return [];
      const hit = cheapest(active);
      if (!hit || hit.price >= ctx.previousObservedLow) return [];
      return [{
        ...base,
        listingId: hit.id,
        price: hit.price,
        message: `New lowest observed price for ${ctx.watchName}: ${where(hit)} (previous low ${formatMoney(ctx.previousObservedLow, hit.currency)}, within ChronoSniper's observed data).`,
        dedupeKey: dedupeKey(rule.id, rule.kind, hit.id, hit.price.toFixed(0)),
      }];
    }
    case "back_in_stock":
    case "new_listing": {
      const type = rule.kind;
      return ctx.changes
        .filter((c) => c.type === type && eligibleIds.has(c.listingId))
        .map((c) => {
          const l = byId.get(c.listingId)!;
          return {
            ...base,
            listingId: l.id,
            price: l.price,
            message: type === "back_in_stock" ? `${ctx.watchName} is back in stock: ${where(l)}.` : `New listing for ${ctx.watchName}: ${where(l)}.`,
            dedupeKey: dedupeKey(rule.id, rule.kind, l.id, c.at.slice(0, 10)),
          };
        });
    }
    case "preferred_retailer_deal": {
      const preferred = new Set(rule.retailerIds.length ? rule.retailerIds : ctx.preferredRetailerIds);
      if (preferred.size === 0) return [];
      return active
        .filter((l) => preferred.has(l.retailerId))
        .filter((l) => {
          const c = ctx.dealClasses[l.id];
          return c === "exceptional" || c === "strong";
        })
        .map((l) => ({
          ...base,
          listingId: l.id,
          price: l.price,
          message: `${ctx.dealClasses[l.id] === "exceptional" ? "Exceptional" : "Strong"} deal on ${ctx.watchName} from a preferred retailer: ${where(l)}.`,
          dedupeKey: dedupeKey(rule.id, rule.kind, l.id, l.price.toFixed(0)),
        }));
    }
  }
}

/** Remove triggers whose dedupe key was already recorded (and duplicates within the batch). */
export function filterNewTriggers(triggers: AlertTrigger[], existingKeys: Set<string>): AlertTrigger[] {
  const seen = new Set(existingKeys);
  const out: AlertTrigger[] = [];
  for (const t of triggers) {
    if (seen.has(t.dedupeKey)) continue;
    seen.add(t.dedupeKey);
    out.push(t);
  }
  return out;
}
