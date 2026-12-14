"use client";

import { useMemo, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { HISTORY_RANGES, type DailyLow, type HistoryRange } from "@/lib/pricing/stats";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

const RANGE_LABEL: Record<HistoryRange, string> = { "7d": "7D", "30d": "30D", "90d": "90D", "6m": "6M", "1y": "1Y", all: "All" };
const RANGE_DAYS: Record<HistoryRange, number | null> = { "7d": 7, "30d": 30, "90d": 90, "6m": 182, "1y": 365, all: null };

export interface SegmentSeries {
  key: string;
  label: string;
  points: DailyLow[];
}

export function PriceHistoryChart({ segments, nowIso, demo }: { segments: SegmentSeries[]; nowIso: string; demo: boolean }) {
  const [range, setRange] = useState<HistoryRange>("90d");
  const [segKey, setSegKey] = useState(segments[0]?.key ?? "all");
  const seg = segments.find((s) => s.key === segKey) ?? segments[0];
  const data = useMemo(() => {
    const days = RANGE_DAYS[range];
    const start = days === null ? null : new Date(new Date(nowIso).getTime() - days * 86_400_000).toISOString().slice(0, 10);
    return (seg?.points ?? []).filter((p) => !start || p.day >= start);
  }, [seg, range, nowIso]);
  const low = data.length ? Math.min(...data.map((d) => d.low)) : null;
  const high = data.length ? Math.max(...data.map((d) => d.median)) : null;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Time range" className="flex border">
          {HISTORY_RANGES.map((r, i) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={cn("tnum px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring", i > 0 && "border-l", range === r && "bg-accent text-foreground")}
            >
              {RANGE_LABEL[r]}
            </button>
          ))}
        </div>
        {segments.length > 1 && (
          <div role="group" aria-label="Market segment" className="flex flex-wrap border">
            {segments.map((s, i) => (
              <button key={s.key} type="button" aria-pressed={segKey === s.key} onClick={() => setSegKey(s.key)} className={cn("px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring", i > 0 && "border-l", segKey === s.key && "bg-accent text-foreground")}>
                {s.label}
              </button>
            ))}
          </div>
        )}
        {low !== null && (
          <p className="tnum ml-auto text-xs text-muted-foreground">
            Range low <span className="text-foreground">{formatMoney(low)}</span> · {data.length} day{data.length === 1 ? "" : "s"} with active listings
          </p>
        )}
      </div>
      {data.length < 2 ? (
        <div className="flex h-64 items-center justify-center border border-dashed text-center text-sm text-muted-foreground">
          {data.length === 0 ? "No price observations in this range." : "Only one day of observations in this range — not enough to chart a trend."}
        </div>
      ) : (
        <div className="h-72" role="img" aria-label={`Price history: lowest observed asking price per day, ${RANGE_LABEL[range]} range, low ${formatMoney(low)}, high median ${formatMoney(high)}`}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
              <defs>
                <linearGradient id="lowFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--gold)" stopOpacity={0.18} />
                  <stop offset="100%" stopColor="var(--gold)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} minTickGap={40} tickFormatter={(d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })} />
              <YAxis tickLine={false} axisLine={false} width={56} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} domain={["auto", "auto"]} tickFormatter={(v: number) => formatMoney(v)} />
              <Tooltip
                cursor={{ stroke: "var(--border)" }}
                contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 4, fontSize: 12 }}
                labelStyle={{ color: "var(--muted-foreground)" }}
                labelFormatter={(d) => new Date(`${String(d)}T00:00:00Z`).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" })}
                formatter={(v, name) => [formatMoney(Number(v)), name === "low" ? "Lowest ask" : "Median ask"]}
              />
              <Area type="stepAfter" dataKey="low" stroke="var(--gold)" strokeWidth={1.6} fill="url(#lowFill)" isAnimationActive={false} dot={false} />
              <Line type="stepAfter" dataKey="median" stroke="var(--muted-foreground)" strokeWidth={1} strokeDasharray="3 3" dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
      <p className="mt-3 text-[0.7rem] leading-relaxed text-muted-foreground">
        <span className="mr-3 inline-flex items-center gap-1.5"><span className="h-px w-4 bg-gold" /> Lowest observed asking price</span>
        <span className="mr-3 inline-flex items-center gap-1.5"><span className="h-px w-4 border-t border-dashed border-muted-foreground" /> Median of that day’s observations</span>
        Each listing’s last observed asking price stays in effect until ChronoSniper sees it change or go out of stock; nothing before the first observation is shown. Asking prices are not completed sales.{demo && " Demo data."}
      </p>
    </div>
  );
}
