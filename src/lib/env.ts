// Environment configuration. Every integration is optional: the app runs in a
// clearly labeled demo mode with no credentials at all, and each feature
// reports itself unavailable when its variables are missing.
//
// Only NEXT_PUBLIC_* values may reach the browser. Everything else is read
// from server code only (this module is imported by server files; the
// `serverEnv()` function is never called from client components).

import { z } from "zod";

const optional = z.string().trim().min(1).optional().catch(undefined);

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional().catch(undefined),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optional,
  NEXT_PUBLIC_SITE_URL: z.string().url().optional().catch(undefined),
});

const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: optional,
  CRON_SECRET: z.string().min(16).optional().catch(undefined),
  RESEND_API_KEY: optional,
  ALERT_FROM_EMAIL: optional,
  EBAY_CLIENT_ID: optional,
  EBAY_CLIENT_SECRET: optional,
  EBAY_MARKETPLACE_ID: z.string().default("EBAY_US").catch("EBAY_US"),
  EBAY_AFFILIATE_CAMPAIGN_ID: optional,
  WATCHCHARTS_API_KEY: optional,
  WATCHCHARTS_API_BASE: z.string().url().default("https://api.watchcharts.com").catch("https://api.watchcharts.com"),
  PARTNER_FEEDS: optional,
  SYNC_INTERVAL_MINUTES: z.coerce.number().int().min(15).max(1440).default(360).catch(360),
  FORCE_DEMO_MODE: z.enum(["true", "false"]).optional().catch(undefined),
});

export type PublicEnv = z.infer<typeof publicSchema>;
export type ServerEnv = z.infer<typeof serverSchema>;

export function publicEnv(): PublicEnv {
  return publicSchema.parse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  });
}

export function serverEnv(): ServerEnv {
  return serverSchema.parse(process.env);
}

/** Supabase is configured for auth and reads. */
export function isSupabaseConfigured(): boolean {
  const env = publicEnv();
  return Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/**
 * Demo mode: market data comes from the built-in, clearly labeled
 * demonstration dataset instead of the database. On when Supabase is not
 * configured, or when FORCE_DEMO_MODE=true.
 */
export function isDemoMode(): boolean {
  if (process.env.FORCE_DEMO_MODE === "true") return true;
  return !isSupabaseConfigured();
}

export function siteUrl(): string {
  return publicEnv().NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");
}
