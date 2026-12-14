import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };
export type Failure = Extract<ActionResult, { ok: false }>;

export const OK = (message?: string): ActionResult => ({ ok: true, message });
export const FAIL = (error: string): Failure => ({ ok: false, error });

/** Signed-in Supabase context for a server action, or a user-facing error. */
export async function actionContext(): Promise<{ db: SupabaseClient; userId: string } | Failure> {
  const db = await createSupabaseServerClient();
  if (!db) return FAIL("Accounts are not enabled on this deployment (Supabase is not configured).");
  const { data } = await db.auth.getUser();
  if (!data.user) return FAIL("Please sign in to continue.");
  return { db, userId: data.user.id };
}

export function isFailure(x: unknown): x is Failure {
  return typeof x === "object" && x !== null && "ok" in x && (x as ActionResult).ok === false;
}

/** Parse FormData with a Zod schema, turning empty strings into undefined. */
export function parseForm<T extends z.ZodType>(schema: T, form: FormData): z.infer<T> | Failure {
  const obj: Record<string, unknown> = {};
  for (const key of new Set(form.keys())) {
    const all = form.getAll(key).filter((v) => typeof v === "string") as string[];
    if (key.endsWith("[]")) obj[key.slice(0, -2)] = all.filter(Boolean);
    else obj[key] = all[0] === "" ? undefined : all[0];
  }
  const parsed = schema.safeParse(obj);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return FAIL(`${issue.path.join(".") || "Input"}: ${issue.message}`);
  }
  return parsed.data;
}

export const uuid = z.string().uuid();
export const money = z.coerce.number().positive().max(10_000_000);

/** Map database errors to safe messages; never leak SQL details. */
export function dbError(error: { code?: string; message: string } | null, fallback = "Something went wrong. Please try again."): ActionResult {
  if (!error) return OK();
  console.error("[action]", error.code, error.message);
  if (error.code === "23505") return FAIL("That already exists.");
  if (error.code === "42501") return FAIL("You do not have permission to do that.");
  return FAIL(fallback);
}
