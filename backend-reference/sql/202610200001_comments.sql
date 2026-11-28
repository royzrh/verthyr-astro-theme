begin;

create table if not exists public.roy_top_comments (
  id uuid primary key default gen_random_uuid(),
  page_path text not null check (left(page_path, 1) = '/' and char_length(page_path) <= 500),
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null check (char_length(btrim(author_name)) between 1 and 40),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'approved', 'hidden'))
);
create index if not exists roy_top_comments_page_date on public.roy_top_comments(page_path, created_at desc, id desc);
create index if not exists roy_top_comments_user_date on public.roy_top_comments(user_id, created_at desc);

alter table public.roy_top_comments enable row level security;
revoke all on public.roy_top_comments from anon, authenticated;
grant select on public.roy_top_comments to anon, authenticated;
grant insert (page_path, user_id, author_name, body) on public.roy_top_comments to authenticated;
grant delete on public.roy_top_comments to authenticated;

-- Read the server-owned confirmation timestamp, never user-editable metadata.
create or replace function public.roy_top_has_verified_email()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users
    where id = (select auth.uid())
      and email_confirmed_at is not null
      and nullif(email, '') is not null
  );
$$;
revoke all on function public.roy_top_has_verified_email() from public, anon;
grant execute on function public.roy_top_has_verified_email() to authenticated;

drop policy if exists roy_top_read_visible on public.roy_top_comments;
create policy roy_top_read_visible on public.roy_top_comments
for select to anon, authenticated
using (status = 'approved' or (status = 'pending' and user_id = (select auth.uid())));

drop policy if exists roy_top_insert_own on public.roy_top_comments;
create policy roy_top_insert_own on public.roy_top_comments
for insert to authenticated
with check ((select auth.uid()) = user_id and (select public.roy_top_has_verified_email()) and status = 'pending');

drop policy if exists roy_top_delete_own on public.roy_top_comments;
create policy roy_top_delete_own on public.roy_top_comments
for delete to authenticated using ((select auth.uid()) = user_id);

-- Enforce posting limits in the database, including direct REST requests.
create or replace function public.roy_top_comment_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is distinct from auth.uid() or not public.roy_top_has_verified_email() then
    raise exception using errcode = '42501', message = 'A verified email account is required';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 0));
  if exists (
    select 1 from public.roy_top_comments
    where user_id = new.user_id and created_at > clock_timestamp() - interval '30 seconds'
  ) or (
    select count(*) from public.roy_top_comments
    where user_id = new.user_id and created_at > clock_timestamp() - interval '1 hour'
  ) >= 20 then
    raise exception using errcode = 'P0001', message = 'Comment rate limit reached';
  end if;
  new.author_name := btrim(new.author_name);
  new.body := btrim(new.body);
  return new;
end;
$$;
revoke all on function public.roy_top_comment_limit() from public, anon, authenticated;
drop trigger if exists roy_top_comment_limit on public.roy_top_comments;
create trigger roy_top_comment_limit before insert on public.roy_top_comments
for each row execute function public.roy_top_comment_limit();

commit;
