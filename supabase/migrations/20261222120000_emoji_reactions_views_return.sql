-- Round 14 (the team through the owner, 22.12): icon-only reactions on the emoji of the
-- week, and a thread's view counted again when a member comes back after a new comment.

-- ───────────────────────── thread views: per member, and again after a new comment ─────────────────────────
-- «N צפו» counted every member once, for ever. The team: count her again only when she returns
-- after a comment she has not seen yet (she came back for it). views = how many times she was
-- counted; last_at = her latest visit (updated on every visit, counted or not).
alter table public.post_views add column if not exists views int not null default 1;
alter table public.post_views add column if not exists last_at timestamptz not null default now();

create or replace function public.record_post_view(pid uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
declare prev timestamptz;
begin
  if auth.uid() is null or not (public.is_active() or public.is_admin()) then return; end if;
  if not exists (select 1 from public.posts p where p.id = pid) then return; end if;
  select v.last_at into prev from public.post_views v where v.post_id = pid and v.user_id = auth.uid();
  if prev is null then
    insert into public.post_views (post_id, user_id) values (pid, auth.uid()) on conflict do nothing;
  elsif exists (select 1 from public.comments c where c.post_id = pid and c.author_id <> auth.uid() and c.created_at > prev) then
    update public.post_views set views = views + 1, last_at = now() where post_id = pid and user_id = auth.uid();
  else
    update public.post_views set last_at = now() where post_id = pid and user_id = auth.uid();
  end if;
end
$$;
revoke all on function public.record_post_view(uuid) from public, anon;
grant execute on function public.record_post_view(uuid) to authenticated;

-- The feed's view_count is now the sum of those counts (the author still excluded). Same columns as before.
drop view if exists public.post_feed;
create view public.post_feed with (security_invoker = true) as
  select
    p.id, p.section_id, p.author_id, p.title, p.body, p.image_path, p.help_kind, p.status, p.pinned, p.created_at,
    p.kind, p.answer, p.answer_by, p.closes_at,
    s.key as section_key, s.name as section_name, s.color as section_color, s.tint as section_tint, s.post_mode as section_post_mode,
    coalesce(m.first_name, '') as author_first_name,
    coalesce(m.last_name, '') as author_last_name,
    (select count(*) from public.post_likes l where l.post_id = p.id)::int as like_count,
    (select count(*) from public.comments c where c.post_id = p.id)::int as comment_count,
    coalesce((select sum(v.views) from public.post_views v where v.post_id = p.id and v.user_id <> p.author_id), 0)::int as view_count,
    exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid()) as liked_by_me,
    greatest(p.created_at, coalesce((select max(c.created_at) from public.comments c where c.post_id = p.id), p.created_at)) as last_activity_at
  from public.posts p
  join public.forum_sections s on s.id = p.section_id
  left join public.member_directory m on m.id = p.author_id;
grant select on public.post_feed to authenticated;

-- ───────────────────────── icon reactions on the emoji of the week ─────────────────────────
-- One icon (slot 1–5, the symbols and their meanings live in «תוכן האתר») per member per week;
-- another icon replaces it, the same one again takes it back.
create table if not exists public.emoji_reactions (
  week_id uuid not null references public.emoji_weeks (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  slot smallint not null check (slot between 1 and 5),
  at timestamptz not null default now(),
  primary key (week_id, user_id)
);
alter table public.emoji_reactions enable row level security;
-- A member reads her own row, the team every row; the counts come through emoji_reaction_counts().
drop policy if exists "emoji reactions read" on public.emoji_reactions;
create policy "emoji reactions read" on public.emoji_reactions for select using (user_id = auth.uid() or public.is_admin());

-- Written only through react_emoji(): s = 1..5 sets or replaces her icon, s = 0 takes it back.
create or replace function public.react_emoji(wid uuid, s int) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null or not (public.is_active() or public.is_admin()) then return; end if;
  if not exists (select 1 from public.emoji_weeks w where w.id = wid and w.published) then return; end if;
  if s is null or s < 1 or s > 5 then
    delete from public.emoji_reactions where week_id = wid and user_id = auth.uid();
    return;
  end if;
  insert into public.emoji_reactions (week_id, user_id, slot) values (wid, auth.uid(), s)
  on conflict (week_id, user_id) do update set slot = excluded.slot, at = now();
end
$$;
revoke all on function public.react_emoji(uuid, int) from public, anon;
grant execute on function public.react_emoji(uuid, int) to authenticated;

-- The counts per week and icon, and whether the caller's own icon is among them. Active members and the team.
create or replace function public.emoji_reaction_counts(wids uuid[])
returns table (week_id uuid, slot int, n bigint, mine boolean)
language sql stable security definer set search_path = public as $$
  select r.week_id, r.slot::int, count(*), bool_or(r.user_id = auth.uid())
  from public.emoji_reactions r
  where r.week_id = any (wids) and auth.uid() is not null and (public.is_active() or public.is_admin())
  group by r.week_id, r.slot;
$$;
revoke all on function public.emoji_reaction_counts(uuid[]) from public, anon;
grant execute on function public.emoji_reaction_counts(uuid[]) to authenticated;
