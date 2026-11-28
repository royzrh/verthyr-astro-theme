create or replace function public.roy_top_about_blog_stats()
returns table(today_visits bigint, yesterday_visits bigint, month_visits bigint, year_visits bigint, registered_users bigint)
language sql stable security definer set search_path = '' as $$
  with boundary as (select (now() at time zone 'Asia/Shanghai')::date as today)
  select coalesce(sum(d.visits) filter (where d.day=b.today),0)::bigint,
         coalesce(sum(d.visits) filter (where d.day=b.today-1),0)::bigint,
         coalesce(sum(d.visits) filter (where d.day between b.today-29 and b.today),0)::bigint,
         coalesce(sum(d.visits) filter (where d.day between b.today-364 and b.today),0)::bigint,
         (select count(*) from auth.users u where u.email is not null and not coalesce(u.is_anonymous,false))::bigint
  from boundary b left join public.roy_top_daily_visits d on d.day between b.today-364 and b.today;
$$;
revoke all on function public.roy_top_about_blog_stats() from public, anon, authenticated;
grant execute on function public.roy_top_about_blog_stats() to anon, authenticated;
