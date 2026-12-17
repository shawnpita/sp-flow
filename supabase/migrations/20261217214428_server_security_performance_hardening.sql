-- Harden the shared application-state policies and remove elevated execution
-- from the announcement RPC while preserving its admin-only behavior.
drop policy if exists "admin writes" on public.site_data;

create policy "admin inserts"
  on public.site_data
  for insert to authenticated
  with check ((select auth.jwt() ->> 'email') = 'b48789875@gmail.com');

create policy "admin updates"
  on public.site_data
  for update to authenticated
  using ((select auth.jwt() ->> 'email') = 'b48789875@gmail.com')
  with check ((select auth.jwt() ->> 'email') = 'b48789875@gmail.com');

create policy "admin deletes"
  on public.site_data
  for delete to authenticated
  using ((select auth.jwt() ->> 'email') = 'b48789875@gmail.com');

drop policy if exists "Flow admins can publish announcements" on public.flow_ai_announcements;

create policy "Flow admins can publish announcements"
  on public.flow_ai_announcements
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and lower(coalesce((select auth.jwt() -> 'app_metadata' ->> 'role'), '')) = 'admin'
    and created_by = (select auth.uid())
    and status = 'published'
    and published_at is not null
  );

grant insert on public.flow_ai_announcements to authenticated;

create or replace function public.publish_flow_ai_announcement(
  p_title text,
  p_body text
)
returns public.flow_ai_announcements
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  published public.flow_ai_announcements;
  safe_title text := left(trim(coalesce(p_title, '')), 140);
  safe_body text := left(trim(coalesce(p_body, '')), 4000);
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '42501';
  end if;

  if lower(coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '')) <> 'admin' then
    raise exception 'This announcement action requires the administrator role claim.' using errcode = '42501';
  end if;

  if safe_title = '' or safe_body = '' then
    raise exception 'Announcement title and body are required.' using errcode = '22023';
  end if;

  insert into public.flow_ai_announcements (
    created_by, title, body, status, published_at
  )
  values (
    auth.uid(), safe_title, safe_body, 'published', now()
  )
  returning * into published;

  return published;
end;
$$;

revoke all on function public.publish_flow_ai_announcement(text, text) from public, anon;
grant execute on function public.publish_flow_ai_announcement(text, text) to authenticated;
