// CSV parsing and import mapping for admin uploads and CSV-format partner feeds.

import { z } from "zod";
import { AVAILABILITY, CONDITIONS, SELLER_TYPES, WARRANTY_TYPES } from "@/lib/domain/types";
import { classifyCondition } from "@/lib/matching/normalize";
import { isSafeUrl } from "@/lib/security/url";
import type { ProviderListing } from "./types";

/** RFC 4180 CSV parser: quoted fields, escaped quotes, CRLF/LF, embedded newlines. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
      continue;
    }
    if (c === '"') inQuotes = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((f) => f !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f !== "")) rows.push(row);
  return rows;
}

const num = z.preprocess((v) => (v === "" || v === undefined ? undefined : Number(String(v).replace(/[$,]/g, ""))), z.number().nonnegative().optional());

export const csvRowSchema = z.object({
  external_id: z.string().min(1).max(200),
  retailer_slug: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(3).max(300),
  url: z.string().refine((u) => isSafeUrl(u), "must be a public https URL"),
  price: z.preprocess((v) => Number(String(v).replace(/[$,]/g, "")), z.number().positive().max(10_000_000)),
  currency: z.string().length(3).default("USD"),
  shipping_cost: num,
  brand: z.string().max(80).optional(),
  reference: z.string().max(80).optional(),
  condition: z.enum(CONDITIONS).optional().catch(undefined),
  seller_type: z.enum(SELLER_TYPES).optional().catch(undefined),
  warranty: z.enum(WARRANTY_TYPES).optional().catch(undefined),
  warranty_months: num,
  availability: z.enum(AVAILABILITY).default("in_stock").catch("in_stock"),
});

export const CSV_COLUMNS = Object.keys(csvRowSchema.shape);

export interface CsvImportResult {
  listings: ProviderListing[];
  errors: Array<{ line: number; message: string }>;
}

export function csvToListings(text: string, maxRows = 5000): CsvImportResult {
  const rows = parseCsv(text);
  if (rows.length === 0) return { listings: [], errors: [{ line: 1, message: "File is empty" }] };
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const missing = ["external_id", "retailer_slug", "title", "url", "price"].filter((c) => !header.includes(c));
  if (missing.length) return { listings: [], errors: [{ line: 1, message: `Missing required column(s): ${missing.join(", ")}` }] };
  const listings: ProviderListing[] = [];
  const errors: CsvImportResult["errors"] = [];
  for (let i = 1; i < rows.length && i <= maxRows; i++) {
    const obj: Record<string, string> = {};
    header.forEach((h, idx) => {
      const v = rows[i][idx]?.trim();
      if (v !== undefined && v !== "") obj[h] = v;
    });
    const parsed = csvRowSchema.safeParse(obj);
    if (!parsed.success) {
      errors.push({ line: i + 1, message: parsed.error.issues.map((iss) => `${iss.path.join(".")}: ${iss.message}`).join("; ") });
      continue;
    }
    const r = parsed.data;
    listings.push({
      externalId: r.external_id,
      retailerSlug: r.retailer_slug,
      title: r.title,
      url: r.url,
      price: r.price,
      currency: r.currency.toUpperCase(),
      shippingCost: r.shipping_cost ?? null,
      brand: r.brand ?? null,
      reference: r.reference ?? null,
      condition: r.condition ?? classifyCondition(r.title),
      sellerType: r.seller_type,
      warranty: r.warranty ?? "unknown",
      warrantyMonths: r.warranty_months ?? null,
      availability: r.availability,
    });
  }
  if (rows.length - 1 > maxRows) errors.push({ line: maxRows + 2, message: `Only the first ${maxRows} rows were processed` });
  return { listings, errors };
}
