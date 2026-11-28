begin;

create schema if not exists roy_private;
revoke all on schema roy_private from public, anon;
grant usage on schema roy_private to authenticated;

create or replace function roy_private.registered_accounts(p_offset integer, p_limit integer)
returns table (email text, nickname text, registered_at timestamptz, confirmed boolean, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(public.roy_moments_can_publish(), false) then
    raise exception using errcode = '42501', message = 'Administrator access required';
  end if;
  return query
  select u.email::text, p.nickname, u.created_at, u.email_confirmed_at is not null, u.last_sign_in_at
  from auth.users as u
  left join public.roy_top_profiles as p on p.user_id = u.id
  where u.email is not null and not coalesce(u.is_anonymous, false)
  order by u.created_at desc, u.id desc
  limit least(greatest(coalesce(p_limit, 51), 1), 101)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;
revoke all on function roy_private.registered_accounts(integer, integer) from public, anon;
grant execute on function roy_private.registered_accounts(integer, integer) to authenticated;

create or replace function public.roy_admin_registered_accounts(p_offset integer default 0, p_limit integer default 51)
returns table (email text, nickname text, registered_at timestamptz, confirmed boolean, last_sign_in_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select * from roy_private.registered_accounts(p_offset, p_limit);
$$;
revoke all on function public.roy_admin_registered_accounts(integer, integer) from public, anon;
grant execute on function public.roy_admin_registered_accounts(integer, integer) to authenticated;

commit;
