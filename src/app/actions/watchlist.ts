"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionContext, dbError, FAIL, isFailure, money, OK, parseForm, uuid, type ActionResult } from "@/lib/auth/action";
import { currentLowest } from "@/lib/market/current-price";

const FREE_PLAN_WATCHLIST_LIMIT = 200; // generous today; premium tiers can raise it later

const addSchema = z.object({
  watchId: uuid,
  watchlistId: uuid.optional(),
  newListName: z.string().trim().min(1).max(60).optional(),
  targetPrice: money.optional(),
  priority: z.coerce.number().int().min(1).max(3).default(2),
  notes: z.string().trim().max(2000).optional(),
});

export async function addToWatchlist(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await actionContext();
  if (isFailure(ctx)) return ctx;
  const input = parseForm(addSchema, form);
  if (isFailure(input)) return input;
  const { db, userId } = ctx;

  const { count } = await db.from("watchlist_items").select("id", { count: "exact", head: true }).eq("user_id", userId);
  if ((count ?? 0) >= FREE_PLAN_WATCHLIST_LIMIT) return FAIL(`Watchlists are limited to ${FREE_PLAN_WATCHLIST_LIMIT} watches.`);

  let listId = input.watchlistId;
  if (!listId) {
    const name = input.newListName ?? "Wishlist";
    const { data: existing } = await db.from("watchlists").select("id").eq("user_id", userId).eq("name", name).maybeSingle();
    if (existing) listId = existing.id as string;
    else {
      const { count: lists } = await db.from("watchlists").select("id", { count: "exact", head: true }).eq("user_id", userId);
      const { data, error } = await db.from("watchlists").insert({ user_id: userId, name, is_default: (lists ?? 0) === 0 }).select("id").single();
      if (error) return dbError(error);
      listId = data.id as string;
    }
  }
  const { error } = await db.from("watchlist_items").insert({
    watchlist_id: listId,
    user_id: userId,
    watch_id: input.watchId,
    target_price: input.targetPrice ?? null,
    priority: input.priority,
    notes: input.notes ?? null,
    price_when_added: await currentLowest(input.watchId),
  });
  if (error) return error.code === "23505" ? FAIL("This watch is already on that list.") : dbError(error);
  revalidatePath("/watchlist");
  return OK("Saved to your watchlist.");
}

const updateSchema = z.object({
  id: uuid,
  targetPrice: money.optional(),
  priority: z.coerce.number().int().min(1).max(3),
  notes: z.string().trim().max(2000).optional(),
  watchlistId: uuid,
});

export async function updateWatchlistItem(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await actionContext();
  if (isFailure(ctx)) return ctx;
  const input = parseForm(updateSchema, form);
  if (isFailure(input)) return input;
  const { error } = await ctx.db
    .from("watchlist_items")
    .update({ target_price: input.targetPrice ?? null, priority: input.priority, notes: input.notes ?? null, watchlist_id: input.watchlistId })
    .eq("id", input.id)
    .eq("user_id", ctx.userId);
  if (error) return dbError(error);
  revalidatePath("/watchlist");
  return OK("Updated.");
}

export async function removeWatchlistItem(id: string): Promise<ActionResult> {
  const ctx = await actionContext();
  if (isFailure(ctx)) return ctx;
  if (!uuid.safeParse(id).success) return FAIL("Invalid item.");
  const { error } = await ctx.db.from("watchlist_items").delete().eq("id", id).eq("user_id", ctx.userId);
  if (error) return dbError(error);
  revalidatePath("/watchlist");
  return OK("Removed.");
}

export async function createWatchlist(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await actionContext();
  if (isFailure(ctx)) return ctx;
  const input = parseForm(z.object({ name: z.string().trim().min(1).max(60), description: z.string().trim().max(280).optional() }), form);
  if (isFailure(input)) return input;
  const { count } = await ctx.db.from("watchlists").select("id", { count: "exact", head: true }).eq("user_id", ctx.userId);
  if ((count ?? 0) >= 20) return FAIL("You can have up to 20 lists.");
  const { error } = await ctx.db.from("watchlists").insert({ user_id: ctx.userId, name: input.name, description: input.description ?? null, is_default: (count ?? 0) === 0 });
  if (error) return error.code === "23505" ? FAIL("You already have a list with that name.") : dbError(error);
  revalidatePath("/watchlist");
  return OK("List created.");
}

export async function deleteWatchlist(id: string): Promise<ActionResult> {
  const ctx = await actionContext();
  if (isFailure(ctx)) return ctx;
  if (!uuid.safeParse(id).success) return FAIL("Invalid list.");
  const { error } = await ctx.db.from("watchlists").delete().eq("id", id).eq("user_id", ctx.userId);
  if (error) return dbError(error);
  revalidatePath("/watchlist");
  return OK("List deleted.");
}
