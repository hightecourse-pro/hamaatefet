-- Round 8 (the owner, 16.12): who viewed a thread, replies to a specific comment
-- (WhatsApp style), the members' list with «המיליונים שלה», per-section form
-- wording + a discussion window, the team's question-and-answer format, and the
-- «אִימוּגִ'י» of the week beside the forum.

-- ───────────────────────── thread views: one row per member per thread ─────────────────────────
create table if not exists public.post_views (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  first_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table public.post_views enable row level security;
-- The count is for the thread's author and the team: they read every row; a member reads only her own.
drop policy if exists "views read" on public.post_views;
create policy "views read" on public.post_views for select
  using (user_id = auth.uid() or public.is_admin() or exists (select 1 from public.posts p where p.id = post_id and p.author_id = auth.uid()));

-- Recorded through record_post_view() when a thread page opens; never written directly.
create or replace function public.record_post_view(pid uuid) returns void
language sql volatile security definer set search_path = public as $$
  insert into public.post_views (post_id, user_id)
  select pid, auth.uid()
  where auth.uid() is not null and (public.is_active() or public.is_admin())
    and exists (select 1 from public.posts p where p.id = pid)
  on conflict do nothing;
$$;
revoke all on function public.record_post_view(uuid) from public;
grant execute on function public.record_post_view(uuid) to authenticated;

-- ───────────────────────── replies to a specific comment ─────────────────────────
alter table public.comments add column if not exists reply_to uuid references public.comments (id) on delete set null;
create index if not exists comments_reply_to_idx on public.comments (reply_to);

-- ───────────────────────── sections: the form's own title + submit wording, a discussion window ─────────────────────────
alter table public.forum_sections
  add column if not exists action_title text not null default '',
  add column if not exists action_submit text not null default '',
  add column if not exists discussion_days int;
alter table public.forum_sections drop constraint if exists forum_sections_discussion_days_check;
alter table public.forum_sections add constraint forum_sections_discussion_days_check
  check (discussion_days is null or (discussion_days between 1 and 365));
comment on column public.forum_sections.action_title is 'Title of the member form (thread / question / request); empty = the default wording';
comment on column public.forum_sections.action_submit is 'Submit button of the member form; empty = the default wording';
comment on column public.forum_sections.discussion_days is 'A thread opened here takes comments for this many days (closes_at); null = no limit';

-- ───────────────────────── posts: the question-and-answer format, a closing time ─────────────────────────
alter table public.posts
  add column if not exists kind text not null default 'thread',
  add column if not exists answer text not null default '',
  add column if not exists answer_by text not null default '',
  add column if not exists closes_at timestamptz;
alter table public.posts drop constraint if exists posts_kind_check;
alter table public.posts add constraint posts_kind_check check (kind in ('thread', 'qa'));
comment on column public.posts.kind is 'thread = a discussion; qa = the team''s question-and-answer (title + body = the question, answer = the expert''s reply)';
comment on column public.posts.closes_at is 'After this moment only the team may comment; null = open';

-- Members open plain threads only (never a Q&A), as before only in "members" sections.
drop policy if exists "posts insert" on public.posts;
create policy "posts insert" on public.posts for insert
  with check (
    author_id = auth.uid() and (
      public.is_admin()
      or (
        public.is_active()
        and not pinned
        and status = 'published'
        and kind = 'thread'
        and exists (select 1 from public.forum_sections s where s.id = section_id and s.visible and s.post_mode = 'members')
      )
    )
  );

-- A closed thread takes comments from the team only.
drop policy if exists "comments insert" on public.comments;
create policy "comments insert" on public.comments for insert
  with check (public.is_active() and author_id = auth.uid() and exists (
    select 1 from public.posts p where p.id = post_id and p.status = 'published'
      and (public.is_admin() or p.closes_at is null or p.closes_at > now())
  ));

-- The feed carries the new columns and the view count (complete for the author and the team – RLS above).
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
    (select count(*) from public.post_views v where v.post_id = p.id and v.user_id <> p.author_id)::int as view_count,
    exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid()) as liked_by_me,
    greatest(p.created_at, coalesce((select max(c.created_at) from public.comments c where c.post_id = p.id), p.created_at)) as last_activity_at
  from public.posts p
  join public.forum_sections s on s.id = p.section_id
  left join public.member_directory m on m.id = p.author_id;
grant select on public.post_feed to authenticated;

-- ───────────────────────── the members' list: who sees the cheques ─────────────────────────
-- all = every member sees «המיליונים שלה» next to a name; admin = the team only. The owner decides in ניהול › משתתפות.
insert into public.settings (key, value) values ('members_cheques', '{"visibility": "admin"}'::jsonb)
  on conflict (key) do nothing;

-- ───────────────────────── «אִימוּגִ'י» of the week ─────────────────────────
create table if not exists public.emoji_weeks (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  symbol text not null,
  name text not null,
  description text not null default '',
  poem text not null default '',
  image_path text not null default '',
  song_title text not null default '',
  song_url text not null default '',
  animate boolean not null default true,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists emoji_weeks_week_idx on public.emoji_weeks (week_start desc);
drop trigger if exists emoji_weeks_touch on public.emoji_weeks;
create trigger emoji_weeks_touch before update on public.emoji_weeks
  for each row execute function public.touch_updated_at();
alter table public.emoji_weeks enable row level security;
drop policy if exists "emoji read" on public.emoji_weeks;
create policy "emoji read" on public.emoji_weeks for select
  using (public.is_admin() or (public.is_active() and published and week_start <= (now() at time zone 'Asia/Jerusalem')::date));
drop policy if exists "emoji admin" on public.emoji_weeks;
create policy "emoji admin" on public.emoji_weeks for all using (public.is_admin()) with check (public.is_admin());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('emoji', 'emoji', true, 2097152, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;
drop policy if exists "emoji images read" on storage.objects;
create policy "emoji images read" on storage.objects for select using (bucket_id = 'emoji');
