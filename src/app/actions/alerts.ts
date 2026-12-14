"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionContext, dbError, FAIL, isFailure, money, OK, parseForm, uuid, type ActionResult } from "@/lib/auth/action";
import { ALERT_KINDS, CONDITIONS, SELLER_TYPES } from "@/lib/domain/types";
import { currentLowest } from "@/lib/market/current-price";

const FREE_PLAN_ALERT_LIMIT = 50;

const createSchema = z
  .object({
    watchId: uuid,
    kind: z.enum(ALERT_KINDS),
    targetPrice: money.optional(),
    percentDrop: z.coerce.number().gt(0).lt(100).optional(),
    cooldownHours: z.coerce.number().int().min(1).max(720).default(24),
    conditions: z.array(z.enum(CONDITIONS)).default([]),
    sellerTypes: z.array(z.enum(SELLER_TYPES)).default([]),
  })
  .refine((v) => v.kind !== "below_target" || v.targetPrice !== undefined, { message: "Enter a target price", path: ["targetPrice"] })
  .refine((v) => v.kind !== "percent_drop" || v.percentDrop !== undefined, { message: "Enter a percentage", path: ["percentDrop"] });

export async function createAlert(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await actionContext();
  if (isFailure(ctx)) return ctx;
  const input = parseForm(createSchema, form);
  if (isFailure(input)) return input;
  const { count } = await ctx.db.from("price_alerts").select("id", { count: "exact", head: true }).eq("user_id", ctx.userId).eq("is_active", true);
  if ((count ?? 0) >= FREE_PLAN_ALERT_LIMIT) return FAIL(`You can have up to ${FREE_PLAN_ALERT_LIMIT} active alerts.`);
  const baseline = await currentLowest(input.watchId);
  if (input.kind === "percent_drop" && baseline === null) return FAIL("There is no current price to measure a drop from yet. Try a target-price alert.");
  const { error } = await ctx.db.from("price_alerts").insert({
    user_id: ctx.userId,
    watch_id: input.watchId,
    kind: input.kind,
    target_price: input.targetPrice ?? null,
    percent_drop: input.percentDrop ?? null,
    cooldown_hours: input.cooldownHours,
    conditions: input.conditions,
    seller_types: input.sellerTypes,
    baseline_price: baseline,
  });
  if (error) return dbError(error);
  revalidatePath("/alerts");
  return OK("Alert created. You'll be notified by email when it triggers.");
}

export async function setAlertActive(id: string, active: boolean): Promise<ActionResult> {
  const ctx = await actionContext();
  if (isFailure(ctx)) return ctx;
  if (!uuid.safeParse(id).success) return FAIL("Invalid alert.");
  const { error } = await ctx.db.from("price_alerts").update({ is_active: active }).eq("id", id).eq("user_id", ctx.userId);
  if (error) return dbError(error);
  revalidatePath("/alerts");
  return OK(active ? "Alert resumed." : "Alert paused.");
}

export async function deleteAlert(id: string): Promise<ActionResult> {
  const ctx = await actionContext();
  if (isFailure(ctx)) return ctx;
  if (!uuid.safeParse(id).success) return FAIL("Invalid alert.");
  const { error } = await ctx.db.from("price_alerts").delete().eq("id", id).eq("user_id", ctx.userId);
  if (error) return dbError(error);
  revalidatePath("/alerts");
  return OK("Alert deleted.");
}

export async function markAllEventsRead(): Promise<ActionResult> {
  const ctx = await actionContext();
  if (isFailure(ctx)) return ctx;
  const { error } = await ctx.db.from("alert_events").update({ read_at: new Date().toISOString() }).eq("user_id", ctx.userId).is("read_at", null);
  if (error) return dbError(error);
  revalidatePath("/alerts");
  return OK("Marked as read.");
}
