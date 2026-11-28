-- Optional, one-time notification for edits to already-published blog articles.
-- Existing published-article notifications and subscriptions are preserved.
begin;

alter table public.roy_newsletter_articles
  add column if not exists notification_request_id uuid,
  add column if not exists kind text not null default 'new'
    check (kind in ('new','update'));

create or replace function public.roy_newsletter_ingest(p_articles jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 first_run boolean;
 item jsonb;
 article_id text;
 request_id uuid;
 previous_id uuid;
 notice_article_id text;
 new_id text;
 added integer:=0;
 updated integer:=0;
 queued integer:=0;
 count_rows integer;
begin
 if jsonb_typeof(p_articles)<>'array' or jsonb_array_length(p_articles)>1000 then raise exception 'Invalid feed'; end if;
 select not initialized into first_run from public.roy_newsletter_control where singleton for update;

 for item in select value from jsonb_array_elements(p_articles) loop
  if (item->>'published_at')::timestamptz>now() then continue; end if;
  article_id:=item->>'id';
  request_id:=nullif(item->>'notification_request_id','')::uuid;

  -- Only canonical blog rows are compared with the update marker.
  select a.notification_request_id into previous_id
   from public.roy_newsletter_articles a
   where a.id=article_id and a.kind='new'
   for update;

  if not found then
   -- First appearance is a new article, not an update notification.
   insert into public.roy_newsletter_articles
     (id,title,description,url,published_at,baseline,kind,notification_request_id)
   values(article_id,item->>'title',left(coalesce(item->>'description',''),1200),
     item->>'url',(item->>'published_at')::timestamptz,first_run,'new',request_id)
   on conflict(id) do nothing returning id into new_id;
   if found then
    added:=added+1;
    if not first_run then
     insert into public.roy_newsletter_deliveries(article_id,user_id,email,locale)
     select new_id,s.user_id,u.email,s.locale
     from public.roy_article_subscriptions s join auth.users u on u.id=s.user_id
     where s.enabled and s.subscribed_at<=now() and u.email_confirmed_at is not null and u.email is not null
     on conflict(article_id,user_id) do nothing;
     get diagnostics count_rows=row_count;
     queued:=queued+count_rows;
    end if;
   end if;
  elsif request_id is not null and request_id is distinct from previous_id then
   -- Only a new, explicitly chosen request token creates an update notice.
   update public.roy_newsletter_articles
     set notification_request_id=request_id
     where id=article_id and kind='new';
   notice_article_id:='notice-'||md5(article_id||':'||request_id::text);

   -- Separate stable event IDs allow multiple opt-in updates without
   -- weakening the existing unique(article_id,user_id) delivery constraint.
   insert into public.roy_newsletter_articles
     (id,title,description,url,published_at,baseline,kind)
   values(notice_article_id,item->>'title',left(coalesce(item->>'description',''),1200),
     item->>'url',now(),false,'update')
   on conflict(id) do nothing returning id into new_id;
   if found then
    updated:=updated+1;
    insert into public.roy_newsletter_deliveries(article_id,user_id,email,locale)
    select new_id,s.user_id,u.email,s.locale
    from public.roy_article_subscriptions s join auth.users u on u.id=s.user_id
    where s.enabled and s.subscribed_at<=now() and u.email_confirmed_at is not null and u.email is not null
    on conflict(article_id,user_id) do nothing;
    get diagnostics count_rows=row_count;
    queued:=queued+count_rows;
   end if;
  end if;
 end loop;

 update public.roy_newsletter_control
    set initialized=true,active=true,initialized_at=coalesce(initialized_at,now())
    where singleton;
 return jsonb_build_object('baseline',first_run,'added',added,'updates',updated,'queued',queued);
end;
$$;

create or replace function public.roy_newsletter_claim(p_limit integer default 10)
returns jsonb language plpgsql security definer set search_path='' as $$
declare batch jsonb;
begin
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
  'user_id',d.user_id,'article_id',a.id,'kind',a.kind,
  'title',a.title,'description',a.description,'url',a.url,'unsubscribe_token',s.unsubscribe_token)),'[]'::jsonb)
 into batch from claimed d join public.roy_newsletter_articles a on a.id=d.article_id join public.roy_article_subscriptions s on s.user_id=d.user_id;
 return batch;
end;
$$;

revoke all on function public.roy_newsletter_ingest(jsonb),public.roy_newsletter_claim(integer) from public,anon,authenticated;
grant execute on function public.roy_newsletter_ingest(jsonb),public.roy_newsletter_claim(integer) to service_role;

commit;
