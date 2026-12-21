-- Visits: one row each time a member opens a part of the site (home, the forum, a thread, the members' list,
-- the millionaire, the birthday page, her account). The team reads them in ניהול › פעילות and on each member's
-- page (the owner, 21.12: «כמה נכנסה וכו׳» + «דשבורד כללי כמה נכנסו לכל חלק, מה בשימוש»).
create table if not exists public.visits (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  area text not null,
  at timestamptz not null default now()
);
create index if not exists visits_user_at_idx on public.visits (user_id, at desc);
create index if not exists visits_at_idx on public.visits (at desc);
alter table public.visits enable row level security;
drop policy if exists "visits read" on public.visits;
create policy "visits read" on public.visits for select using (public.is_admin());

-- Recorded through record_visit() when a page of the member area renders; never written directly.
-- The same part opened again within a minute (a refresh, a double render) is not a new visit.
create or replace function public.record_visit(a text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null or not (public.is_active() or public.is_admin()) then return; end if;
  if a is null or a = '' or length(a) > 32 then return; end if;
  if exists (select 1 from public.visits v where v.user_id = auth.uid() and v.area = a and v.at > now() - interval '60 seconds') then return; end if;
  insert into public.visits (user_id, area) values (auth.uid(), a);
end
$$;
revoke all on function public.record_visit(text) from public;
grant execute on function public.record_visit(text) to authenticated;

-- The team's reader (service role only): per member and part – visits, entries, active days, first and last visit;
-- the rows with area = null are the member's totals across all parts. An «entry» is a visit after thirty quiet
-- minutes (or her first one ever); the quiet gap is measured over the whole history, the counts over the range.
create or replace function public.visit_stats(since timestamptz default null, uid uuid default null)
returns table (user_id uuid, area text, visits bigint, entries bigint, days bigint, first_at timestamptz, last_at timestamptz)
language sql stable security definer set search_path = public as $$
  with v as (
    select v.user_id, v.area, v.at,
      (lag(v.at) over (partition by v.user_id order by v.at) is null
        or v.at - lag(v.at) over (partition by v.user_id order by v.at) > interval '30 minutes') as fresh
    from public.visits v
    where uid is null or v.user_id = uid
  )
  select v.user_id, v.area, count(*), count(*) filter (where v.fresh),
    count(distinct (v.at at time zone 'Asia/Jerusalem')::date), min(v.at), max(v.at)
  from v
  where since is null or v.at >= since
  group by grouping sets ((v.user_id, v.area), (v.user_id));
$$;
revoke all on function public.visit_stats(timestamptz, uuid) from public;
grant execute on function public.visit_stats(timestamptz, uuid) to service_role;
