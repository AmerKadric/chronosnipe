import "server-only";
import { getMarketView } from "./view";

/** Lowest current ask for a watch, used as a baseline when saving or alerting. */
export async function currentLowest(watchId: string): Promise<number | null> {
  const view = await getMarketView();
  return view.summaries.get(watchId)?.lowestPrice ?? null;
}
