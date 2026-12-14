-- ChronoSniper user-owned data: watchlists, alerts, collections, notification preferences.

create table public.notification_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email_enabled boolean not null default true,
  digest_frequency text not null default 'instant' check (digest_frequency in ('instant', 'daily', 'weekly', 'off')),
  default_cooldown_hours integer not null default 24 check (default_cooldown_hours between 1 and 720),
  last_digest_sent_at timestamptz,
  preferred_retailer_ids uuid[] not null default '{}',
  -- Random token used by one-click unsubscribe links; rotated on demand.
  unsubscribe_token uuid not null unique default gen_random_uuid(),
  unsubscribed_at timestamptz,
  updated_at timestamptz not null default now()
);
create trigger notification_preferences_updated_at before update on public.notification_preferences
  for each row execute function public.set_updated_at();

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Watchlists
-- ---------------------------------------------------------------------------
create table public.watchlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  description text check (char_length(description) <= 280),
  is_default boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);
create unique index watchlists_one_default_per_user on public.watchlists (user_id) where is_default;
create trigger watchlists_updated_at before update on public.watchlists
  for each row execute function public.set_updated_at();

create table public.watchlist_items (
  id uuid primary key default gen_random_uuid(),
  watchlist_id uuid not null references public.watchlists (id) on delete cascade,
  -- Denormalized owner so RLS is a cheap equality check.
  user_id uuid not null references auth.users (id) on delete cascade,
  watch_id uuid not null references public.watches (id) on delete cascade,
  target_price numeric(10, 2) check (target_price is null or target_price > 0),
  priority smallint not null default 2 check (priority between 1 and 3),
  notes text check (char_length(notes) <= 2000),
  price_when_added numeric(10, 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (watchlist_id, watch_id)
);
create index watchlist_items_user_idx on public.watchlist_items (user_id);
create index watchlist_items_watch_idx on public.watchlist_items (watch_id);
create trigger watchlist_items_updated_at before update on public.watchlist_items
  for each row execute function public.set_updated_at();

-- Ensure the item's owner matches the watchlist's owner.
create or replace function public.enforce_watchlist_item_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.watchlists w where w.id = new.watchlist_id and w.user_id = new.user_id) then
    raise exception 'watchlist does not belong to user';
  end if;
  return new;
end;
$$;
create trigger watchlist_items_owner before insert or update on public.watchlist_items
  for each row execute function public.enforce_watchlist_item_owner();

-- ---------------------------------------------------------------------------
-- Price alerts
-- ---------------------------------------------------------------------------
create table public.price_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  watch_id uuid not null references public.watches (id) on delete cascade,
  kind public.alert_kind not null,
  target_price numeric(10, 2) check (target_price is null or target_price > 0),
  percent_drop numeric(5, 2) check (percent_drop is null or (percent_drop > 0 and percent_drop < 100)),
  -- Optional filters
  conditions public.listing_condition[] not null default '{}',
  seller_types public.seller_type[] not null default '{}',
  retailer_ids uuid[] not null default '{}',
  cooldown_hours integer not null default 24 check (cooldown_hours between 1 and 720),
  is_active boolean not null default true,
  last_triggered_at timestamptz,
  baseline_price numeric(10, 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint price_alerts_kind_params check (
    (kind <> 'below_target' or target_price is not null)
    and (kind <> 'percent_drop' or percent_drop is not null)
  )
);
create index price_alerts_active_idx on public.price_alerts (watch_id) where is_active;
create index price_alerts_user_idx on public.price_alerts (user_id);
create trigger price_alerts_updated_at before update on public.price_alerts
  for each row execute function public.set_updated_at();

create table public.alert_events (
  id uuid primary key default gen_random_uuid(),
  alert_id uuid not null references public.price_alerts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  listing_id uuid references public.listings (id) on delete set null,
  -- Deterministic key (alert + listing + price bucket + kind) so the same
  -- condition never produces two events.
  dedupe_key text not null unique,
  kind public.alert_kind not null,
  price numeric(10, 2),
  message text not null,
  email_status text not null default 'pending' check (email_status in ('pending', 'sending', 'sent', 'skipped', 'failed')),
  email_error text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index alert_events_user_time_idx on public.alert_events (user_id, created_at desc);
create index alert_events_pending_idx on public.alert_events (email_status) where email_status = 'pending';

-- ---------------------------------------------------------------------------
-- Collections (private by default)
-- ---------------------------------------------------------------------------
create table public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null default 'My Collection' check (char_length(name) between 1 and 60),
  is_private boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);
create trigger collections_updated_at before update on public.collections
  for each row execute function public.set_updated_at();

create table public.collection_items (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null references public.collections (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  watch_id uuid references public.watches (id) on delete set null,
  -- Free-form fields for watches not (yet) in the catalog.
  custom_brand text,
  custom_model text,
  custom_reference text,
  purchase_price numeric(10, 2) check (purchase_price is null or purchase_price >= 0),
  purchase_currency char(3) not null default 'USD',
  purchase_date date,
  purchase_location text check (char_length(purchase_location) <= 120),
  condition public.listing_condition not null default 'unknown',
  warranty_expires_on date,
  service_history jsonb not null default '[]'::jsonb,
  photo_paths text[] not null default '{}',
  notes text check (char_length(notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint collection_items_identity check (watch_id is not null or (custom_brand is not null and custom_model is not null))
);
create index collection_items_user_idx on public.collection_items (user_id);
create trigger collection_items_updated_at before update on public.collection_items
  for each row execute function public.set_updated_at();

create or replace function public.enforce_collection_item_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.collections c where c.id = new.collection_id and c.user_id = new.user_id) then
    raise exception 'collection does not belong to user';
  end if;
  return new;
end;
$$;
create trigger collection_items_owner before insert or update on public.collection_items
  for each row execute function public.enforce_collection_item_owner();

-- Private bucket for personal collection photos. Objects live under <user_id>/...
insert into storage.buckets (id, name, public)
values ('collection-photos', 'collection-photos', false)
on conflict (id) do nothing;
