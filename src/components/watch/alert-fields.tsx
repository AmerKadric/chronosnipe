"use client";

import { useState } from "react";
import { CheckRow, Field, NativeSelect, TextInput } from "@/components/forms/fields";
import type { AlertKind } from "@/lib/domain/types";
import { ALERT_KIND_LABEL } from "@/lib/alerts/labels";


export function AlertFields({ lowestPrice }: { lowestPrice: number | null }) {
  const [kind, setKind] = useState<AlertKind>("below_target");
  return (
    <>
      <Field label="Notify me when" htmlFor="a-kind">
        <NativeSelect id="a-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value as AlertKind)}>
          {Object.entries(ALERT_KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </NativeSelect>
      </Field>
      {kind === "below_target" && (
        <Field label="Target price (USD)" htmlFor="a-target" hint={lowestPrice ? `Lowest ask now: $${lowestPrice.toLocaleString()}` : "No current listings yet."}>
          <TextInput id="a-target" name="targetPrice" inputMode="decimal" required />
        </Field>
      )}
      {kind === "percent_drop" && (
        <Field label="Drop of at least (%)" htmlFor="a-pct" hint={lowestPrice ? `Measured from today's lowest ask, $${lowestPrice.toLocaleString()}.` : "Needs a current price to measure from."}>
          <TextInput id="a-pct" name="percentDrop" inputMode="decimal" required placeholder="10" />
        </Field>
      )}
      {kind === "new_low" && <p className="text-xs text-muted-foreground">Triggers when a listing beats the lowest price ChronoSniper has observed for this watch. It reflects our observed data, not every sale ever made.</p>}
      {kind === "preferred_retailer_deal" && <p className="text-xs text-muted-foreground">Uses the preferred retailers in Settings. Triggers on listings scored Strong or Exceptional.</p>}
      <fieldset className="grid gap-1">
        <legend className="mb-1 text-xs font-medium text-foreground/80">Only consider</legend>
        <CheckRow id="a-new" name="conditions[]" value="new" label="New" />
        <CheckRow id="a-unworn" name="conditions[]" value="unworn" label="Unworn" />
        <CheckRow id="a-ad" name="sellerTypes[]" value="authorized_dealer" label="Authorized dealers" />
        <p className="text-[0.7rem] text-muted-foreground">Leave unchecked to consider every condition and seller.</p>
      </fieldset>
      <Field label="Cooldown between alerts" htmlFor="a-cool">
        <NativeSelect id="a-cool" name="cooldownHours" defaultValue="24">
          <option value="6">6 hours</option>
          <option value="24">24 hours</option>
          <option value="72">3 days</option>
          <option value="168">7 days</option>
        </NativeSelect>
      </Field>
    </>
  );
}
