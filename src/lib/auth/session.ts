import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface SessionUser {
  id: string;
  email: string | null;
  displayName: string | null;
  role: "user" | "admin";
  estimatedTaxRate: number | null;
}

/** The signed-in user with profile, or null (also null when Supabase is not configured). */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  // Always request-time, even when Supabase isn't configured at build time,
  // so a signed-out render is never baked into a static page.
  await connection();
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: profile } = await supabase.from("profiles").select("display_name, role, estimated_tax_rate").eq("id", data.user.id).maybeSingle();
  return {
    id: data.user.id,
    email: data.user.email ?? null,
    displayName: (profile?.display_name as string | null) ?? null,
    role: profile?.role === "admin" ? "admin" : "user",
    estimatedTaxRate: profile?.estimated_tax_rate === null || profile?.estimated_tax_rate === undefined ? null : Number(profile.estimated_tax_rate),
  };
});

export async function requireUser(next: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser("/admin");
  if (user.role !== "admin") redirect("/");
  return user;
}
