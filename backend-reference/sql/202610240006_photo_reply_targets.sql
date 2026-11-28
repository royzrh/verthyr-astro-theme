begin;
alter table public.roy_photo_replies add column if not exists parent_reply_id uuid references public.roy_photo_replies(id) on delete set null;
grant select(parent_reply_id) on public.roy_photo_replies to anon,authenticated;
grant insert(parent_reply_id) on public.roy_photo_replies to authenticated;
create or replace function public.roy_photo_before_post()
returns trigger language plpgsql security definer set search_path='' as $$
declare target_private boolean;
begin
 -- Only trusted SQL imports can set legacy_id; API column grants prevent that.
 if auth.uid() is null and new.legacy_id is not null then return new; end if;
 if new.user_id is distinct from auth.uid() or not public.roy_top_has_verified_email() then
  raise exception using errcode='42501',message='Verified email required'; end if;
 select nickname into new.name from public.roy_top_profiles where user_id=auth.uid();
 if new.name is null then raise exception using errcode='23514',message='Set account nickname first'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text,1));
 if (select count(*) from (select created_at from public.roy_photo_messages where user_id=auth.uid()
 union all select created_at from public.roy_photo_replies where user_id=auth.uid()) x where created_at>clock_timestamp()-interval '1 hour')>=20
 or exists(select 1 from (select created_at from public.roy_photo_messages where user_id=auth.uid()
 union all select created_at from public.roy_photo_replies where user_id=auth.uid()) x where created_at>clock_timestamp()-interval '30 seconds') then
 raise exception using errcode='P0001',message='Posting too frequently'; end if;
 new.message:=btrim(new.message);
 if TG_TABLE_NAME='roy_photo_replies' then
  if new.parent_reply_id is null then
   select name into new.reply_to from public.roy_photo_messages where id=new.message_id and deleted_at is null
    and (not private or user_id=auth.uid() or public.roy_site_is_admin());
  else
   select r.name,r.private into new.reply_to,target_private from public.roy_photo_replies r
    join public.roy_photo_messages m on m.id=r.message_id
    where r.id=new.parent_reply_id and r.message_id=new.message_id and r.deleted_at is null and m.deleted_at is null
     and (not m.private or m.user_id=auth.uid() or public.roy_site_is_admin())
     and (not r.private or r.user_id=auth.uid() or m.user_id=auth.uid() or public.roy_site_is_admin()) for key share of r,m;
   if target_private then new.private:=true;end if;
  end if;
  if new.reply_to is null then raise exception using errcode='42501',message='Reply target unavailable'; end if;
 end if;
 return new;
end $$;
revoke all on function public.roy_photo_before_post() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
