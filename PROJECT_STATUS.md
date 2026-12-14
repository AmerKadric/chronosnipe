# Project status

Last updated: 2026-12-14.

## Done

- **App shell and design system**: charcoal and ivory themes with champagne-gold accents, editorial serif headings, light/dark toggle, responsive sidebar and mobile navigation, global search (`/` to focus), skeleton loaders, empty and error states, 404.
- **Pages**: Overview, Explore (URL-driven filters, grid/table, pagination, shareable searches), watch detail, Live Deals, Market Intelligence, Watchlist, Price Alerts, My Collection, Compare, Retailers, Settings, Admin, Login, Unsubscribe.
- **Data model**: four Supabase migrations with RLS on every table, a private photo bucket, a trigger that blocks role escalation, and job RPCs.
- **Ingestion**: eBay Browse adapter, WatchCharts valuation client, partner/affiliate feed adapter (JSON or CSV), CSV import, manual entry. Planned retailers are listed with their status and are not scraped.
- **Matching**: reference-first matching with brand-specific normalisation, variant conflict penalties (dial, size, movement), exclusion of accessories/parts/counterfeits, review queue below 0.85 confidence, duplicate grouping.
- **Pricing and scoring**: segment-aware comparisons, landed cost (shipping, tax only where known), carry-forward daily history, transparent 0–100 deal score with "Not scored" when data is thin.
- **Alerts**: six alert types, cooldowns, deterministic dedupe keys with a unique index, row-locked email delivery, digests, one-click unsubscribe.
- **Jobs**: authenticated cron endpoint (daily via `vercel.json`, for Vercel Hobby; six-hourly on Pro), per-provider intervals, time budget, isolated per-watch failures, provider health tracking.
- **Demo mode**: real catalog with clearly labeled synthetic retailers and prices when Supabase is not configured.
- **Tests**: 94 unit tests across matching, pricing, scoring, alerts, providers, ingestion, explore filters, demo data and redirect safety.
- **Docs**: README (setup, migrations, providers, cron, deployment, costs), `.env.example`, generated `supabase/seed.sql`.

## Not done / next steps

1. **Run against a real Supabase project.** The signed-in flows (watchlist, alerts, collection, settings, admin actions, photo upload, magic link) typecheck and build but have not been exercised against a live database. Docker was not available, so the migrations and RLS policies have not been applied or tested end to end. First steps: `supabase start`, `supabase db reset`, sign in, promote an admin, and click through every personal and admin page.
2. **RLS tests.** Add pgTAP tests under `supabase/tests/` covering: owner-only user data, admin-only writes, the role-escalation trigger, the `alert_events.read_at` column grant, and storage folder policies.
3. **eBay credentials.** The adapter follows eBay's documented Browse API and is covered by tests with mocked responses, but has not been run with real keys.
4. **WatchCharts field names.** The valuation response mapping is based on the public API description; confirm the field names with a licensed key before relying on it.
5. **Catalog verification.** Six of the 17 references are marked unverified because their manufacturer pages could not be confirmed while building: Tissot T137.410.11.041.00, T127.407.11.041.00, T127.410.11.041.00, Seiko SRPD51, Citizen NJ0150-81L and BN0150-28E. Only three MSRPs are recorded (Seiko SSC813 $725, SRPB41 $475, Hamilton H69439931 $675, read on 2026-12-14). Admins should verify the rest from manufacturer sites. Watch images are not included (licensing); the UI draws a neutral dial illustration instead.
6. **Inactive watches in Admin.** The admin catalog lists active watches only (it reuses the public market view). A watch set to inactive disappears from that list and must be re-activated in the database. Add an "include inactive" query.
7. **Integration and end-to-end tests.** No Playwright suite yet. Priorities: explore filters → detail → save to watchlist; alert creation → simulated sync → event; admin CSV import → review → approve.

## Known limitations

- **Asking prices only.** No completed-sale data is connected. Market pages say so wherever prices appear.
- **Rate limiting is in-memory** (per serverless instance). It slows abuse but is not a global limit. Use a shared store (e.g. Upstash Redis or a Postgres table) for strict limits.
- **Full-load data access.** Pages load all active listings and three years of history per request, then compute in memory. That is fine for the seeded catalog (tens of references) but should move to SQL views or RPCs and pagination past a few thousand listings.
- **Delisting detection** applies only to providers that return complete result sets (eBay searches by reference). Feeds and CSV imports do not mark missing items out of stock.
- **Currency.** Prices are stored with their currency, but scoring and stats assume a single currency (USD). There is no FX conversion.
- **Tax estimates** use the rate a user enters, and only where the retailer is known to collect sales tax. They are not a tax calculation.
- **Vercel Hobby** allows only daily cron jobs, so prices are checked once a day. Six-hourly checks need Pro or an external scheduler calling `/api/cron/sync`.
- **Paid plans** are intentionally not implemented. Limits (200 watchlist items, 50 active alerts) are in place for future tiers.
