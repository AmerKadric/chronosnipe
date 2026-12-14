import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { getMarketData } from "@/lib/data/repository";
import { indexMarket, scoreAll, summarize } from "./analytics";

/** Market data plus derived summaries and deal scores, computed once per request. */
export const getMarketView = cache(async () => {
  await connection(); // prices and "last checked" times are request-time values
  const data = await getMarketData();
  const now = new Date();
  const idx = indexMarket(data.listings, data.history);
  const summaries = new Map(data.watches.map((w) => [w.id, summarize(w, idx, now)]));
  const scored = scoreAll(data.watches, idx, now);
  const watchById = new Map(data.watches.map((w) => [w.id, w]));
  const watchBySlug = new Map(data.watches.map((w) => [w.slug, w]));
  return { ...data, idx, summaries, scored, watchById, watchBySlug, now };
});

export type MarketView = Awaited<ReturnType<typeof getMarketView>>;
