create or replace function public.publish_flow_ai_announcement(
  p_title text,
  p_body text
)
returns public.flow_ai_announcements
language plpgsql
security definer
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
