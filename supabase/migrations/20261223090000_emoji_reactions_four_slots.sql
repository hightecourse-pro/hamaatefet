-- Round 14, the owner's look (23.12): four reaction icons instead of five – 🤔 «מתלבטת» is gone.
-- (The caption line above the icons went too; that is UI only.)
delete from public.emoji_reactions where slot = 5;
alter table public.emoji_reactions drop constraint if exists emoji_reactions_slot_check;
alter table public.emoji_reactions add constraint emoji_reactions_slot_check check (slot between 1 and 4);

-- s = 1..4 sets or replaces her icon, anything else takes it back.
create or replace function public.react_emoji(wid uuid, s int) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null or not (public.is_active() or public.is_admin()) then return; end if;
  if not exists (select 1 from public.emoji_weeks w where w.id = wid and w.published) then return; end if;
  if s is null or s < 1 or s > 4 then
    delete from public.emoji_reactions where week_id = wid and user_id = auth.uid();
    return;
  end if;
  insert into public.emoji_reactions (week_id, user_id, slot) values (wid, auth.uid(), s)
  on conflict (week_id, user_id) do update set slot = excluded.slot, at = now();
end
$$;
revoke all on function public.react_emoji(uuid, int) from public, anon;
grant execute on function public.react_emoji(uuid, int) to authenticated;
