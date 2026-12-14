-- Helpers used by the ingestion and alert jobs (called with the service role).

-- Atomically claim pending alert events for email delivery so concurrent
-- workers never send the same email twice.
create or replace function public.claim_pending_alert_events(batch_size integer default 50)
returns setof public.alert_events
language sql
security definer
set search_path = public
as $$
  update public.alert_events e
     set email_status = 'sending'
   where e.id in (
     select id from public.alert_events
      where email_status = 'pending'
      order by created_at
      limit batch_size
      for update skip locked
   )
  returning e.*;
$$;

revoke all on function public.claim_pending_alert_events(integer) from public, anon, authenticated;

-- Price history rows a user can see for a watch, bucketed per day (lowest ask).
create or replace function public.watch_daily_low(p_watch_id uuid, p_since timestamptz)
returns table (day date, low_price numeric, observations bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select date_trunc('day', observed_at)::date as day,
         min(price) as low_price,
         count(*) as observations
    from public.price_history
   where watch_id = p_watch_id
     and observed_at >= p_since
   group by 1
   order by 1;
$$;

-- Aggregate watchlist popularity without exposing who saved what.
create or replace function public.watch_popularity(p_limit integer default 10)
returns table (watch_id uuid, saves bigint)
language sql
stable
security definer
set search_path = public
as $$
  select watch_id, count(distinct user_id) as saves
    from public.watchlist_items
   group by watch_id
  having count(distinct user_id) >= 1
   order by saves desc
   limit least(p_limit, 50);
$$;
grant execute on function public.watch_popularity(integer) to anon, authenticated;
