import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AlertKind, ListingCondition, SellerType } from "@/lib/domain/types";

// User-owned data, read through the request-scoped client so RLS applies.

export interface WatchlistRow { id: string; name: string; description: string | null; isDefault: boolean }
export interface WatchlistItemRow { id: string; watchlistId: string; watchId: string; targetPrice: number | null; priority: 1 | 2 | 3; notes: string | null; priceWhenAdded: number | null; createdAt: string }
export interface AlertRow {
  id: string; watchId: string; kind: AlertKind; targetPrice: number | null; percentDrop: number | null; baselinePrice: number | null;
  conditions: ListingCondition[]; sellerTypes: SellerType[]; retailerIds: string[]; cooldownHours: number; isActive: boolean; lastTriggeredAt: string | null; createdAt: string;
}
export interface AlertEventRow { id: string; alertId: string; kind: AlertKind; message: string; price: number | null; emailStatus: string; readAt: string | null; createdAt: string }
export interface CollectionItemRow {
  id: string; collectionId: string; watchId: string | null; customBrand: string | null; customModel: string | null; customReference: string | null;
  purchasePrice: number | null; purchaseCurrency: string; purchaseDate: string | null; purchaseLocation: string | null; condition: ListingCondition;
  warrantyExpiresOn: string | null; serviceHistory: Array<{ date: string; description: string; cost?: number | null }>; photoPaths: string[]; notes: string | null; createdAt: string;
}
export interface PreferencesRow { emailEnabled: boolean; digestFrequency: "instant" | "daily" | "weekly" | "off"; defaultCooldownHours: number; preferredRetailerIds: string[]; unsubscribedAt: string | null }

type R = Record<string, unknown>;
const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export const getWatchlists = cache(async (userId: string) => {
  const db = await createSupabaseServerClient();
  if (!db) return { lists: [] as WatchlistRow[], items: [] as WatchlistItemRow[] };
  const [{ data: lists }, { data: items }] = await Promise.all([
    db.from("watchlists").select("*").eq("user_id", userId).order("position").order("created_at"),
    db.from("watchlist_items").select("*").eq("user_id", userId).order("priority").order("created_at", { ascending: false }),
  ]);
  return {
    lists: ((lists ?? []) as R[]).map((l) => ({ id: l.id as string, name: l.name as string, description: (l.description as string) ?? null, isDefault: Boolean(l.is_default) })),
    items: ((items ?? []) as R[]).map((i) => ({
      id: i.id as string, watchlistId: i.watchlist_id as string, watchId: i.watch_id as string, targetPrice: n(i.target_price),
      priority: Number(i.priority) as 1 | 2 | 3, notes: (i.notes as string) ?? null, priceWhenAdded: n(i.price_when_added), createdAt: i.created_at as string,
    })),
  };
});

export const getAlerts = cache(async (userId: string) => {
  const db = await createSupabaseServerClient();
  if (!db) return { alerts: [] as AlertRow[], events: [] as AlertEventRow[] };
  const [{ data: alerts }, { data: events }] = await Promise.all([
    db.from("price_alerts").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    db.from("alert_events").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
  ]);
  return {
    alerts: ((alerts ?? []) as R[]).map((a) => ({
      id: a.id as string, watchId: a.watch_id as string, kind: a.kind as AlertKind, targetPrice: n(a.target_price), percentDrop: n(a.percent_drop), baselinePrice: n(a.baseline_price),
      conditions: (a.conditions as ListingCondition[]) ?? [], sellerTypes: (a.seller_types as SellerType[]) ?? [], retailerIds: (a.retailer_ids as string[]) ?? [],
      cooldownHours: Number(a.cooldown_hours), isActive: Boolean(a.is_active), lastTriggeredAt: (a.last_triggered_at as string) ?? null, createdAt: a.created_at as string,
    })),
    events: ((events ?? []) as R[]).map((e) => ({
      id: e.id as string, alertId: e.alert_id as string, kind: e.kind as AlertKind, message: e.message as string, price: n(e.price),
      emailStatus: e.email_status as string, readAt: (e.read_at as string) ?? null, createdAt: e.created_at as string,
    })),
  };
});

export const getCollection = cache(async (userId: string) => {
  const db = await createSupabaseServerClient();
  if (!db) return [] as CollectionItemRow[];
  const { data } = await db.from("collection_items").select("*").eq("user_id", userId).order("purchase_date", { ascending: false, nullsFirst: false });
  return ((data ?? []) as R[]).map((c) => ({
    id: c.id as string, collectionId: c.collection_id as string, watchId: (c.watch_id as string) ?? null,
    customBrand: (c.custom_brand as string) ?? null, customModel: (c.custom_model as string) ?? null, customReference: (c.custom_reference as string) ?? null,
    purchasePrice: n(c.purchase_price), purchaseCurrency: (c.purchase_currency as string) ?? "USD", purchaseDate: (c.purchase_date as string) ?? null,
    purchaseLocation: (c.purchase_location as string) ?? null, condition: c.condition as ListingCondition, warrantyExpiresOn: (c.warranty_expires_on as string) ?? null,
    serviceHistory: (c.service_history as CollectionItemRow["serviceHistory"]) ?? [], photoPaths: (c.photo_paths as string[]) ?? [], notes: (c.notes as string) ?? null, createdAt: c.created_at as string,
  }));
});

export const getPreferences = cache(async (userId: string): Promise<PreferencesRow | null> => {
  const db = await createSupabaseServerClient();
  if (!db) return null;
  const { data } = await db.from("notification_preferences").select("*").eq("user_id", userId).maybeSingle();
  if (!data) return null;
  return {
    emailEnabled: Boolean(data.email_enabled),
    digestFrequency: data.digest_frequency as PreferencesRow["digestFrequency"],
    defaultCooldownHours: Number(data.default_cooldown_hours),
    preferredRetailerIds: (data.preferred_retailer_ids as string[]) ?? [],
    unsubscribedAt: (data.unsubscribed_at as string) ?? null,
  };
});

export const getPopularity = cache(async (): Promise<Array<{ watchId: string; saves: number }>> => {
  const db = await createSupabaseServerClient();
  if (!db) return [];
  const { data } = await db.rpc("watch_popularity", { p_limit: 10 });
  return ((data ?? []) as R[]).map((r) => ({ watchId: r.watch_id as string, saves: Number(r.saves) }));
});
