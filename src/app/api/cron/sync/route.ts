import { NextResponse } from "next/server";
import { runSyncJob } from "@/lib/jobs/jobs";
import { isAuthorizedCron } from "@/lib/security/cron-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Scheduled price check. Configured in vercel.json; see README "Scheduled jobs".
export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const report = await runSyncJob({ trigger: "schedule", budgetMs: 270_000 });
    return NextResponse.json({ ok: true, report });
  } catch (e) {
    console.error("[cron/sync] failed", e);
    return NextResponse.json({ ok: false, error: "Sync failed" }, { status: 500 });
  }
}
