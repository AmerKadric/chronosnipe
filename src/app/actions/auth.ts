"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { FAIL, OK, type ActionResult } from "@/lib/auth/action";
import { safeNextPath } from "@/lib/auth/redirect";
import { siteUrl } from "@/lib/env";
import { checkRateLimit } from "@/lib/providers/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function sendMagicLink(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const email = z.string().trim().toLowerCase().email().max(254).safeParse(form.get("email"));
  if (!email.success) return FAIL("Enter a valid email address.");
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!checkRateLimit(`login-ip:${ip}`, 5) || !checkRateLimit(`login-email:${email.data}`, 2)) return FAIL("Too many attempts. Wait a minute and try again.");
  const db = await createSupabaseServerClient();
  if (!db) return FAIL("Accounts are not enabled on this deployment.");
  const next = safeNextPath(form.get("next"));
  const { error } = await db.auth.signInWithOtp({
    email: email.data,
    options: { emailRedirectTo: `${siteUrl()}/auth/callback?next=${encodeURIComponent(next)}`, shouldCreateUser: true },
  });
  if (error) {
    console.error("[auth] magic link failed", error.status);
    return FAIL("Could not send the sign-in link. Please try again shortly.");
  }
  // Same message whether or not the address already has an account.
  return OK("Check your inbox for a sign-in link.");
}
