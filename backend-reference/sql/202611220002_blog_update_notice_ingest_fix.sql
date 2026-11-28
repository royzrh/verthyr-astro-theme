-- Repair a PL/pgSQL variable name that conflicts with the delivery table's article_id column.
create or replace function public.roy_newsletter_ingest(p_articles jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 first_run boolean;
 item jsonb;
 v_article_id text;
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
  v_article_id:=item->>'id';
  request_id:=nullif(item->>'notification_request_id','')::uuid;

  -- Only canonical blog rows are compared with the update marker.
  select a.notification_request_id into previous_id
   from public.roy_newsletter_articles a
   where a.id=v_article_id and a.kind='new'
   for update;

  if not found then
   -- First appearance is a new article, not an update notification.
   insert into public.roy_newsletter_articles
     (id,title,description,url,published_at,baseline,kind,notification_request_id)
   values(v_article_id,item->>'title',left(coalesce(item->>'description',''),1200),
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
     where id=v_article_id and kind='new';
   notice_article_id:='notice-'||md5(v_article_id||':'||request_id::text);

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
