begin;
create table if not exists roy_private.visit_uv_secret (
  singleton boolean primary key default true check(singleton),
  secret bytea not null default extensions.gen_random_bytes(32)
);
insert into roy_private.visit_uv_secret(singleton) values(true) on conflict do nothing;
create table if not exists roy_private.daily_unique_visitors (
  day date not null,
  kind text not null check(kind in ('account','ip')),
  visitor_key bytea not null,
  primary key(day,kind,visitor_key)
);
alter table roy_private.visit_uv_secret enable row level security;
alter table roy_private.daily_unique_visitors enable row level security;
revoke all on roy_private.visit_uv_secret,roy_private.daily_unique_visitors from public,anon,authenticated;

create or replace function roy_private.record_unique_visit()
returns boolean language plpgsql security definer set search_path='' as $$
declare
  visitor_type text;
  identifier text;
  headers jsonb;
  raw_ip text;
  normalized_ip inet;
  d date := (now() at time zone 'Asia/Shanghai')::date;
  key_bytes bytea;
begin
  if auth.uid() is not null and coalesce(auth.jwt()->>'is_anonymous','false') <> 'true' then
    visitor_type := 'account';
    identifier := auth.uid()::text;
  else
    headers := coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb;
    raw_ip := nullif(trim(headers->>'cf-connecting-ip'),'');
    -- Managed gateway appends its observed address at the right of X-Forwarded-For.
    -- Never accept a client-supplied visitor ID or the leftmost forwarded address.
    if raw_ip is null then
      raw_ip := nullif(trim(split_part(headers->>'x-forwarded-for',',',-1)),'');
    end if;
    if raw_ip is null then return false; end if;
    begin normalized_ip := raw_ip::inet; exception when invalid_text_representation then return false; end;
    visitor_type := 'ip';
    identifier := host(normalized_ip);
  end if;
  select secret into key_bytes from roy_private.visit_uv_secret where singleton;
  insert into roy_private.daily_unique_visitors(day,kind,visitor_key)
  values(d,visitor_type,extensions.hmac(convert_to(visitor_type||':'||identifier,'UTF8'),key_bytes,'sha256'))
  on conflict do nothing;
  delete from roy_private.daily_unique_visitors where day < d-364;
  return true;
end;
$$;
revoke all on function roy_private.record_unique_visit() from public,anon,authenticated;
grant usage on schema roy_private to anon,authenticated;
grant execute on function roy_private.record_unique_visit() to anon,authenticated;
create or replace function public.roy_top_record_unique_visit()
returns boolean language sql security invoker set search_path='' as $$
  select roy_private.record_unique_visit();
$$;
revoke all on function public.roy_top_record_unique_visit() from public,anon,authenticated;
grant execute on function public.roy_top_record_unique_visit() to anon,authenticated;

create or replace function roy_private.unique_visit_totals()
returns table(today_uv bigint,yesterday_uv bigint,month_uv bigint,year_uv bigint,today_accounts bigint,yesterday_accounts bigint,month_accounts bigint,year_accounts bigint,tracking_since date)
language sql stable security definer set search_path='' as $$
  with boundary as (select (now() at time zone 'Asia/Shanghai')::date as d)
  select count(distinct (v.kind,v.visitor_key)) filter(where v.day=b.d),
         count(distinct (v.kind,v.visitor_key)) filter(where v.day=b.d-1),
         count(distinct (v.kind,v.visitor_key)) filter(where v.day between b.d-29 and b.d),
         count(distinct (v.kind,v.visitor_key)) filter(where v.day between b.d-364 and b.d),
         count(distinct v.visitor_key) filter(where v.kind='account' and v.day=b.d),
         count(distinct v.visitor_key) filter(where v.kind='account' and v.day=b.d-1),
         count(distinct v.visitor_key) filter(where v.kind='account' and v.day between b.d-29 and b.d),
         count(distinct v.visitor_key) filter(where v.kind='account' and v.day between b.d-364 and b.d),
         min(v.day)
  from boundary b left join roy_private.daily_unique_visitors v on v.day between b.d-364 and b.d;
$$;
revoke all on function roy_private.unique_visit_totals() from public,anon,authenticated;
grant execute on function roy_private.unique_visit_totals() to anon,authenticated;
create or replace function public.roy_top_unique_visit_totals()
returns table(today_uv bigint,yesterday_uv bigint,month_uv bigint,year_uv bigint,today_accounts bigint,yesterday_accounts bigint,month_accounts bigint,year_accounts bigint,tracking_since date)
language sql stable security invoker set search_path='' as $$
  select * from roy_private.unique_visit_totals();
$$;
revoke all on function public.roy_top_unique_visit_totals() from public,anon,authenticated;
grant execute on function public.roy_top_unique_visit_totals() to anon,authenticated;
commit;
