-- Public browsing of published, non-deleted top-level Moments.
-- Replies, likes, publishing and moderation still require a verified account.
begin;
create or replace function public.roy_moments_feed(page_size integer default 20, page_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare viewer uuid; result jsonb;
begin
  viewer := auth.uid();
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

revoke all on function public.roy_moments_feed(integer,integer) from public;
grant execute on function public.roy_moments_feed(integer,integer) to anon, authenticated;

-- Optional, author-selected presentation; no geolocation or weather service.
alter table public.roy_moments
  add column if not exists weather text check (weather in ('sunny','cloudy','rainy','windy','snowy')),
  add column if not exists card_color text not null default 'paper' check (card_color in ('paper','apricot','clay','sage','mist','rose','forest'));

-- Preserve the existing publishing entry point for older clients and replies.
-- It remains responsible for verified identity, body validation and rate limits.
create or replace function public.roy_moment_publish_with_style(content text, p_weather text default null, p_color text default 'paper')
returns uuid language plpgsql security definer set search_path='' as $$
declare new_id uuid; viewer uuid;
begin
  viewer := public.roy_moment_require_user();
  if p_weather is not null and p_weather not in ('sunny','cloudy','rainy','windy','snowy') then
    raise exception using errcode='23514', message='Invalid moment weather';
  end if;
  if p_color is null or p_color not in ('paper','apricot','clay','sage','mist','rose','forest') then
    raise exception using errcode='23514', message='Invalid moment colour';
  end if;
  new_id := public.roy_moment_publish(content, null);
  update public.roy_moments set weather=p_weather, card_color=p_color where id=new_id and user_id=viewer;
  return new_id;
end;
$$;
revoke all on function public.roy_moment_publish_with_style(text,text,text) from public, anon;
grant execute on function public.roy_moment_publish_with_style(text,text,text) to authenticated;

commit;
