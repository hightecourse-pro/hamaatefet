-- visit_stats is the team's reader and must stay service-role only. Supabase's default privileges grant
-- execute on every new public function to anon and authenticated explicitly, so «revoke … from public»
-- alone (20261221090000) left it callable by any signed-in member, and by the anon key. Closed here on
-- both roles; and the function now refuses by itself when the caller is neither the service role nor a
-- team member, so a grant slip can never expose the members' visits again.
create or replace function public.visit_stats(since timestamptz default null, uid uuid default null)
returns table (user_id uuid, area text, visits bigint, entries bigint, days bigint, first_at timestamptz, last_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.is_admin() then
    raise exception 'visit_stats: team only' using errcode = '42501';
  end if;
  return query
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
end
$$;
revoke all on function public.visit_stats(timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.visit_stats(timestamptz, uuid) to service_role;

-- record_visit: signed-in members only (an anonymous call returned nothing anyway).
revoke all on function public.record_visit(text) from public, anon;
grant execute on function public.record_visit(text) to authenticated;
