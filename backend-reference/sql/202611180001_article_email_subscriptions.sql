begin;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- The subscription table never contains email addresses. Only the user's own
-- non-secret settings are readable in the browser; delivery records are private.
create table if not exists public.roy_article_subscriptions(
 user_id uuid primary key references auth.users(id) on delete cascade,
 enabled boolean not null default false,
 locale text not null default 'zh' check(locale in ('zh','en')),
 subscribed_at timestamptz,
 updated_at timestamptz not null default now(),
 unsubscribe_token uuid not null unique default gen_random_uuid()
);
create table if not exists public.roy_newsletter_control(
 singleton boolean primary key default true check(singleton),
 active boolean not null default false,
 initialized boolean not null default false,
 cron_secret text not null default encode(extensions.gen_random_bytes(32),'hex'),
 run_until timestamptz,
 initialized_at timestamptz
);
insert into public.roy_newsletter_control(singleton) values(true) on conflict do nothing;
create table if not exists public.roy_newsletter_articles(
 id text primary key check(char_length(id) between 1 and 200),
 title text not null check(char_length(title) between 1 and 300),
 description text not null default '',
 url text not null check(url like 'https://example.com/blog/%'),
 published_at timestamptz not null,
 first_seen_at timestamptz not null default now(),
 baseline boolean not null default false
);
create table if not exists public.roy_newsletter_deliveries(
 id uuid primary key default gen_random_uuid(),
 article_id text not null references public.roy_newsletter_articles(id),
 user_id uuid not null references auth.users(id) on delete cascade,
 email text not null,
 locale text not null check(locale in ('zh','en')),
 state text not null default 'queued' check(state in ('queued','sending','sent','skipped','failed','uncertain')),
 attempts integer not null default 0,
 first_attempt_at timestamptz,
 next_attempt_at timestamptz not null default now(),
 lease_until timestamptz,
 claim_token uuid,
 provider_id text,
 payload jsonb,
 last_error text,
 sent_at timestamptz,
 unique(article_id,user_id)
);
create index if not exists roy_newsletter_pending on public.roy_newsletter_deliveries(state,next_attempt_at);

alter table public.roy_article_subscriptions enable row level security;
alter table public.roy_newsletter_control enable row level security;
alter table public.roy_newsletter_articles enable row level security;
alter table public.roy_newsletter_deliveries enable row level security;
revoke all on public.roy_article_subscriptions,public.roy_newsletter_control,public.roy_newsletter_articles,public.roy_newsletter_deliveries from public,anon,authenticated;
grant select(user_id,enabled,locale,updated_at) on public.roy_article_subscriptions to authenticated;
grant all on public.roy_article_subscriptions,public.roy_newsletter_control,public.roy_newsletter_articles,public.roy_newsletter_deliveries to service_role;
drop policy if exists roy_article_subscription_read_own on public.roy_article_subscriptions;
create policy roy_article_subscription_read_own on public.roy_article_subscriptions for select to authenticated using(user_id=(select auth.uid()));

create or replace function public.roy_newsletter_ready()
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select active from public.roy_newsletter_control where singleton),false);
$$;
create or replace function public.roy_set_article_subscription(p_enabled boolean,p_locale text default 'zh')
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_enabled is null or p_locale not in ('zh','en') then raise exception 'Invalid subscription settings'; end if;
 if not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null and email is not null) then raise exception 'A verified account is required'; end if;
 if p_enabled and not public.roy_newsletter_ready() then raise exception 'Notifications are not available'; end if;
 insert into public.roy_article_subscriptions(user_id,enabled,locale,subscribed_at)
 values(auth.uid(),p_enabled,p_locale,case when p_enabled then now() end)
 on conflict(user_id) do update set enabled=excluded.enabled,locale=excluded.locale,updated_at=now(),
 subscribed_at=case when excluded.enabled and not roy_article_subscriptions.enabled then now() else roy_article_subscriptions.subscribed_at end;
 return p_enabled;
end;
$$;
revoke all on function public.roy_newsletter_ready(),public.roy_set_article_subscription(boolean,text) from public;
grant execute on function public.roy_newsletter_ready(),public.roy_set_article_subscription(boolean,text) to authenticated;

-- The following routines are exclusively for the server-side sender.
create or replace function public.roy_newsletter_acquire()
returns boolean language plpgsql security definer set search_path='' as $$
begin
 update public.roy_newsletter_control set run_until=now()+interval '4 minutes'
 where singleton and (run_until is null or run_until<now());
 return found;
