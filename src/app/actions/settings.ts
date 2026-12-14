"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionContext, dbError, isFailure, OK, parseForm, uuid, type ActionResult } from "@/lib/auth/action";

const profileSchema = z.object({
  displayName: z.string().trim().max(80).optional(),
  estimatedTaxRate: z.coerce.number().min(0).max(29.999).optional(),
});

export async function updateProfile(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await actionContext();
  if (isFailure(ctx)) return ctx;
  const input = parseForm(profileSchema, form);
  if (isFailure(input)) return input;
  const { error } = await ctx.db.from("profiles").update({ display_name: input.displayName ?? null, estimated_tax_rate: input.estimatedTaxRate ?? null }).eq("id", ctx.userId);
  if (error) return dbError(error);
  revalidatePath("/", "layout");
  return OK("Profile saved.");
}

const prefsSchema = z.object({
  emailEnabled: z.enum(["on"]).optional(),
  digestFrequency: z.enum(["instant", "daily", "weekly", "off"]),
  defaultCooldownHours: z.coerce.number().int().min(1).max(720),
  preferredRetailerIds: z.array(uuid).max(50).default([]),
});

export async function updatePreferences(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await actionContext();
  if (isFailure(ctx)) return ctx;
  const input = parseForm(prefsSchema, form);
  if (isFailure(input)) return input;
  const emailEnabled = input.emailEnabled === "on";
  const { error } = await ctx.db
    .from("notification_preferences")
    .upsert({
      user_id: ctx.userId,
      email_enabled: emailEnabled,
      digest_frequency: input.digestFrequency,
      default_cooldown_hours: input.defaultCooldownHours,
      preferred_retailer_ids: input.preferredRetailerIds,
      // Turning email back on clears a previous unsubscribe.
      ...(emailEnabled ? { unsubscribed_at: null } : {}),
    });
  if (error) return dbError(error);
  revalidatePath("/settings");
  return OK("Notification preferences saved.");
}
