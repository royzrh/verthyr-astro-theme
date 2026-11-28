begin;
alter table public.roy_top_comments add column if not exists parent_id uuid references public.roy_top_comments(id) on delete set null;
create index if not exists roy_top_comments_parent_date on public.roy_top_comments(parent_id, created_at, id);
grant insert (parent_id) on public.roy_top_comments to authenticated;

create or replace function public.roy_top_validate_reply()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.parent_id is not null and not exists (
    select 1 from public.roy_top_comments p where p.id = new.parent_id
      and p.page_path = new.page_path and p.status = 'approved' and p.parent_id is null
  ) then
    raise exception using errcode = '23514', message = 'Reply target is unavailable';
  end if;
  return new;
end;
$$;
revoke all on function public.roy_top_validate_reply() from public, anon, authenticated;
drop trigger if exists roy_top_validate_reply on public.roy_top_comments;
create trigger roy_top_validate_reply before insert on public.roy_top_comments
for each row execute function public.roy_top_validate_reply();
commit;
