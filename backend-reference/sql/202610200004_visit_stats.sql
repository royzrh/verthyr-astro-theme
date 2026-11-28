begin;
create table if not exists public.roy_top_daily_visits (
  day date primary key,
  visits bigint not null default 0 check (visits >= 0)
);
alter table public.roy_top_daily_visits enable row level security;
revoke all on public.roy_top_daily_visits from public, anon, authenticated;

create or replace function public.roy_top_get_visits()
returns table(total_visits bigint, today_visits bigint)
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(visits), 0)::bigint,
    coalesce(sum(visits) filter (where day = (now() at time zone 'Asia/Shanghai')::date), 0)::bigint
  from public.roy_top_daily_visits;
$$;
create or replace function public.roy_top_record_visit()
returns table(total_visits bigint, today_visits bigint)
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.roy_top_daily_visits(day, visits)
  values ((now() at time zone 'Asia/Shanghai')::date, 1)
  on conflict (day) do update set visits = public.roy_top_daily_visits.visits + 1;
  return query select * from public.roy_top_get_visits();
end;
$$;
revoke all on function public.roy_top_get_visits() from public;
revoke all on function public.roy_top_record_visit() from public;
grant execute on function public.roy_top_get_visits() to anon, authenticated;
grant execute on function public.roy_top_record_visit() to anon, authenticated;
commit;
