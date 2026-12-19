-- Keep the privileged rate-limit implementation in the non-exposed schema.
grant usage on schema private to authenticated;

create or replace function private.consume_sp_rate_limit(
  p_bucket text,
  p_limit integer default 30,
  p_window_seconds integer default 60
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_count integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if p_bucket not in ('sp-assistant', 'sp-flow-agent')
     or p_limit < 1 or p_limit > 1000
     or p_window_seconds < 1 or p_window_seconds > 3600 then
    raise exception 'Invalid rate limit parameters.' using errcode = '22023';
  end if;

  insert into private.sp_rate_limits (user_id, bucket, window_started_at, request_count)
  values (v_user_id, p_bucket, pg_catalog.now(), 1)
  on conflict (user_id, bucket) do update
    set window_started_at = case
          when private.sp_rate_limits.window_started_at <= pg_catalog.now() - pg_catalog.make_interval(secs => p_window_seconds)
          then pg_catalog.now()
          else private.sp_rate_limits.window_started_at
        end,
        request_count = case
          when private.sp_rate_limits.window_started_at <= pg_catalog.now() - pg_catalog.make_interval(secs => p_window_seconds)
          then 1
          else private.sp_rate_limits.request_count + 1
        end
  returning request_count into v_count;

  return v_count <= p_limit;
end;
$$;
revoke all on function private.consume_sp_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function private.consume_sp_rate_limit(text, integer, integer) to authenticated;

-- PostgREST exposes this SECURITY INVOKER wrapper; privileged work stays private.
create or replace function public.consume_sp_rate_limit(
  p_bucket text,
  p_limit integer default 30,
  p_window_seconds integer default 60
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select private.consume_sp_rate_limit(p_bucket, p_limit, p_window_seconds);
$$;
revoke all on function public.consume_sp_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_sp_rate_limit(text, integer, integer) to authenticated;

-- Evaluate the admin JWT once per statement in the shared app-data policies.
drop policy if exists "admin inserts" on public.site_data;
create policy "admin inserts"
  on public.site_data for insert to authenticated
  with check (((select auth.jwt()) ->> 'email') = 'b48789875@gmail.com');

drop policy if exists "admin updates" on public.site_data;
create policy "admin updates"
  on public.site_data for update to authenticated
  using (((select auth.jwt()) ->> 'email') = 'b48789875@gmail.com')
  with check (((select auth.jwt()) ->> 'email') = 'b48789875@gmail.com');

drop policy if exists "admin deletes" on public.site_data;
create policy "admin deletes"
  on public.site_data for delete to authenticated
  using (((select auth.jwt()) ->> 'email') = 'b48789875@gmail.com');
