"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function UnsubscribeButton({ token }: { token: string }) {
  const [state, setState] = useState<"idle" | "pending" | "done" | "error">("idle");
  if (state === "done") return <p role="status" className="text-sm">You’re unsubscribed from alert emails. You can turn them back on in Settings at any time.</p>;
  return (
    <div className="space-y-3">
      <Button
        disabled={state === "pending"}
        onClick={async () => {
          setState("pending");
          try {
            const res = await fetch(`/api/unsubscribe?token=${encodeURIComponent(token)}`, { method: "POST" });
            setState(res.ok ? "done" : "error");
          } catch {
            setState("error");
          }
        }}
      >
        {state === "pending" ? "Unsubscribing…" : "Unsubscribe from alert emails"}
      </Button>
      {state === "error" && <p role="alert" className="text-xs text-negative">That didn’t work. The link may be invalid; you can also turn emails off in Settings.</p>}
    </div>
  );
}
