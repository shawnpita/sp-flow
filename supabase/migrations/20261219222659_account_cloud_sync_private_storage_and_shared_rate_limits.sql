-- Reconstruct the existing shared app-data schema and make per-user cloud state reproducible.
create table if not exists public.site_data (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.site_data enable row level security;
grant select on public.site_data to anon, authenticated;
grant insert, update, delete on public.site_data to authenticated;

drop policy if exists "anyone can read" on public.site_data;
create policy "anyone can read" on public.site_data
  for select to public using (true);
drop policy if exists "admin inserts" on public.site_data;
create policy "admin inserts" on public.site_data
  for insert to authenticated
  with check ((select auth.jwt() ->> 'email') = 'b48789875@gmail.com');
drop policy if exists "admin updates" on public.site_data;
create policy "admin updates" on public.site_data
  for update to authenticated
  using ((select auth.jwt() ->> 'email') = 'b48789875@gmail.com')
  with check ((select auth.jwt() ->> 'email') = 'b48789875@gmail.com');
drop policy if exists "admin deletes" on public.site_data;
create policy "admin deletes" on public.site_data
  for delete to authenticated
  using ((select auth.jwt() ->> 'email') = 'b48789875@gmail.com');

-- Preserve the existing public images bucket for app artwork and public assets.
insert into storage.buckets (id, name, public)
values ('images', 'images', true)
on conflict (id) do update set public = true;

-- Existing image writes remain admin-only. Add a WITH CHECK to UPDATE as well.
drop policy if exists "admin uploads" on storage.objects;
create policy "admin uploads" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'images'
    and (select auth.jwt() ->> 'email') = 'b48789875@gmail.com'
  );
drop policy if exists "admin updates" on storage.objects;
create policy "admin updates" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'images'
    and (select auth.jwt() ->> 'email') = 'b48789875@gmail.com'
  )
  with check (
    bucket_id = 'images'
    and (select auth.jwt() ->> 'email') = 'b48789875@gmail.com'
  );
drop policy if exists "admin deletes" on storage.objects;
create policy "admin deletes" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'images'
    and (select auth.jwt() ->> 'email') = 'b48789875@gmail.com'
  );

-- New private bucket for Pouch and account-owned project attachments.
insert into storage.buckets (id, name, public, file_size_limit)
values ('sp-user-files', 'sp-user-files', false, 104857600)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit;

drop policy if exists "sp_user_files_select_own" on storage.objects;
create policy "sp_user_files_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'sp-user-files'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "sp_user_files_insert_own" on storage.objects;
create policy "sp_user_files_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'sp-user-files'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "sp_user_files_update_own" on storage.objects;
create policy "sp_user_files_update_own" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'sp-user-files'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'sp-user-files'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "sp_user_files_delete_own" on storage.objects;
create policy "sp_user_files_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'sp-user-files'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create table if not exists public.user_workspace_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_workspace_state enable row level security;
grant select, insert, update, delete on public.user_workspace_state to authenticated;
drop policy if exists "Users read own workspace state" on public.user_workspace_state;
create policy "Users read own workspace state" on public.user_workspace_state
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users insert own workspace state" on public.user_workspace_state;
create policy "Users insert own workspace state" on public.user_workspace_state
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users update own workspace state" on public.user_workspace_state;
create policy "Users update own workspace state" on public.user_workspace_state
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "Users delete own workspace state" on public.user_workspace_state;
create policy "Users delete own workspace state" on public.user_workspace_state
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Shared, atomic per-account request counters; no client reads are needed.
create table if not exists public.sp_rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  bucket text not null check (bucket in ('sp-assistant', 'sp-flow-agent')),
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0 check (request_count >= 0),
  primary key (user_id, bucket)
);
alter table public.sp_rate_limits enable row level security;
grant select, insert, update, delete on public.sp_rate_limits to authenticated;
drop policy if exists "Users read own rate limits" on public.sp_rate_limits;
create policy "Users read own rate limits" on public.sp_rate_limits
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users insert own rate limits" on public.sp_rate_limits;
create policy "Users insert own rate limits" on public.sp_rate_limits
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users update own rate limits" on public.sp_rate_limits;
create policy "Users update own rate limits" on public.sp_rate_limits
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "Users delete own rate limits" on public.sp_rate_limits;
create policy "Users delete own rate limits" on public.sp_rate_limits
  for delete to authenticated using ((select auth.uid()) = user_id);

create or replace function public.consume_sp_rate_limit(
  p_bucket text,
  p_limit integer default 30,
  p_window_seconds integer default 60
)
returns boolean
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := (select auth.uid());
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

  insert into public.sp_rate_limits (user_id, bucket, window_started_at, request_count)
  values (v_user_id, p_bucket, now(), 1)
  on conflict (user_id, bucket) do update
    set window_started_at = case
          when public.sp_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds)
          then now()
          else public.sp_rate_limits.window_started_at
        end,
        request_count = case
          when public.sp_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds)
          then 1
          else public.sp_rate_limits.request_count + 1
        end
  returning request_count into v_count;

  return v_count <= p_limit;
end;
$$;
revoke all on function public.consume_sp_rate_limit(text, integer, integer) from public, anon;
grant execute on function public.consume_sp_rate_limit(text, integer, integer) to authenticated;
