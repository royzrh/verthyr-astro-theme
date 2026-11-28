begin;
create or replace function public.roy_blog_url_valid(value text)
returns boolean language sql immutable set search_path='' as $$
 select value is not null and char_length(value) between 10 and 2048
  and value=btrim(value) and value ~ '^https?://[A-Za-z0-9][A-Za-z0-9.:-]*(/[^[:space:]<>"\\]*)?$';
$$;
create table if not exists public.roy_top_blogs (
 user_id uuid primary key references auth.users(id) on delete cascade,
 blog_url text not null check(public.roy_blog_url_valid(blog_url))
);
alter table public.roy_top_blogs enable row level security;
revoke all on public.roy_top_blogs from public,anon,authenticated;
grant select on public.roy_top_blogs to anon,authenticated;
grant insert(user_id,blog_url),update(user_id,blog_url),delete on public.roy_top_blogs to authenticated;
drop policy if exists roy_blog_read on public.roy_top_blogs;
create policy roy_blog_read on public.roy_top_blogs for select to anon,authenticated using(true);
drop policy if exists roy_blog_insert on public.roy_top_blogs;
create policy roy_blog_insert on public.roy_top_blogs for insert to authenticated
 with check(user_id=(select auth.uid()) and (select public.roy_top_has_verified_email()));
drop policy if exists roy_blog_update on public.roy_top_blogs;
create policy roy_blog_update on public.roy_top_blogs for update to authenticated
 using(user_id=(select auth.uid()) and (select public.roy_top_has_verified_email()))
 with check(user_id=(select auth.uid()) and (select public.roy_top_has_verified_email()));
drop policy if exists roy_blog_delete on public.roy_top_blogs;
create policy roy_blog_delete on public.roy_top_blogs for delete to authenticated
 using(user_id=(select auth.uid()) and (select public.roy_top_has_verified_email()));
-- Registration metadata becomes public only after email verification.
create or replace function public.roy_capture_registration_blog()
returns trigger language plpgsql security definer set search_path='' as $$
declare address text;
begin
 if new.email_confirmed_at is not null then
  address:=new.raw_user_meta_data->>'registration_blog_url';
  if public.roy_blog_url_valid(address) then
   insert into public.roy_top_blogs(user_id,blog_url) values(new.id,address) on conflict(user_id) do nothing;
  end if;
 end if;
 return new;
end;
$$;
revoke all on function public.roy_capture_registration_blog() from public,anon,authenticated;
drop trigger if exists roy_registration_blog on auth.users;
create trigger roy_registration_blog after insert or update of email_confirmed_at on auth.users
 for each row execute function public.roy_capture_registration_blog();

alter table public.roy_top_comments add column if not exists reply_to_id uuid references public.roy_top_comments(id) on delete set null;
alter table public.roy_top_comments add column if not exists reply_to_name text;
update public.roy_top_comments c set reply_to_id=c.parent_id,reply_to_name=p.author_name
 from public.roy_top_comments p where p.id=c.parent_id and c.reply_to_id is null;
create or replace function public.roy_top_validate_reply()
returns trigger language plpgsql security definer set search_path='' as $$
declare target public.roy_top_comments%rowtype; root uuid;
begin
 if new.parent_id is null then new.reply_to_id:=null;new.reply_to_name:=null;return new;end if;
 select * into target from public.roy_top_comments where id=new.parent_id and page_path=new.page_path and status='approved' for key share;
 if not found then raise exception using errcode='23514',message='Reply target is unavailable';end if;
 root:=coalesce(target.parent_id,target.id);
 perform 1 from public.roy_top_comments where id=root and parent_id is null and page_path=new.page_path and status='approved' for key share;
 if not found then raise exception using errcode='23514',message='Reply thread is unavailable';end if;
 new.parent_id:=root;new.reply_to_id:=target.id;new.reply_to_name:=target.author_name;
 return new;
end;
$$;
revoke all on function public.roy_top_validate_reply() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
