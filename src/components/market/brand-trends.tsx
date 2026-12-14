"use client";

import { Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatPct } from "@/lib/format";

export interface BrandTrend {
  brand: string;
  points: Array<{ month: string; index: number | null }>;
}

const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });

/** Small multiples: one asking-price index per brand, so no legend colour-matching is needed. */
export function BrandTrends({ trends }: { trends: BrandTrend[] }) {
  return (
    <div className="grid gap-px border bg-border sm:grid-cols-2 xl:grid-cols-3">
      {trends.map((t) => {
        const vals = t.points.filter((p) => p.index !== null);
        const last = vals.at(-1)?.index ?? null;
        const change = last === null ? null : last - 100;
        const tone = change === null ? "text-muted-foreground" : change < 0 ? "text-positive" : change > 0 ? "text-negative" : "text-muted-foreground";
        return (
          <figure key={t.brand} className="bg-background p-4">
            <figcaption className="mb-2 flex items-baseline justify-between gap-3">
              <span className="text-sm">{t.brand}</span>
              <span className={`tnum text-xs ${tone}`}>{change === null ? "—" : `${formatPct(change, { sign: true })} since ${monthLabel(vals[0].month)}`}</span>
            </figcaption>
            <div className="h-24" role="img" aria-label={`${t.brand} asking-price index, ${change === null ? "no data" : formatPct(change, { sign: true })} over the period`}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={t.points} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
                  <XAxis dataKey="month" hide />
                  <YAxis hide domain={["dataMin - 2", "dataMax + 2"]} />
                  <ReferenceLine y={100} stroke="var(--border)" strokeDasharray="2 3" />
                  <Tooltip
                    cursor={{ stroke: "var(--border)" }}
                    contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 4, fontSize: 12 }}
                    labelStyle={{ color: "var(--muted-foreground)" }}
                    labelFormatter={(m) => monthLabel(String(m))}
                    formatter={(v) => [Number(v).toFixed(1), "Index"]}
                  />
                  <Line type="monotone" dataKey="index" stroke="var(--gold)" strokeWidth={1.5} dot={false} connectNulls isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </figure>
        );
      })}
    </div>
  );
}
