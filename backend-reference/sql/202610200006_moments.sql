begin;

create table if not exists public.roy_moments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  author_name text not null,
  body text not null check (char_length(body) between 1 and 4000),
  parent_id uuid references public.roy_moments(id),
  root_id uuid references public.roy_moments(id),
  reply_to_name text,
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  check ((parent_id is null) = (root_id is null)),
  check (id is distinct from parent_id and id is distinct from root_id)
);
create table if not exists public.roy_moment_likes (
  moment_id uuid not null references public.roy_moments(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (moment_id, user_id)
);
create index if not exists roy_moments_feed_idx on public.roy_moments(pinned desc, created_at desc, id desc)
  where root_id is null and deleted_at is null;
create index if not exists roy_moments_thread_idx on public.roy_moments(root_id, created_at, id)
  where deleted_at is null;
create index if not exists roy_moments_user_date_idx on public.roy_moments(user_id, created_at desc);
alter table public.roy_moments enable row level security;
alter table public.roy_moment_likes enable row level security;
revoke all on public.roy_moments, public.roy_moment_likes from public, anon, authenticated;

-- Tables are private. Every API entry point verifies the signed-in account.
create or replace function public.roy_moment_require_user()
returns uuid language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.roy_top_has_verified_email() then
    raise exception using errcode='42501', message='A verified email account is required';
  end if;
  return auth.uid();
end;
$$;
revoke all on function public.roy_moment_require_user() from public, anon, authenticated;

create or replace function public.roy_moments_feed(page_size integer default 20, page_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare viewer uuid; result jsonb;
begin
  viewer := public.roy_moment_require_user();
  select coalesce(jsonb_agg(row_data order by pinned desc, created_at desc, id desc),'[]'::jsonb) into result
  from (
    select m.id, m.pinned, m.created_at,
      to_jsonb(m) - 'deleted_at' || jsonb_build_object(
        'like_count',(select count(*) from public.roy_moment_likes l where l.moment_id=m.id),
        'liked',exists(select 1 from public.roy_moment_likes l where l.moment_id=m.id and l.user_id=viewer),
        'reply_count',(select count(*) from public.roy_moments r where r.root_id=m.id and r.deleted_at is null)
      ) as row_data
    from public.roy_moments m where m.root_id is null and m.deleted_at is null
    order by m.pinned desc, m.created_at desc, m.id desc
    limit greatest(1,least(coalesce(page_size,20),50)) offset greatest(0,coalesce(page_offset,0))
  ) feed;
  return result;
end;
$$;

create or replace function public.roy_moments_replies(post_id uuid, page_size integer default 50, page_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare viewer uuid; result jsonb;
begin
  viewer := public.roy_moment_require_user();
  if not exists(select 1 from public.roy_moments where id=post_id and root_id is null and deleted_at is null) then
    raise exception using errcode='P0002', message='Post unavailable';
  end if;
  select coalesce(jsonb_agg(row_data order by created_at desc,id desc),'[]'::jsonb) into result
  from (
    select m.id,m.created_at,to_jsonb(m) - 'deleted_at' || jsonb_build_object(
      'like_count',(select count(*) from public.roy_moment_likes l where l.moment_id=m.id),
      'liked',exists(select 1 from public.roy_moment_likes l where l.moment_id=m.id and l.user_id=viewer),
      'reply_count',0
    ) as row_data
    from public.roy_moments m where m.root_id=post_id and m.deleted_at is null
    order by m.created_at desc,m.id desc limit greatest(1,least(coalesce(page_size,50),100)) offset greatest(0,coalesce(page_offset,0))
  ) replies;
  return result;
end;
$$;

create or replace function public.roy_moment_publish(content text, parent uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare viewer uuid; nickname text; target public.roy_moments%rowtype; root uuid; new_id uuid;
begin
  viewer := public.roy_moment_require_user();
  select p.nickname into nickname from public.roy_top_profiles p where p.user_id=viewer;
  if nickname is null then raise exception using errcode='23514', message='Set your account nickname first'; end if;
  content := btrim(content);
  if content is null or char_length(content) not between 1 and 4000 then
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

create or replace function public.roy_moment_like(target_id uuid, value boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare viewer uuid; target public.roy_moments%rowtype;
begin
  viewer := public.roy_moment_require_user();
  select * into target from public.roy_moments where id=target_id and deleted_at is null;
  if not found or (target.root_id is not null and not exists(select 1 from public.roy_moments where id=target.root_id and deleted_at is null)) then
    raise exception using errcode='P0002',message='Post unavailable'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(viewer::text||target_id::text,7));
  if value is true then
    insert into public.roy_moment_likes(moment_id,user_id) values(target_id,viewer) on conflict do nothing;
  else delete from public.roy_moment_likes where moment_id=target_id and user_id=viewer;
  end if;
  return jsonb_build_object('count',(select count(*) from public.roy_moment_likes where moment_id=target_id),
    'liked',exists(select 1 from public.roy_moment_likes where moment_id=target_id and user_id=viewer));
end;
$$;

create or replace function public.roy_moment_manage(target_id uuid, action text, value boolean default null)
returns void language plpgsql security definer set search_path='' as $$
declare viewer uuid; target public.roy_moments%rowtype;
begin
  viewer := public.roy_moment_require_user();
  select * into target from public.roy_moments where id=target_id and deleted_at is null for update;
  if not found then raise exception using errcode='P0002',message='Post unavailable'; end if;
  if action='delete' and (target.user_id=viewer or public.roy_site_is_admin()) then
    update public.roy_moments set deleted_at=now() where id=target_id;
  elsif action='pin' and target.root_id is null and public.roy_site_is_admin() then
    update public.roy_moments set pinned=coalesce(value,false) where id=target_id;
  else raise exception using errcode='42501',message='Administrator or owner required';
  end if;
end;
$$;

revoke all on function public.roy_moments_feed(integer,integer), public.roy_moments_replies(uuid,integer,integer),
  public.roy_moment_publish(text,uuid), public.roy_moment_like(uuid,boolean), public.roy_moment_manage(uuid,text,boolean)
  from public,anon;
grant execute on function public.roy_moments_feed(integer,integer), public.roy_moments_replies(uuid,integer,integer),
  public.roy_moment_publish(text,uuid), public.roy_moment_like(uuid,boolean), public.roy_moment_manage(uuid,text,boolean)
  to authenticated;
commit;
