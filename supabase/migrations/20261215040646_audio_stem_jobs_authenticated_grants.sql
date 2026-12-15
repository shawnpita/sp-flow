-- Allow signed-in users to operate on their own stem-job rows.
-- Row-level security remains enabled and the existing auth.uid() policies
-- continue to restrict every operation to the owning user.
grant select, insert, update, delete on table public.audio_stem_jobs to authenticated;
