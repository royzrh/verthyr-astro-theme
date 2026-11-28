CREATE OR REPLACE FUNCTION roy_private.record_capped_visit()
 RETURNS TABLE(total_visits bigint, today_visits bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  visitor_type text;
  identifier text;
  headers jsonb;
  raw_ip text;
  normalized_ip inet;
  d date := (now() at time zone 'Asia/Shanghai')::date;
  secret_bytes bytea;
  increment_by bigint := 1;
  admin_total bigint;
  accepted bigint;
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
  if visitor_type='account' and public.roy_site_is_admin() then
    -- Serialize shared admin quota checks for this Shanghai calendar day.
    perform pg_catalog.pg_advisory_xact_lock(72619010,d-date '2000-01-01');
    select coalesce(sum(v.counted_visits),0) into admin_total
    from roy_private.daily_unique_visitors v
    where v.day=d and v.kind='account' and exists (
      select 1 from auth.users u join public.roy_site_admin_emails a on a.email=lower(u.email)
      where u.email_confirmed_at is not null
        and v.visitor_key=extensions.hmac(convert_to('account:'||u.id::text,'UTF8'),secret_bytes,'sha256')
    );
    if admin_total>=10 then increment_by:=0; end if;
  end if;
  insert into roy_private.daily_unique_visitors as v(day,kind,visitor_key,counted_visits)
  values(d,visitor_type,extensions.hmac(convert_to(visitor_type||':'||identifier,'UTF8'),secret_bytes,'sha256'),increment_by)
  on conflict(day,kind,visitor_key) do update set counted_visits=v.counted_visits+excluded.counted_visits
  where visitor_type <> 'ip' or v.counted_visits < 10
  returning counted_visits into accepted;
  if increment_by=1 and accepted is not null then
    insert into public.roy_top_daily_visits(day,visits) values(d,1)
    on conflict(day) do update set visits=public.roy_top_daily_visits.visits+1;
  end if;
  delete from roy_private.daily_unique_visitors where day<d-364;
  return query select * from public.roy_top_get_visits();
end;
$function$;
