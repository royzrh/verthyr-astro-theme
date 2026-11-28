begin;

-- Publication is limited to the four verified accounts named by the owner.
-- The browser receives a boolean, never this email list.
create or replace function public.roy_moments_can_publish()
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(public.roy_top_has_verified_email(),false) and exists (
    select 1 from auth.users u where u.id=auth.uid() and lower(u.email) in (
      'admin@example.invalid','admin@example.invalid','admin@example.invalid','admin@example.invalid'
    ) and u.email_confirmed_at is not null
  );
$$;
revoke all on function public.roy_moments_can_publish() from public;
grant execute on function public.roy_moments_can_publish() to anon,authenticated;

-- Guard every publishing route, including old clients; replies remain available.
create or replace function public.roy_moment_owner_publication_guard()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.parent_id is null and not public.roy_moments_can_publish() then
    raise exception using errcode='42501',message='Only the journal publishers can create entries';
  end if;
  return new;
end;
$$;
revoke all on function public.roy_moment_owner_publication_guard() from public,anon,authenticated;
drop trigger if exists roy_moment_owner_publication on public.roy_moments;
create trigger roy_moment_owner_publication before insert on public.roy_moments
for each row execute function public.roy_moment_owner_publication_guard();

alter table public.roy_moments
 add column if not exists photo_path text,
 add column if not exists photo_width integer,
 add column if not exists photo_height integer,
 add column if not exists photo_bytes integer;
alter table public.roy_moments drop constraint if exists roy_moment_photo_valid;
alter table public.roy_moments add constraint roy_moment_photo_valid check (
 (photo_path is null and photo_width is null and photo_height is null and photo_bytes is null)
 or (photo_path is not null and photo_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$'
 and root_id is null and photo_width is not null and photo_height is not null and photo_bytes is not null and photo_width between 1 and 1600 and photo_height between 1 and 1600
 and photo_bytes between 1 and 262144)
);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('moment-photos','moment-photos',true,262144,array['image/webp'])
on conflict(id) do update set file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists roy_moment_photo_insert on storage.objects;
create policy roy_moment_photo_insert on storage.objects for insert to authenticated
with check (bucket_id='moment-photos' and public.roy_moments_can_publish()
 and (storage.foldername(name))[1]=auth.uid()::text
 and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$');
create or replace function public.roy_moment_photo_can_remove(object_path text)
returns boolean language sql stable security definer set search_path='' as $$
 select public.roy_moments_can_publish() and split_part(object_path,'/',1)=auth.uid()::text
 and not exists(select 1 from public.roy_moments m where m.photo_path=object_path and m.deleted_at is null);
$$;
revoke all on function public.roy_moment_photo_can_remove(text) from public,anon;
grant execute on function public.roy_moment_photo_can_remove(text) to authenticated;
drop policy if exists roy_moment_photo_cleanup on storage.objects;
create policy roy_moment_photo_cleanup on storage.objects for delete to authenticated
using (bucket_id='moment-photos' and public.roy_moment_photo_can_remove(name));

create or replace function public.roy_moment_publish_entry(
 p_content text,p_photo_path text default null,p_width integer default null,
 p_height integer default null,p_bytes integer default null,p_weather text default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare entry_id uuid; viewer uuid;
begin
 viewer:=public.roy_moment_require_user();
 if not public.roy_moments_can_publish() then
  raise exception using errcode='42501',message='Journal publisher required';
 end if;
 if p_photo_path is not null then
  if p_photo_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$'
   or split_part(p_photo_path,'/',1)<>viewer::text
   or p_width is null or p_width not between 1 and 1600
   or p_height is null or p_height not between 1 and 1600
   or p_bytes is null or p_bytes not between 1 and 262144
   or not exists(select 1 from storage.objects where bucket_id='moment-photos' and name=p_photo_path) then
    raise exception using errcode='23514',message='Invalid journal image';
  end if;
 elsif p_width is not null or p_height is not null or p_bytes is not null then
  raise exception using errcode='23514',message='Image metadata requires an image';
 end if;
 entry_id:=public.roy_moment_publish_with_style(p_content,p_weather,'paper');
 update public.roy_moments set photo_path=p_photo_path,photo_width=p_width,photo_height=p_height,photo_bytes=p_bytes
 where id=entry_id and user_id=viewer;
 return entry_id;
end;
$$;
revoke all on function public.roy_moment_publish_entry(text,text,integer,integer,integer,text) from public,anon;
grant execute on function public.roy_moment_publish_entry(text,text,integer,integer,integer,text) to authenticated;

notify pgrst, 'reload schema';
commit;
