-- SP-Flow push notification storage.
-- Only the Supabase Edge Function service role can read or write these tables.

create extension if not exists pgcrypto;

create table if not exists public.sp_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  subscription jsonb not null,
  device_id text not null,
  categories text[] not null default array[
    'announcements','new-tools','studio','audio','maintenance','account'
  ]::text[],
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_sent_at timestamptz
);

create index if not exists sp_push_subscriptions_categories_gin
  on public.sp_push_subscriptions using gin (categories);

create table if not exists public.sp_notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  kind text not null check (kind in (
    'announcements','new-tools','studio','audio','maintenance','account'
  )),
  audience text not null check (audience in ('all','interested')),
  url text not null default '#notifications',
  status text not null default 'sending' check (status in ('sending','sent','partial','failed')),
  targeted_count integer not null default 0 check (targeted_count >= 0),
  delivered_count integer not null default 0 check (delivered_count >= 0),
  failed_count integer not null default 0 check (failed_count >= 0),
  created_by text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists sp_notifications_sent_at_idx
  on public.sp_notifications (sent_at desc)
  where status in ('sent','partial');

alter table public.sp_push_subscriptions enable row level security;
alter table public.sp_notifications enable row level security;

revoke all on public.sp_push_subscriptions from anon, authenticated;
revoke all on public.sp_notifications from anon, authenticated;
grant all on public.sp_push_subscriptions to service_role;
grant all on public.sp_notifications to service_role;
