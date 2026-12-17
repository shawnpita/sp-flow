-- Keep auth.jwt() as a statement-level init plan in RLS policies.
drop policy if exists "admin inserts" on public.site_data;
drop policy if exists "admin updates" on public.site_data;
drop policy if exists "admin deletes" on public.site_data;

create policy "admin inserts"
  on public.site_data
  for insert to authenticated
  with check (((select auth.jwt()) ->> 'email') = 'b48789875@gmail.com');

create policy "admin updates"
  on public.site_data
  for update to authenticated
  using (((select auth.jwt()) ->> 'email') = 'b48789875@gmail.com')
  with check (((select auth.jwt()) ->> 'email') = 'b48789875@gmail.com');

create policy "admin deletes"
  on public.site_data
  for delete to authenticated
  using (((select auth.jwt()) ->> 'email') = 'b48789875@gmail.com');

drop policy if exists "Flow admins can publish announcements" on public.flow_ai_announcements;

create policy "Flow admins can publish announcements"
  on public.flow_ai_announcements
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and lower(coalesce(((select auth.jwt()) -> 'app_metadata' ->> 'role'), '')) = 'admin'
    and created_by = (select auth.uid())
    and status = 'published'
    and published_at is not null
  );
