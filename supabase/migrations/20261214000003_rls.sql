-- Row Level Security.
-- Principles:
--   * Catalog / market data is world-readable, writable only by admins (or the
--     service role used by scheduled jobs, which bypasses RLS).
--   * Every user-owned row is readable and writable only by its owner.
--   * Ingestion internals (sync logs, match reviews) are admin-only.

alter table public.profiles enable row level security;
alter table public.brands enable row level security;
alter table public.watches enable row level security;
alter table public.watch_specifications enable row level security;
alter table public.retailers enable row level security;
alter table public.data_providers enable row level security;
alter table public.listings enable row level security;
alter table public.price_history enable row level security;
alter table public.provider_sync_logs enable row level security;
alter table public.product_match_reviews enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.watchlists enable row level security;
alter table public.watchlist_items enable row level security;
alter table public.price_alerts enable row level security;
alter table public.alert_events enable row level security;
alter table public.collections enable row level security;
alter table public.collection_items enable row level security;

-- Profiles ------------------------------------------------------------------
create policy "profiles: owner reads" on public.profiles
  for select using (id = auth.uid() or public.is_admin());
create policy "profiles: owner updates" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- Users may not promote themselves: role / plan changes are admin-only.
create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Runs as the invoking role (not security definer): end users arrive as
  -- 'authenticated'; the service role and SQL editor are allowed through.
  if (new.role is distinct from old.role or new.plan is distinct from old.plan)
     and current_user in ('authenticated', 'anon')
     and not public.is_admin() then
    raise exception 'insufficient privileges to change role or plan';
  end if;
  return new;
end;
$$;
create trigger profiles_protect_privileges before update on public.profiles
  for each row execute function public.protect_profile_privileges();

-- Public catalog & market data ---------------------------------------------
create policy "brands: public read" on public.brands for select using (true);
create policy "brands: admin write" on public.brands for all using (public.is_admin()) with check (public.is_admin());

create policy "watches: public read" on public.watches for select using (is_active or public.is_admin());
create policy "watches: admin write" on public.watches for all using (public.is_admin()) with check (public.is_admin());

create policy "specs: public read" on public.watch_specifications for select using (true);
create policy "specs: admin write" on public.watch_specifications for all using (public.is_admin()) with check (public.is_admin());

create policy "retailers: public read" on public.retailers for select using (is_active or public.is_admin());
create policy "retailers: admin write" on public.retailers for all using (public.is_admin()) with check (public.is_admin());

create policy "providers: public read" on public.data_providers for select using (true);
create policy "providers: admin write" on public.data_providers for all using (public.is_admin()) with check (public.is_admin());

create policy "listings: public read" on public.listings for select using (not is_excluded or public.is_admin());
create policy "listings: admin write" on public.listings for all using (public.is_admin()) with check (public.is_admin());

create policy "price_history: public read" on public.price_history for select using (true);
create policy "price_history: admin write" on public.price_history for all using (public.is_admin()) with check (public.is_admin());

-- Ingestion internals (admin only) -----------------------------------------
create policy "sync logs: admin" on public.provider_sync_logs for all using (public.is_admin()) with check (public.is_admin());
create policy "match reviews: admin" on public.product_match_reviews for all using (public.is_admin()) with check (public.is_admin());

-- User-owned data -------------------------------------------------------------
create policy "notification prefs: owner" on public.notification_preferences
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "watchlists: owner" on public.watchlists
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "watchlist items: owner" on public.watchlist_items
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "alerts: owner" on public.price_alerts
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Users read and mark-as-read their events; only the service role creates them.
create policy "alert events: owner reads" on public.alert_events
  for select using (user_id = auth.uid());
create policy "alert events: owner marks read" on public.alert_events
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "collections: owner" on public.collections
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "collection items: owner" on public.collection_items
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Storage: users may only touch objects under their own folder.
create policy "collection photos: owner read" on storage.objects
  for select using (bucket_id = 'collection-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "collection photos: owner write" on storage.objects
  for insert with check (bucket_id = 'collection-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "collection photos: owner delete" on storage.objects
  for delete using (bucket_id = 'collection-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- Column-level hardening: alert_events.read_at is the only user-updatable column.
revoke update on public.alert_events from authenticated;
grant update (read_at) on public.alert_events to authenticated;

-- ---------------------------------------------------------------------------
-- Read models (security_invoker so RLS of the caller applies)
-- ---------------------------------------------------------------------------
create or replace view public.watch_market_summary
with (security_invoker = true) as
select
  w.id as watch_id,
  count(l.id) filter (where l.availability <> 'out_of_stock') as active_listings,
  min(l.price) filter (where l.availability <> 'out_of_stock') as lowest_price,
  percentile_cont(0.5) within group (order by l.price) filter (where l.availability <> 'out_of_stock') as median_price,
  max(l.last_checked_at) as last_checked_at
from public.watches w
left join public.listings l on l.watch_id = w.id and not l.is_excluded
group by w.id;
