begin;

create table if not exists public.roy_site_admin_emails(email text primary key);
revoke all on public.roy_site_admin_emails from public, anon, authenticated;
alter table public.roy_site_admin_emails enable row level security;
insert into public.roy_site_admin_emails(email) values
 ('admin@example.invalid'),('admin@example.invalid'),('admin@example.invalid') on conflict do nothing;
create or replace function public.roy_site_is_admin()
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u join public.roy_site_admin_emails a on a.email=lower(u.email)
 where u.id=auth.uid() and u.email_confirmed_at is not null);
$$;
revoke all on function public.roy_site_is_admin() from public;
grant execute on function public.roy_site_is_admin() to anon,authenticated;

create table if not exists public.roy_photo_messages(
 id text primary key default gen_random_uuid()::text,
 user_id uuid references auth.users(id) on delete set null,
 name text not null default '', message text not null check(char_length(message) between 1 and 6000),
 theme text not null default 'classic' check(theme in ('classic','vintage','cyanotype')),
 private boolean not null default false, pinned boolean not null default false,
 likes integer not null default 0 check(likes>=0),
 date text not null default to_char(now() at time zone 'Asia/Shanghai','YYYY.MM.DD'),
 time text not null default to_char(now() at time zone 'Asia/Shanghai','HH24:MI'),
 city text not null default '', weather text not null default '', temp double precision,
 created_at timestamptz not null default now(), deleted_at timestamptz,
 legacy_id text unique, legacy_data jsonb
);
create table if not exists public.roy_photo_replies(
 id text primary key default gen_random_uuid()::text,
 message_id text not null references public.roy_photo_messages(id),
 user_id uuid references auth.users(id) on delete set null,
 name text not null default '', message text not null check(char_length(message) between 1 and 6000),
 private boolean not null default false, reply_to text not null default '',
 date text not null default to_char(now() at time zone 'Asia/Shanghai','YYYY.MM.DD'),
 time text not null default to_char(now() at time zone 'Asia/Shanghai','HH24:MI'),
 created_at timestamptz not null default now(), deleted_at timestamptz,
 legacy_id text unique, legacy_data jsonb
);
create table if not exists public.roy_photo_likes(
 message_id text references public.roy_photo_messages(id), user_id uuid references auth.users(id),
 primary key(message_id,user_id)
);
create index if not exists roy_photo_messages_date on public.roy_photo_messages(created_at desc,id);
create index if not exists roy_photo_replies_parent on public.roy_photo_replies(message_id,created_at,id);
alter table public.roy_photo_messages enable row level security;
alter table public.roy_photo_replies enable row level security;
alter table public.roy_photo_likes enable row level security;
revoke all on public.roy_photo_messages,public.roy_photo_replies,public.roy_photo_likes from public,anon,authenticated;
-- Raw legacy payloads may contain private migration metadata and are never exposed.
grant select(id,user_id,name,message,theme,private,pinned,likes,date,time,city,weather,temp,created_at,deleted_at) on public.roy_photo_messages to anon,authenticated;
grant select(id,message_id,user_id,name,message,private,reply_to,date,time,created_at,deleted_at) on public.roy_photo_replies to anon,authenticated;
grant insert(user_id,message,theme,private,city,weather,temp) on public.roy_photo_messages to authenticated;
grant insert(message_id,user_id,message,private) on public.roy_photo_replies to authenticated;

drop policy if exists photo_read on public.roy_photo_messages;
create policy photo_read on public.roy_photo_messages for select to anon,authenticated using
 (deleted_at is null and (not private or user_id=auth.uid() or public.roy_site_is_admin()));
drop policy if exists photo_insert on public.roy_photo_messages;
create policy photo_insert on public.roy_photo_messages for insert to authenticated with check
 (user_id=auth.uid() and public.roy_top_has_verified_email());
drop policy if exists photo_reply_read on public.roy_photo_replies;
create policy photo_reply_read on public.roy_photo_replies for select to anon,authenticated using
 (deleted_at is null and exists(select 1 from public.roy_photo_messages p where p.id=message_id and p.deleted_at is null
 and (not public.roy_photo_replies.private or public.roy_photo_replies.user_id=auth.uid() or p.user_id=auth.uid() or public.roy_site_is_admin())));
