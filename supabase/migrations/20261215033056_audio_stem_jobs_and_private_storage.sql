-- Secure private storage and job tracking for hosted AI stem separation.
create table if not exists public.audio_stem_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  prediction_id text not null unique,
  source_path text not null,
  model_name text not null,
  status text not null default 'starting'
    check (status in ('starting','processing','succeeded','failed','canceled')),
  output_paths jsonb not null default '{}'::jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.audio_stem_jobs enable row level security;

create policy "sp_audio_stem_jobs_select_own"
  on public.audio_stem_jobs for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "sp_audio_stem_jobs_insert_own"
  on public.audio_stem_jobs for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "sp_audio_stem_jobs_update_own"
  on public.audio_stem_jobs for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "sp_audio_stem_jobs_delete_own"
  on public.audio_stem_jobs for delete to authenticated
  using ((select auth.uid()) = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'sp-audio-stems',
  'sp-audio-stems',
  false,
  52428800,
  array['audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/flac','audio/ogg','audio/mp4','audio/aac','audio/webm','application/octet-stream']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "sp_audio_stems_insert_own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'sp-audio-stems'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "sp_audio_stems_select_own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'sp-audio-stems'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "sp_audio_stems_update_own"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'sp-audio-stems'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'sp-audio-stems'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "sp_audio_stems_delete_own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'sp-audio-stems'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
