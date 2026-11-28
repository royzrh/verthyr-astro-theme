begin;
alter table roy_private.daily_unique_visitors add column if not exists counted_visits smallint not null default 0 check (counted_visits between 0 and 3);

create or replace function roy_private.record_capped_visit()
returns table(total_visits bigint,today_visits bigint)
language plpgsql security definer set search_path='' as $$
declare
  visitor_type text;
  identifier text;
  headers jsonb;
  raw_ip text;
  normalized_ip inet;
  d date := (now() at time zone 'Asia/Shanghai')::date;
  secret_bytes bytea;
  accepted integer;
begin
  if auth.uid() is not null and coalesce(auth.jwt()->>'is_anonymous','false') <> 'true' then
    visitor_type := 'account';
    identifier := auth.uid()::text;
  else
    headers := coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb;
    raw_ip := nullif(trim(headers->>'cf-connecting-ip'),'');
    if raw_ip is null then
      raw_ip := nullif(trim(split_part(headers->>'x-forwarded-for',',',-1)),'');
    end if;
    if raw_ip is null then return query select * from public.roy_top_get_visits(); return; end if;
    begin normalized_ip := raw_ip::inet; exception when invalid_text_representation then
      return query select * from public.roy_top_get_visits(); return;
    end;
    visitor_type := 'ip';
    identifier := host(normalized_ip);
  end if;
  select secret into secret_bytes from roy_private.visit_uv_secret where singleton;
  insert into roy_private.daily_unique_visitors as v(day,kind,visitor_key,counted_visits)
  values(d,visitor_type,extensions.hmac(convert_to(visitor_type||':'||identifier,'UTF8'),secret_bytes,'sha256'),1)
  on conflict(day,kind,visitor_key) do update set counted_visits=v.counted_visits+1
  where v.counted_visits<3
  returning counted_visits into accepted;
  if accepted is not null then
    insert into public.roy_top_daily_visits(day,visits) values(d,1)
    on conflict(day) do update set visits=public.roy_top_daily_visits.visits+1;
  end if;
  delete from roy_private.daily_unique_visitors where day<d-364;
  return query select * from public.roy_top_get_visits();
end;
$$;
revoke all on function roy_private.record_capped_visit() from public,anon,authenticated;
grant execute on function roy_private.record_capped_visit() to anon,authenticated;
create or replace function public.roy_top_record_visit()
returns table(total_visits bigint,today_visits bigint)
language sql security invoker set search_path='' as $$
  select * from roy_private.record_capped_visit();
$$;
revoke all on function public.roy_top_record_visit() from public,anon,authenticated;
grant execute on function public.roy_top_record_visit() to anon,authenticated;
commit;