drop policy if exists photo_reply_insert on public.roy_photo_replies;
create policy photo_reply_insert on public.roy_photo_replies for insert to authenticated with check
 (user_id=auth.uid() and public.roy_top_has_verified_email() and exists(select 1 from public.roy_photo_messages p where p.id=message_id and p.deleted_at is null));

create or replace function public.roy_photo_before_post()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 -- Only trusted SQL imports can set legacy_id; API column grants prevent that.
 if auth.uid() is null and new.legacy_id is not null then return new; end if;
 if new.user_id is distinct from auth.uid() or not public.roy_top_has_verified_email() then
  raise exception using errcode='42501',message='Verified email required'; end if;
 select nickname into new.name from public.roy_top_profiles where user_id=auth.uid();
 if new.name is null then raise exception using errcode='23514',message='Set account nickname first'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text,1));
 if (select count(*) from (select created_at from public.roy_photo_messages where user_id=auth.uid()
 union all select created_at from public.roy_photo_replies where user_id=auth.uid()) x where created_at>clock_timestamp()-interval '1 hour')>=20
 or exists(select 1 from (select created_at from public.roy_photo_messages where user_id=auth.uid()
 union all select created_at from public.roy_photo_replies where user_id=auth.uid()) x where created_at>clock_timestamp()-interval '30 seconds') then
 raise exception using errcode='P0001',message='Posting too frequently'; end if;
 new.message:=btrim(new.message);
 if TG_TABLE_NAME='roy_photo_replies' then
  select name into new.reply_to from public.roy_photo_messages where id=new.message_id and deleted_at is null
   and (not private or user_id=auth.uid() or public.roy_site_is_admin());
  if new.reply_to is null then raise exception using errcode='42501',message='Reply target unavailable'; end if;
 end if;
 return new;
end $$;
revoke all on function public.roy_photo_before_post() from public,anon,authenticated;
drop trigger if exists photo_before_post on public.roy_photo_messages;
create trigger photo_before_post before insert on public.roy_photo_messages for each row execute function public.roy_photo_before_post();
drop trigger if exists photo_before_post on public.roy_photo_replies;
create trigger photo_before_post before insert on public.roy_photo_replies for each row execute function public.roy_photo_before_post();

create or replace function public.roy_photo_manage(target_id text, action text, value boolean default null)
returns void language plpgsql security definer set search_path='' as $$
declare owner_id uuid;
begin
 if not public.roy_top_has_verified_email() then raise exception using errcode='42501',message='Sign in first'; end if;
 select user_id into owner_id from public.roy_photo_messages where id=target_id and deleted_at is null;
 if not found then raise exception using errcode='P0002',message='Message unavailable'; end if;
 if action='delete' and (owner_id=auth.uid() or public.roy_site_is_admin()) then
  update public.roy_photo_messages set deleted_at=now() where id=target_id;
 elsif action='pin' and public.roy_site_is_admin() then
  update public.roy_photo_messages set pinned=coalesce(value,false) where id=target_id;
 else raise exception using errcode='42501',message='Administrator required'; end if;
end $$;
create or replace function public.roy_photo_clear()
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.roy_site_is_admin() then raise exception using errcode='42501',message='Administrator required'; end if;
 update public.roy_photo_messages set deleted_at=now() where deleted_at is null;
end $$;
create or replace function public.roy_photo_like(target_id text)
returns integer language plpgsql security definer set search_path='' as $$
declare result integer;
begin
 if not public.roy_top_has_verified_email() then raise exception using errcode='42501',message='Sign in first'; end if;
 perform 1 from public.roy_photo_messages where id=target_id and deleted_at is null
 and (not private or user_id=auth.uid() or public.roy_site_is_admin()) for update;
 if not found then raise exception using errcode='42501',message='Message unavailable'; end if;
 insert into public.roy_photo_likes values(target_id,auth.uid()) on conflict do nothing;
 if found then update public.roy_photo_messages set likes=likes+1 where id=target_id; end if;
 select likes into result from public.roy_photo_messages where id=target_id;
 return result;
end $$;
revoke all on function public.roy_photo_manage(text,text,boolean),public.roy_photo_clear(),public.roy_photo_like(text) from public,anon;
grant execute on function public.roy_photo_manage(text,text,boolean),public.roy_photo_clear(),public.roy_photo_like(text) to authenticated;
commit;
