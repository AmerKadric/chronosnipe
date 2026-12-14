# ChronoSniper

Watch price tracking and market intelligence. ChronoSniper follows asking prices for specific watch references across retailers and marketplaces, scores each listing against comparable offers, and tells you when a watch you want reaches your price.

Built with Next.js 16 (App Router), TypeScript, Tailwind CSS 4, shadcn/ui on Base UI, Supabase (Postgres, Auth, Storage), Recharts, Resend and Vercel Cron.

> **Data integrity.** Prices shown are asking prices observed at retailers, not completed sales. ChronoSniper never invents listings, prices, specifications or history. With no credentials it runs in a clearly labeled **demo mode** whose retailers are fictional (each named "(demo)") and whose prices are synthetic. It uses only approved APIs, affiliate feeds and manual entry, and does not scrape retailer websites.

## Contents

- [Features](#features)
- [Quick start (demo mode)](#quick-start-demo-mode)
- [Setup with Supabase](#setup-with-supabase)
- [Data sources](#data-sources)
- [Scheduled jobs](#scheduled-jobs)
- [Deploying to Vercel](#deploying-to-vercel)
- [How deal scores work](#how-deal-scores-work)
- [Security](#security)
- [Operating costs](#operating-costs)
- [Project layout](#project-layout)
- [Scripts](#scripts)

## Features

| Page | What it does |
| --- | --- |
| Overview | Market snapshot, best current deals, recent price changes, most-watched references |
| Explore Watches | Search and filter the catalog by brand, reference, price, size, movement, dial, condition, seller type, warranty and more. Filters live in the URL, so searches can be shared. |
| Watch detail | Price stats, history chart (7D–All, per market segment), retailer comparison with landed cost, specifications with sources |
| Live Deals | Listings scored 0–100 against comparable offers, with the reasoning shown |
| Market Intelligence | Brand price indexes, asking-price spread, retailer price position, movement by price band |
| Watchlist | Custom lists, target prices, priority, notes, change since saved |
| Price Alerts | Below target, % drop, new low, back in stock, new listing, preferred-retailer deal. Emailed via Resend with cooldowns and dedupe. |
| My Collection | Private record of owned watches, purchase details, service history, photos and an estimated value (labelled as asking-price based, not a resale guarantee) |
| Compare | Up to four references side by side; differences highlighted, no invented "winner" |
| Retailers | Seller type, reliability, integration status, affiliate disclosure |
| Settings | Profile, sales-tax rate for cost estimates, notification preferences |
| Admin | Provider health and manual sync, match review queue, catalog and retailer editing, manual listings, CSV import, data quality |

## Quick start (demo mode)

Requires Node.js 22.18 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000. With no environment variables, the app shows the real catalog with synthetic demo listings; sign-in and personal features are switched off and say so.

## Setup with Supabase

1. **Create a project** at [supabase.com](https://supabase.com) (or run locally with the Supabase CLI and Docker: `npx supabase start`).
2. **Apply migrations** in order, then the seed:
   ```bash
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push --include-seed   # applies supabase/migrations/* then supabase/seed.sql
   ```
   Or paste each file from `supabase/migrations/` and then `supabase/seed.sql` into the SQL editor, in filename order.
   The seed contains brands, the catalog, specifications, data providers and real retailers. It contains **no listings or prices**.
3. **Configure auth.** In Authentication → URL Configuration, set the Site URL to your app URL and add `https://<your-domain>/auth/callback**` (and `http://localhost:3000/auth/callback**` for development) to the redirect allow-list. Email magic links are the only sign-in method. Configure custom SMTP for production volumes.
4. **Environment.** Copy `.env.example` to `.env.local` and set at least `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET`.
5. **Make yourself an admin.** Sign in once, then run in the SQL editor:
   ```sql
   update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'you@example.com');
   ```
   Users cannot change their own role: a trigger blocks it.
6. **Add listings.** Configure a provider (below) or use Admin → Listings → CSV import / Manual listing.

When editing the catalog in code (`src/lib/data/catalog.ts`, `src/lib/data/sources.ts`), regenerate the seed with `npm run db:seed-sql`. The seed uses upserts and can be re-applied.

### Database overview

| Migration | Contents |
| --- | --- |
| `…01_core_schema.sql` | Enums, profiles, brands, watches, specifications, providers, retailers, listings, append-only price history, sync logs, match reviews |
| `…02_user_data.sql` | Notification preferences, watchlists, alerts, alert events (unique dedupe key), collections, private photo bucket |
| `…03_rls.sql` | Row Level Security on every table: public read for catalog and market data, admin-only writes, owner-only user data, storage policies per user folder |
| `…04_jobs.sql` | `claim_pending_alert_events` (row locking for email delivery), popularity aggregate |

## Data sources

| Source | Status | Setup |
| --- | --- | --- |
| **eBay Browse API** | Supported | Create a production keyset at [developer.ebay.com](https://developer.ebay.com), set `EBAY_CLIENT_ID` and `EBAY_CLIENT_SECRET`. Optional `EBAY_AFFILIATE_CAMPAIGN_ID` for eBay Partner Network attribution. Searches the Wristwatches category by brand and reference. |
| **WatchCharts API** | Adapter for valuation data | Requires a commercial licence. Set `WATCHCHARTS_API_KEY`. It is not a listings source and is not synced. |
| **Partner / affiliate feeds** | Supported | When a retailer or affiliate network approves you, describe the feed in `PARTNER_FEEDS` (JSON or CSV feed, field mapping). See `src/lib/providers/partner-feed.ts`. |
| **CSV import** | Supported | Admin → Listings → CSV import. Columns are listed in the dialog. |
| **Manual entry** | Supported | Admin → Listings → Manual listing. |
| Jomashop, Ashford, Chrono24, CreationWatches, Macy's | Planned | None offers a public listings API. Each needs an affiliate or partner feed agreement; once approved, connect it as a partner feed. ChronoSniper will not scrape them. |

Every listing passes through the same pipeline: URL safety check → retailer lookup → exclusion of accessories, parts, straps, boxes and counterfeits → reference-first matching against the catalog → price history written only when a price or availability changes. Matches below 0.85 confidence go to the admin review queue; different dial colours, sizes or movements are never merged into one reference.

Each listing carries a freshness label: **live** (checked within the sync window), **cached**, **stale** (not checked for 24 hours), **unavailable**, or **demo**.

## Scheduled jobs

`vercel.json` runs `GET /api/cron/sync` once a day at 09:00 UTC (`0 9 * * *`), the most often Vercel Hobby allows. On Pro, change it to `0 */6 * * *` for six-hourly checks. Each run:

1. syncs every enabled, configured provider whose interval has elapsed (per-provider interval, editable in Admin),
2. evaluates all active alerts against the changes, and
3. emails pending alert events through Resend.

The endpoint requires `Authorization: Bearer <CRON_SECRET>`; Vercel Cron sends this automatically when `CRON_SECRET` is set in the project. The route compares the token in constant time. To trigger it elsewhere:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<your-domain>/api/cron/sync
```

Alerts never double-send: each alert has a cooldown, and each event has a deterministic dedupe key with a unique index. Email delivery claims rows with `FOR UPDATE SKIP LOCKED`, so overlapping runs do not send twice. Emails include one-click unsubscribe headers (RFC 8058).

## Deploying to Vercel

1. Push the repository to GitHub and import it in Vercel.
2. Add the environment variables from `.env.example` (Production and Preview). Keep `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `RESEND_API_KEY` and provider secrets as server-only variables. Never prefix them with `NEXT_PUBLIC_`.
3. Set `NEXT_PUBLIC_SITE_URL` to the production URL and add its `/auth/callback**` to Supabase's redirect allow-list.
4. Verify a sending domain in Resend and set `ALERT_FROM_EMAIL` on it.
5. Deploy. The cron job registers from `vercel.json`. It is daily so it works on Hobby; on Pro, or with an external scheduler calling the endpoint, you can run it every six hours.

## How deal scores work

Scores are 0–100 and compare a listing only with offers in the same **market segment**: new from an authorized dealer or boutique, new grey market, or pre-owned.

| Component | Weight |
| --- | --- |
| Price vs. current comparable listings (shipping included) | 35 |
| Price vs. 90-day observed asking prices | 25 |
| Seller reliability | 10 |
| Warranty | 10 |
| Listing freshness | 10 |
| Shipping cost | 5 |
| Condition | 5 |

A score needs at least 3 other current listings in the segment, or at least 5 observations across 3 days. Without either, the listing is shown as **Not scored**. If only one price comparison is available, the score is rescaled over the available components and marked medium confidence. MSRP is never an input. Classes: Exceptional 85+, Strong 72+, Fair 58+, Average 45+, Above market below 45. Each listing's score breakdown is shown in the retailer table.

## Security

- Row Level Security on every table; user data is readable only by its owner; collections and photos are private by default (private bucket, signed URLs valid for one hour).
- The service-role key is used only by scheduled jobs and admin imports, in server-only modules.
- Admin server actions re-check the admin role, and RLS enforces it again in the database.
- Outbound provider requests are HTTPS-only, block private and loopback hosts, enforce timeouts, retry with backoff and respect `Retry-After`. Listing URLs are validated before storage and rendering.
- Sign-in, unsubscribe and provider calls are rate limited. Post-login redirects accept same-site paths only. Sign-out is POST-only with an origin check.
- Security headers (nosniff, frame denial, referrer policy, permissions policy) are set in `next.config.ts`.
- Errors shown to users never include SQL or stack details.

## Operating costs

Typical monthly costs for a small deployment (check current pricing):

| Service | Free tier | When you outgrow it |
| --- | --- | --- |
| Vercel | Hobby: free, daily cron only | Pro, about $20/user/month, allows a 6-hour cron |
| Supabase | Free: 500 MB database, 1 GB storage; pauses after a week of inactivity | Pro from about $25/month |
| Resend | Free: 3,000 emails/month, 100/day | From about $20/month |
| eBay Browse API | Free within the default call limits | Request a higher limit through eBay's application growth check |
| WatchCharts API | Paid licence | Priced by WatchCharts |

The bundled catalog has 17 references. Each sync makes roughly one eBay call per reference, which is well within free limits.

## Project layout

```
src/app/(app)/        Pages inside the app shell (overview, explore, deals, market, watchlist, …, admin)
src/app/actions/      Server actions (validated with Zod)
src/app/api/          Cron and unsubscribe route handlers
src/components/       UI: shell, common, explore, watch, market, user, admin, ui (shadcn)
src/lib/domain/       Shared types
src/lib/data/         Catalog seed, demo data, repository (Supabase or demo)
src/lib/matching/     Reference normalisation and listing matcher
src/lib/pricing/      Statistics and history series
src/lib/scoring/      Deal score
src/lib/alerts/       Alert evaluation and dedupe
src/lib/providers/    eBay, WatchCharts, partner feeds, CSV, HTTP safety, rate limiting
src/lib/ingestion/    Ingestion pipeline and Supabase store
src/lib/jobs/         Scheduled sync, alert evaluation, email delivery
supabase/             Migrations, seed, local CLI config
scripts/              Seed SQL generator
tests/                Vitest unit tests
```

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm test` | Unit tests (matching, pricing, scoring, alerts, ingestion, providers, explore) |
| `npm run check` | Lint, typecheck and tests |
| `npm run db:seed-sql` | Regenerate `supabase/seed.sql` from the catalog |

See [PROJECT_STATUS.md](PROJECT_STATUS.md) for what is finished, what is not, and known limitations.
