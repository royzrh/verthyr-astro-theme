begin;
-- Use the shared image validation without changing identity, moderation or rate limits.
alter table public.roy_moments drop constraint if exists roy_moments_body_check;
alter table public.roy_moments add constraint roy_moments_body_check check(public.roy_comment_body_valid(body,4000));
create or replace function public.roy_moment_publish(content text, parent uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare viewer uuid; nickname text; target public.roy_moments%rowtype; root uuid; new_id uuid;
begin
  viewer := public.roy_moment_require_user();
  select p.nickname into nickname from public.roy_top_profiles p where p.user_id=viewer;
  if nickname is null then raise exception using errcode='23514', message='Set your account nickname first'; end if;
  content := btrim(content);
  if content is null or not public.roy_comment_body_valid(content,4000) then
    raise exception using errcode='23514', message='Content must be between 1 and 4000 characters';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(viewer::text,6));
  if exists(select 1 from public.roy_moments where user_id=viewer and created_at>clock_timestamp()-interval '5 seconds')
    or (select count(*) from public.roy_moments where user_id=viewer and created_at>clock_timestamp()-interval '1 hour')>=40 then
    raise exception using errcode='P0001', message='Please wait before posting again';
  end if;
  if parent is not null then
    select * into target from public.roy_moments where id=parent;
    if not found or target.deleted_at is not null then raise exception using errcode='P0002', message='Reply target unavailable'; end if;
    root := coalesce(target.root_id,target.id);
    perform 1 from public.roy_moments where id=root and root_id is null and deleted_at is null for update;
    if not found then raise exception using errcode='P0002', message='Post unavailable'; end if;
    perform 1 from public.roy_moments where id=parent and deleted_at is null for update;
    if not found then raise exception using errcode='P0002', message='Reply target unavailable'; end if;
  end if;
  insert into public.roy_moments(user_id,author_name,body,parent_id,root_id,reply_to_name)
  values(viewer,nickname,content,parent,root,case when parent is not null then target.author_name end) returning id into new_id;
  return new_id;
end;
$$;

commit;