end;
$$;
create or replace function public.roy_newsletter_ingest(p_articles jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare first_run boolean; item jsonb; new_id text; added integer:=0; queued integer:=0; count_rows integer;
begin
 if jsonb_typeof(p_articles)<>'array' or jsonb_array_length(p_articles)>1000 then raise exception 'Invalid feed'; end if;
 select not initialized into first_run from public.roy_newsletter_control where singleton for update;
 for item in select value from jsonb_array_elements(p_articles) loop
  if (item->>'published_at')::timestamptz>now() then continue; end if;
  insert into public.roy_newsletter_articles(id,title,description,url,published_at,baseline)
  values(item->>'id',item->>'title',left(coalesce(item->>'description',''),1200),item->>'url',(item->>'published_at')::timestamptz,first_run)
  on conflict(id) do nothing returning id into new_id;
  if found then
   added:=added+1;
   if not first_run then
    insert into public.roy_newsletter_deliveries(article_id,user_id,email,locale)
    select new_id,s.user_id,u.email,s.locale from public.roy_article_subscriptions s join auth.users u on u.id=s.user_id
    where s.enabled and s.subscribed_at<=now() and u.email_confirmed_at is not null and u.email is not null
    on conflict(article_id,user_id) do nothing;
    get diagnostics count_rows=row_count;queued:=queued+count_rows;
   end if;
  end if;
 end loop;
 update public.roy_newsletter_control set initialized=true,active=true,initialized_at=coalesce(initialized_at,now()) where singleton;
 return jsonb_build_object('baseline',first_run,'added',added,'queued',queued);
end;
$$;
create or replace function public.roy_newsletter_claim(p_limit integer default 10)
returns jsonb language plpgsql security definer set search_path='' as $$
declare batch jsonb;
begin
 -- Retry uncertain network outcomes only while provider idempotency is valid.
 update public.roy_newsletter_deliveries set state='uncertain',last_error='retry_window_expired'
 where state in ('queued','sending') and first_attempt_at<now()-interval '23 hours';
 update public.roy_newsletter_deliveries set state='failed',last_error='attempt_limit'
 where state in ('queued','sending') and attempts>=8 and (lease_until is null or lease_until<now());
 with candidates as (
  select d.id from public.roy_newsletter_deliveries d
  join public.roy_newsletter_articles a on a.id=d.article_id
  join public.roy_article_subscriptions s on s.user_id=d.user_id
  join auth.users u on u.id=d.user_id
  where ((d.state='queued' and d.next_attempt_at<=now()) or (d.state='sending' and d.lease_until<now()))
   and d.attempts<8 and s.enabled and s.subscribed_at<=a.first_seen_at
   and u.email_confirmed_at is not null and lower(u.email)=lower(d.email)
  order by a.first_seen_at,d.id for update of d skip locked limit greatest(1,least(p_limit,10))
 ), claimed as (
  update public.roy_newsletter_deliveries d set state='sending',attempts=attempts+1,lease_until=now()+interval '5 minutes',
   claim_token=gen_random_uuid(),first_attempt_at=coalesce(first_attempt_at,now())
  from candidates c where d.id=c.id returning d.*
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'claim_token',d.claim_token,'email',d.email,'locale',d.locale,
  'user_id',d.user_id,'article_id',a.id,'title',a.title,'description',a.description,'url',a.url,'unsubscribe_token',s.unsubscribe_token)),'[]'::jsonb)
 into batch from claimed d join public.roy_newsletter_articles a on a.id=d.article_id join public.roy_article_subscriptions s on s.user_id=d.user_id;
 return batch;
end;
$$;
create or replace function public.roy_newsletter_can_send(p_id uuid,p_claim uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.roy_newsletter_deliveries d join public.roy_newsletter_articles a on a.id=d.article_id
 join public.roy_article_subscriptions s on s.user_id=d.user_id join auth.users u on u.id=d.user_id
 where d.id=p_id and d.claim_token=p_claim and d.state='sending' and s.enabled and s.subscribed_at<=a.first_seen_at
 and u.email_confirmed_at is not null and lower(u.email)=lower(d.email));
$$;
create or replace function public.roy_newsletter_payload(p_id uuid,p_claim uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare saved jsonb;
begin
 update public.roy_newsletter_deliveries set payload=coalesce(payload,p_payload)
 where id=p_id and claim_token=p_claim and state='sending' returning payload into saved;
 return saved;
end;
$$;
create or replace function public.roy_newsletter_finish(p_id uuid,p_claim uuid,p_state text,p_provider_id text default null,p_error text default null)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_state not in ('sent','queued','failed','skipped') then raise exception 'Invalid state'; end if;
 update public.roy_newsletter_deliveries set state=p_state,provider_id=coalesce(p_provider_id,provider_id),last_error=left(p_error,100),lease_until=null,
 sent_at=case when p_state='sent' then now() else sent_at end,
 next_attempt_at=now()+make_interval(secs=>least(3600,(60*power(2,attempts))::integer))
 where id=p_id and claim_token=p_claim and state='sending';
 return found;
end;
$$;
create or replace function public.roy_newsletter_unsubscribe(p_token uuid)
returns void language sql security definer set search_path='' as $$
 update public.roy_article_subscriptions set enabled=false,updated_at=now() where unsubscribe_token=p_token;
$$;
create or replace function public.roy_dispatch_article_notifications()
returns bigint language plpgsql security definer set search_path='' as $$
declare secret text;request_id bigint;
begin
 select cron_secret into secret from public.roy_newsletter_control where singleton;
 select net.http_post(url:='https://your-project-ref.supabase.co/functions/v1/article-notifications',
  headers:=jsonb_build_object('Content-Type','application/json','x-newsletter-key',secret),body:='{}'::jsonb,timeout_milliseconds:=120000) into request_id;
 return request_id;
end;
$$;
revoke all on function public.roy_newsletter_acquire(),public.roy_newsletter_ingest(jsonb),public.roy_newsletter_claim(integer),public.roy_newsletter_can_send(uuid,uuid),public.roy_newsletter_payload(uuid,uuid,jsonb),public.roy_newsletter_finish(uuid,uuid,text,text,text),public.roy_newsletter_unsubscribe(uuid),public.roy_dispatch_article_notifications() from public,anon,authenticated;
grant execute on function public.roy_newsletter_acquire(),public.roy_newsletter_ingest(jsonb),public.roy_newsletter_claim(integer),public.roy_newsletter_can_send(uuid,uuid),public.roy_newsletter_payload(uuid,uuid,jsonb),public.roy_newsletter_finish(uuid,uuid,text,text,text),public.roy_newsletter_unsubscribe(uuid),public.roy_dispatch_article_notifications() to service_role;

-- Scheduled invocation reads the live feed; it never sends from un-deployed drafts.
select cron.schedule('roy-article-notifications','*/5 * * * *','select public.roy_dispatch_article_notifications();');
commit;
