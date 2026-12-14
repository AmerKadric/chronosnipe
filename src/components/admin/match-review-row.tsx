"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { resolveMatch } from "@/app/actions/admin";
import { NativeSelect } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";

export function MatchReviewActions({ reviewId, candidateId, watches, disabled }: { reviewId: string; candidateId: string | null; watches: Array<{ id: string; label: string }>; disabled?: boolean }) {
  const [watchId, setWatchId] = useState(candidateId ?? "");
  const [pending, start] = useTransition();
  const run = (decision: "approved" | "rejected") =>
    start(async () => {
      const r = await resolveMatch(reviewId, decision, decision === "approved" ? watchId || null : null);
      if (r.ok) toast.success(r.message ?? "Done.");
      else toast.error(r.error);
    });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <NativeSelect aria-label="Catalog watch" value={watchId} onChange={(e) => setWatchId(e.target.value)} className="w-64" disabled={disabled || pending}>
        <option value="">Choose watch…</option>
        {watches.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
      </NativeSelect>
      <Button size="sm" disabled={disabled || pending || !watchId} onClick={() => run("approved")}>Approve</Button>
      <Button size="sm" variant="outline" disabled={disabled || pending} onClick={() => run("rejected")}>Reject</Button>
    </div>
  );
}
