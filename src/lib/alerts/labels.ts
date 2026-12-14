import type { AlertKind } from "@/lib/domain/types";

export const ALERT_KIND_LABEL: Record<AlertKind, string> = {
  below_target: "Price drops below a target",
  percent_drop: "Price drops by a percentage",
  new_low: "New lowest observed price",
  back_in_stock: "Back in stock",
  new_listing: "New listing appears",
  preferred_retailer_deal: "Strong deal from a preferred retailer",
};
