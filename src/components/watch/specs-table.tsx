import type { Watch } from "@/lib/domain/types";
import { formatNumber, humanize } from "@/lib/format";

/** Display rows for a watch's specifications; null means not yet verified. */
export function specRows(watch: Watch): Array<[string, string | null]> {
  const s = watch.specs;
  return [
    ["Reference", watch.reference],
    ["Collection", watch.collection],
    ["Variant", watch.variant],
    ["Movement", watch.movementType ? humanize(watch.movementType) : null],
    ["Caliber", s?.caliber ?? null],
    ["Movement notes", s?.movementNotes ?? null],
    ["Power reserve", s?.powerReserveHours ? `${s.powerReserveHours} hours` : null],
    ["Accuracy", s?.accuracySpec ?? null],
    ["Frequency", s?.frequencyVph ? `${s.frequencyVph.toLocaleString()} vph` : null],
    ["Jewels", s?.jewels ? String(s.jewels) : null],
    ["Case diameter", watch.caseDiameterMm ? formatNumber(watch.caseDiameterMm, "mm") : null],
    ["Case thickness", s?.caseThicknessMm ? formatNumber(s.caseThicknessMm, "mm") : null],
    ["Lug to lug", s?.lugToLugMm ? formatNumber(s.lugToLugMm, "mm") : null],
    ["Lug width", s?.lugWidthMm ? formatNumber(s.lugWidthMm, "mm") : null],
    ["Case material", watch.caseMaterial],
    ["Crystal", s?.crystal ?? null],
    ["Water resistance", s?.waterResistanceM ? `${s.waterResistanceM} m` : null],
    ["Dial", watch.dialColor],
    ["Bracelet / strap", [watch.braceletMaterial, s?.braceletDetails].filter(Boolean).join(" — ") || null],
    ["Clasp", s?.clasp ?? null],
    ["Complications", s?.complications.length ? s.complications.join(", ") : null],
    ["Manufacturer warranty", s?.manufacturerWarrantyYears ? `${s.manufacturerWarrantyYears} years` : null],
  ];
}

export function SpecsTable({ watch }: { watch: Watch }) {
  const rows = specRows(watch);
  return (
    <dl className="grid border-t sm:grid-cols-2 sm:gap-x-10">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-6 border-b py-2.5 text-sm">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className={v ? "text-right" : "text-right text-muted-foreground/60 italic"}>{v ?? "Not yet verified"}</dd>
        </div>
      ))}
    </dl>
  );
}
