begin;
-- Aggregate daily counts only; never expose visitor or account information.
create or replace function public.roy_top_visit_calendar()
returns table(day date, visits bigint)
language sql stable security definer set search_path = '' as $$
  select d.day, d.visits
  from public.roy_top_daily_visits d
  where d.day >= (now() at time zone 'Asia/Shanghai')::date - 370
  order by d.day;
$$;
revoke all on function public.roy_top_visit_calendar() from public;
grant execute on function public.roy_top_visit_calendar() to anon, authenticated;
commit;
