-- ChronoSniper core schema
-- Catalog, retailers, listings, price history, ingestion bookkeeping.

create extension if not exists "pgcrypto";
create extension if not exists "citext";

-- ---------------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------------
create type public.movement_type as enum ('automatic', 'manual', 'quartz', 'solar', 'spring_drive', 'mechaquartz', 'kinetic');
create type public.listing_condition as enum ('new', 'unworn', 'pre_owned_excellent', 'pre_owned_good', 'pre_owned_fair', 'unknown');
create type public.seller_type as enum ('authorized_dealer', 'brand_boutique', 'grey_market', 'pre_owned_dealer', 'private_seller', 'marketplace');
create type public.warranty_type as enum ('manufacturer', 'dealer', 'none', 'unknown');
create type public.availability_status as enum ('in_stock', 'limited', 'preorder', 'out_of_stock', 'unknown');
create type public.data_freshness as enum ('live', 'cached', 'stale', 'unavailable', 'demo');
create type public.verification_status as enum ('verified', 'unverified', 'disputed');
create type public.provider_kind as enum ('api', 'affiliate_feed', 'manual', 'csv', 'planned');
create type public.provider_status as enum ('healthy', 'degraded', 'failing', 'disabled', 'unconfigured');
create type public.sync_status as enum ('running', 'succeeded', 'partial', 'failed', 'skipped');
create type public.match_review_status as enum ('pending', 'approved', 'rejected');
create type public.alert_kind as enum ('below_target', 'percent_drop', 'new_low', 'back_in_stock', 'new_listing', 'preferred_retailer_deal');
create type public.app_role as enum ('user', 'admin');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  role public.app_role not null default 'user',
  currency char(3) not null default 'USD',
  region text not null default 'US' check (char_length(region) <= 8),
  -- User-supplied sales tax rate (percent) used for "estimated total" figures.
  estimated_tax_rate numeric(5, 3) check (estimated_tax_rate is null or (estimated_tax_rate >= 0 and estimated_tax_rate < 30)),
  plan text not null default 'free' check (plan in ('free', 'pro')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Create a profile + notification preferences row for every new auth user.
-- (notification_preferences is created below; function body is resolved at call time.)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  insert into public.notification_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

-- Admin check used by RLS policies. SECURITY DEFINER so it can read profiles
-- without recursing through the profiles policies.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  );
$$;

