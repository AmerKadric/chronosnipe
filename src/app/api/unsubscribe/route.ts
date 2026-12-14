import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/providers/rate-limit";

// RFC 8058 one-click unsubscribe target (List-Unsubscribe-Post). The
// /unsubscribe page posts here too.
export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!checkRateLimit(`unsub:${ip}`, 20)) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const token = z.string().uuid().safeParse(new URL(request.url).searchParams.get("token"));
  if (!token.success) return NextResponse.json({ error: "Invalid link" }, { status: 400 });
  const db = createSupabaseAdminClient();
  if (!db) return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  const { data, error } = await db
    .from("notification_preferences")
    .update({ email_enabled: false, unsubscribed_at: new Date().toISOString() })
    .eq("unsubscribe_token", token.data)
    .select("user_id");
  if (error) return NextResponse.json({ error: "Could not unsubscribe" }, { status: 500 });
  // Same response whether or not the token matched, so tokens cannot be probed.
  void data;
  return NextResponse.json({ ok: true });
}
