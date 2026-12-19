-- Keep shared rate-limit counters outside exposed schemas and inaccessible to clients.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.sp_rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  bucket text not null check (bucket in ('sp-assistant', 'sp-flow-agent')),
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0 check (request_count >= 0),
  primary key (user_id, bucket)
);

-- Preserve current windows/counters when moving from the initial public table.
insert into private.sp_rate_limits (user_id, bucket, window_started_at, request_count)
select user_id, bucket, window_started_at, request_count
from public.sp_rate_limits
on conflict (user_id, bucket) do update
set window_started_at = excluded.window_started_at,
    request_count = greatest(private.sp_rate_limits.request_count, excluded.request_count);

revoke all on table private.sp_rate_limits from public, anon, authenticated;
drop table if exists public.sp_rate_limits;

create or replace function public.consume_sp_rate_limit(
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

revoke all on function public.consume_sp_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_sp_rate_limit(text, integer, integer) to authenticated;
