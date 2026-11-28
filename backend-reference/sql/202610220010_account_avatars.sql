begin;
-- Avatars are separate from private profile records: never expose email or auth metadata.
create table if not exists public.roy_top_avatars (
 user_id uuid primary key references auth.users(id) on delete cascade,
 avatar_data text not null,
 constraint roy_avatar_small_raster check (
  octet_length(avatar_data) between 40 and 22000
  and avatar_data ~ '^data:image/(webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$'
 )
);
alter table public.roy_top_avatars enable row level security;
revoke all on public.roy_top_avatars from anon,authenticated;
grant select on public.roy_top_avatars to anon,authenticated;
grant insert(user_id,avatar_data),update(user_id,avatar_data),delete on public.roy_top_avatars to authenticated;
drop policy if exists roy_avatar_read on public.roy_top_avatars;
create policy roy_avatar_read on public.roy_top_avatars for select to anon,authenticated using(true);
drop policy if exists roy_avatar_insert on public.roy_top_avatars;
create policy roy_avatar_insert on public.roy_top_avatars for insert to authenticated
 with check(user_id=(select auth.uid()) and (select public.roy_top_has_verified_email()));
drop policy if exists roy_avatar_update on public.roy_top_avatars;
create policy roy_avatar_update on public.roy_top_avatars for update to authenticated
 using(user_id=(select auth.uid()) and (select public.roy_top_has_verified_email()))
 with check(user_id=(select auth.uid()) and (select public.roy_top_has_verified_email()));
drop policy if exists roy_avatar_delete on public.roy_top_avatars;
create policy roy_avatar_delete on public.roy_top_avatars for delete to authenticated
 using(user_id=(select auth.uid()) and (select public.roy_top_has_verified_email()));
commit;