-- ---------------------------------------------------------------------------
-- Catalog
-- ---------------------------------------------------------------------------
create table public.brands (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null unique,
  aliases text[] not null default '{}',
  country text,
  website_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger brands_updated_at before update on public.brands
  for each row execute function public.set_updated_at();

create table public.watches (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  brand_id uuid not null references public.brands (id) on delete restrict,
  collection text not null,
  model text not null,
  -- Reference exactly as the manufacturer prints it, plus a normalized form used for matching.
  reference text not null,
  reference_normalized text not null,
  variant text,
  dial_color text,
  case_material text,
  bracelet_material text,
  movement_type public.movement_type,
  case_diameter_mm numeric(4, 1),
  official_msrp numeric(10, 2) check (official_msrp is null or official_msrp > 0),
  msrp_currency char(3) default 'USD',
  msrp_verified_at timestamptz,
  verification_status public.verification_status not null default 'unverified',
  verification_source text,
  image_url text,
  image_credit text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- One price history per reference: never merge variants.
  unique (brand_id, reference_normalized)
);
create index watches_brand_idx on public.watches (brand_id);
create index watches_reference_norm_idx on public.watches (reference_normalized);
create index watches_collection_idx on public.watches (collection);
create trigger watches_updated_at before update on public.watches
  for each row execute function public.set_updated_at();

create table public.watch_specifications (
  watch_id uuid primary key references public.watches (id) on delete cascade,
  caliber text,
  movement_notes text,
  power_reserve_hours numeric(5, 1),
  accuracy_spec text,
  frequency_vph integer,
  jewels smallint,
  case_thickness_mm numeric(4, 1),
  lug_to_lug_mm numeric(4, 1),
  lug_width_mm numeric(4, 1),
  crystal text,
  water_resistance_m integer,
  bracelet_details text,
  clasp text,
  complications text[] not null default '{}',
  manufacturer_warranty_years numeric(3, 1),
  source_url text,
  updated_at timestamptz not null default now()
);
create trigger watch_specifications_updated_at before update on public.watch_specifications
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Retailers & data providers
-- ---------------------------------------------------------------------------
create table public.data_providers (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9_]+$'),
  name text not null,
  kind public.provider_kind not null,
  status public.provider_status not null default 'unconfigured',
  enabled boolean not null default false,
  sync_interval_minutes integer not null default 360 check (sync_interval_minutes >= 15),
  rate_limit_per_minute integer not null default 30 check (rate_limit_per_minute > 0),
  terms_url text,
  notes text,
  last_success_at timestamptz,
  last_failure_at timestamptz,
  consecutive_failures integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger data_providers_updated_at before update on public.data_providers
  for each row execute function public.set_updated_at();

create table public.retailers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null,
  website_url text,
  seller_type public.seller_type not null,
  -- 0..1, editorial/derived reliability used by deal scoring.
  reliability_score numeric(3, 2) not null default 0.5 check (reliability_score between 0 and 1),
  authorized_brands uuid[] not null default '{}',
  ships_to text[] not null default '{US}',
  default_shipping numeric(8, 2),
  collects_sales_tax boolean,
  return_policy_days integer,
  affiliate_program text,
  provider_id uuid references public.data_providers (id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger retailers_updated_at before update on public.retailers
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Listings & price history
-- ---------------------------------------------------------------------------
create table public.listings (
  id uuid primary key default gen_random_uuid(),
  watch_id uuid references public.watches (id) on delete set null,
  retailer_id uuid not null references public.retailers (id) on delete cascade,
  provider_id uuid references public.data_providers (id) on delete set null,
  external_id text not null,
  title text not null,
  url text not null check (url ~ '^https://'),
  affiliate_url text check (affiliate_url is null or affiliate_url ~ '^https://'),
  price numeric(10, 2) not null check (price > 0),
  currency char(3) not null default 'USD',
  shipping_cost numeric(8, 2) check (shipping_cost is null or shipping_cost >= 0),
  condition public.listing_condition not null default 'unknown',
  warranty public.warranty_type not null default 'unknown',
  warranty_months integer,
  availability public.availability_status not null default 'unknown',
  freshness public.data_freshness not null default 'cached',
  raw_reference text,
  match_confidence numeric(4, 3) check (match_confidence between 0 and 1),
  is_excluded boolean not null default false,
  exclusion_reason text,
  auction_ends_at timestamptz,
  first_seen_at timestamptz not null default now(),
  last_checked_at timestamptz not null default now(),
  last_changed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (retailer_id, external_id)
);
create index listings_watch_idx on public.listings (watch_id) where not is_excluded;
create index listings_watch_price_idx on public.listings (watch_id, price) where not is_excluded and availability <> 'out_of_stock';
create index listings_last_checked_idx on public.listings (last_checked_at);
create index listings_auction_idx on public.listings (auction_ends_at) where auction_ends_at is not null;
create trigger listings_updated_at before update on public.listings
  for each row execute function public.set_updated_at();

-- Append-only observations. A row is written when a listing is first seen and
-- whenever its price or availability changes (not on every unchanged check).
create table public.price_history (
  id bigint generated always as identity primary key,
  listing_id uuid not null references public.listings (id) on delete cascade,
  watch_id uuid references public.watches (id) on delete set null,
  price numeric(10, 2) not null check (price > 0),
  currency char(3) not null default 'USD',
  availability public.availability_status not null,
  condition public.listing_condition not null,
  seller_type public.seller_type not null,
  observed_at timestamptz not null default now(),
  source text not null
);
create index price_history_watch_time_idx on public.price_history (watch_id, observed_at desc);
create index price_history_listing_time_idx on public.price_history (listing_id, observed_at desc);

-- ---------------------------------------------------------------------------
-- Ingestion bookkeeping
-- ---------------------------------------------------------------------------
create table public.provider_sync_logs (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.data_providers (id) on delete cascade,
  status public.sync_status not null default 'running',
  trigger text not null default 'schedule' check (trigger in ('schedule', 'manual', 'import')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  listings_seen integer not null default 0,
  listings_created integer not null default 0,
  listings_updated integer not null default 0,
  price_changes integer not null default 0,
  went_out_of_stock integer not null default 0,
  came_back_in_stock integer not null default 0,
  excluded integer not null default 0,
  queued_for_review integer not null default 0,
  error_count integer not null default 0,
  error_summary text,
  triggered_by uuid references auth.users (id) on delete set null
);
create index provider_sync_logs_provider_time_idx on public.provider_sync_logs (provider_id, started_at desc);

create table public.product_match_reviews (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid references public.listings (id) on delete cascade,
  provider_id uuid references public.data_providers (id) on delete set null,
  raw_title text not null,
  raw_reference text,
  raw_payload jsonb not null default '{}',
  candidate_watch_id uuid references public.watches (id) on delete set null,
  confidence numeric(4, 3),
  reasons text[] not null default '{}',
  status public.match_review_status not null default 'pending',
  resolved_watch_id uuid references public.watches (id) on delete set null,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index product_match_reviews_status_idx on public.product_match_reviews (status, created_at desc);
