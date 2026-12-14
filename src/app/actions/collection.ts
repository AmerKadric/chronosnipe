"use server";

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionContext, dbError, FAIL, isFailure, OK, parseForm, uuid, type ActionResult } from "@/lib/auth/action";
import { CONDITIONS } from "@/lib/domain/types";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");

const itemSchema = z
  .object({
    id: uuid.optional(),
    watchId: uuid.optional(),
    customBrand: z.string().trim().max(80).optional(),
    customModel: z.string().trim().max(120).optional(),
    customReference: z.string().trim().max(60).optional(),
    purchasePrice: z.coerce.number().min(0).max(10_000_000).optional(),
    purchaseDate: date.optional(),
    purchaseLocation: z.string().trim().max(120).optional(),
    condition: z.enum(CONDITIONS).default("unknown"),
    warrantyExpiresOn: date.optional(),
    notes: z.string().trim().max(4000).optional(),
  })
  .refine((v) => v.watchId || (v.customBrand && v.customModel), { message: "Choose a catalog watch or enter brand and model", path: ["watchId"] });

async function ensureCollection(ctx: { db: SupabaseClient }, userId: string): Promise<string | ActionResult> {
  const { data } = await ctx.db.from("collections").select("id").eq("user_id", userId).order("created_at").limit(1).maybeSingle();
  if (data) return data.id as string;
  const { data: created, error } = await ctx.db.from("collections").insert({ user_id: userId }).select("id").single();
  if (error) return dbError(error);
  return created.id as string;
}

export async function saveCollectionItem(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await actionContext();
  if (isFailure(ctx)) return ctx;
  const input = parseForm(itemSchema, form);
  if (isFailure(input)) return input;
  const collectionId = await ensureCollection(ctx, ctx.userId);
  if (typeof collectionId !== "string") return collectionId;
  const row = {
    collection_id: collectionId,
    user_id: ctx.userId,
    watch_id: input.watchId ?? null,
    custom_brand: input.watchId ? null : (input.customBrand ?? null),
    custom_model: input.watchId ? null : (input.customModel ?? null),
    custom_reference: input.watchId ? null : (input.customReference ?? null),
    purchase_price: input.purchasePrice ?? null,
    purchase_date: input.purchaseDate ?? null,
    purchase_location: input.purchaseLocation ?? null,
    condition: input.condition,
    warranty_expires_on: input.warrantyExpiresOn ?? null,
    notes: input.notes ?? null,
  };
  const { error } = input.id
    ? await ctx.db.from("collection_items").update(row).eq("id", input.id).eq("user_id", ctx.userId)
    : await ctx.db.from("collection_items").insert(row);
  if (error) return dbError(error);
  revalidatePath("/collection");
  return OK(input.id ? "Watch updated." : "Added to your collection.");
}

export async function deleteCollectionItem(id: string): Promise<ActionResult> {
  const ctx = await actionContext();
  if (isFailure(ctx)) return ctx;
  if (!uuid.safeParse(id).success) return FAIL("Invalid item.");
  const { data } = await ctx.db.from("collection_items").select("photo_paths").eq("id", id).eq("user_id", ctx.userId).maybeSingle();
  const paths = (data?.photo_paths as string[] | undefined) ?? [];
  if (paths.length) await ctx.db.storage.from("collection-photos").remove(paths);
  const { error } = await ctx.db.from("collection_items").delete().eq("id", id).eq("user_id", ctx.userId);
  if (error) return dbError(error);
  revalidatePath("/collection");
  return OK("Removed from your collection.");
}

const serviceSchema = z.object({
  itemId: uuid,
  date,
  description: z.string().trim().min(2).max(300),
  cost: z.coerce.number().min(0).max(1_000_000).optional(),
});

export async function addServiceRecord(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await actionContext();
  if (isFailure(ctx)) return ctx;
  const input = parseForm(serviceSchema, form);
  if (isFailure(input)) return input;
  const { data, error: readErr } = await ctx.db.from("collection_items").select("service_history").eq("id", input.itemId).eq("user_id", ctx.userId).maybeSingle();
  if (readErr || !data) return FAIL("Watch not found.");
  const history = [...((data.service_history as unknown[]) ?? []), { date: input.date, description: input.description, cost: input.cost ?? null }].slice(-50);
  const { error } = await ctx.db.from("collection_items").update({ service_history: history }).eq("id", input.itemId).eq("user_id", ctx.userId);
  if (error) return dbError(error);
  revalidatePath("/collection");
  return OK("Service record added.");
}

const PHOTO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX_PHOTO_BYTES = 4 * 1024 * 1024; // keep under the 4.5 MB server action body limit

export async function uploadCollectionPhoto(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await actionContext();
  if (isFailure(ctx)) return ctx;
  const itemId = uuid.safeParse(form.get("itemId"));
  const file = form.get("photo");
  if (!itemId.success) return FAIL("Invalid item.");
  if (!(file instanceof File) || file.size === 0) return FAIL("Choose a photo to upload.");
  const ext = PHOTO_TYPES[file.type];
  if (!ext) return FAIL("Photos must be JPEG, PNG or WebP.");
  if (file.size > MAX_PHOTO_BYTES) return FAIL("Photos must be 4 MB or smaller.");
  const { data: item } = await ctx.db.from("collection_items").select("photo_paths").eq("id", itemId.data).eq("user_id", ctx.userId).maybeSingle();
  if (!item) return FAIL("Watch not found.");
  const paths = (item.photo_paths as string[]) ?? [];
  if (paths.length >= 8) return FAIL("Up to 8 photos per watch.");
  // Path starts with the user id: storage RLS only allows a user's own folder.
  const path = `${ctx.userId}/${itemId.data}/${randomUUID()}.${ext}`;
  const { error: upErr } = await ctx.db.storage.from("collection-photos").upload(path, file, { contentType: file.type, upsert: false });
  if (upErr) return FAIL("Upload failed. Please try again.");
  const { error } = await ctx.db.from("collection_items").update({ photo_paths: [...paths, path] }).eq("id", itemId.data).eq("user_id", ctx.userId);
  if (error) return dbError(error);
  revalidatePath("/collection");
  return OK("Photo added.");
}
