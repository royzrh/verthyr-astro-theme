begin;

create table if not exists public.roy_top_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null check (nickname = btrim(nickname) and char_length(nickname) between 1 and 40),
  created_at timestamptz not null default now()
);
alter table public.roy_top_profiles enable row level security;
revoke all on public.roy_top_profiles from anon, authenticated;
grant select on public.roy_top_profiles to authenticated;
grant insert (user_id, nickname) on public.roy_top_profiles to authenticated;
drop policy if exists roy_top_profile_read on public.roy_top_profiles;
create policy roy_top_profile_read on public.roy_top_profiles for select to authenticated
using (user_id = (select auth.uid()));
drop policy if exists roy_top_profile_create on public.roy_top_profiles;
create policy roy_top_profile_create on public.roy_top_profiles for insert to authenticated
with check (user_id = (select auth.uid()) and (select public.roy_top_has_verified_email()));

-- Preserve each existing account's earliest comment nickname.
insert into public.roy_top_profiles (user_id, nickname)
select distinct on (user_id) user_id, btrim(author_name)
from public.roy_top_comments order by user_id, created_at, id
on conflict (user_id) do nothing;
update public.roy_top_comments c set author_name = p.nickname
from public.roy_top_profiles p where c.user_id = p.user_id;
update public.roy_top_comments set status = 'approved' where status = 'pending';
alter table public.roy_top_comments alter column status set default 'approved';

drop policy if exists roy_top_read_visible on public.roy_top_comments;
create policy roy_top_read_visible on public.roy_top_comments for select to anon, authenticated
using (status = 'approved');
drop policy if exists roy_top_insert_own on public.roy_top_comments;
create policy roy_top_insert_own on public.roy_top_comments for insert to authenticated
with check ((select auth.uid()) = user_id and (select public.roy_top_has_verified_email()) and status = 'approved');

create or replace function public.roy_top_comment_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is distinct from auth.uid() or not public.roy_top_has_verified_email() then
    raise exception using errcode = '42501', message = 'A verified email account is required';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 0));
  select nickname into new.author_name from public.roy_top_profiles where user_id = new.user_id;
  if new.author_name is null then
    raise exception using errcode = '23514', message = 'Set your account nickname first';
  end if;
  if exists (
    select 1 from public.roy_top_comments
    where user_id = new.user_id and created_at > clock_timestamp() - interval '30 seconds'
  ) or (
    select count(*) from public.roy_top_comments
    where user_id = new.user_id and created_at > clock_timestamp() - interval '1 hour'
  ) >= 20 then
    raise exception using errcode = 'P0001', message = 'Comment rate limit reached';
  end if;
  new.body := btrim(new.body);
  new.status := 'approved';
  return new;
end;
$$;
revoke all on function public.roy_top_comment_limit() from public, anon, authenticated;

commit;
