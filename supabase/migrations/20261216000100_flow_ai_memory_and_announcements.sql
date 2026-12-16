create table if not exists public.flow_ai_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  content text not null check (char_length(content) between 1 and 4000),
  memory_type text not null default 'preference'
    check (memory_type in ('preference', 'project', 'goal', 'workflow', 'other')),
  importance smallint not null default 3 check (importance between 1 and 5),
  search_vector tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(content, '')), 'B')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists flow_ai_memories_user_updated_idx
  on public.flow_ai_memories (user_id, updated_at desc);
create index if not exists flow_ai_memories_search_idx
  on public.flow_ai_memories using gin (search_vector);
alter table public.flow_ai_memories enable row level security;
drop policy if exists "Users can read their own Flow memories" on public.flow_ai_memories;
create policy "Users can read their own Flow memories"
  on public.flow_ai_memories for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "Users can create their own Flow memories" on public.flow_ai_memories;
create policy "Users can create their own Flow memories"
  on public.flow_ai_memories for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "Users can update their own Flow memories" on public.flow_ai_memories;
create policy "Users can update their own Flow memories"
  on public.flow_ai_memories for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "Users can delete their own Flow memories" on public.flow_ai_memories;
create policy "Users can delete their own Flow memories"
  on public.flow_ai_memories for delete to authenticated
  using ((select auth.uid()) = user_id);
create or replace function public.search_flow_ai_memories(p_query text default '', p_limit integer default 6)
returns table (id uuid, title text, content text, memory_type text, importance smallint, updated_at timestamptz, rank real)
language sql stable security invoker set search_path = public
as $$
  select m.id, m.title, m.content, m.memory_type, m.importance, m.updated_at,
    case when coalesce(trim(p_query), '') = '' then 0::real
      else ts_rank(m.search_vector, websearch_to_tsquery('english', p_query)) end as rank
  from public.flow_ai_memories m
  where m.user_id = (select auth.uid())
    and (coalesce(trim(p_query), '') = ''
      or m.search_vector @@ websearch_to_tsquery('english', p_query)
      or m.title ilike '%' || left(p_query, 80) || '%')
  order by case when coalesce(trim(p_query), '') = '' then 0::real
      else ts_rank(m.search_vector, websearch_to_tsquery('english', p_query)) end desc,
    m.importance desc, m.updated_at desc
  limit least(greatest(coalesce(p_limit, 6), 1), 12);
$$;
revoke all on function public.search_flow_ai_memories(text, integer) from public;
grant execute on function public.search_flow_ai_memories(text, integer) to authenticated;

create table if not exists public.flow_ai_announcements (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete restrict,
  title text not null check (char_length(title) between 1 and 140),
  body text not null check (char_length(body) between 1 and 4000),
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  published_at timestamptz
);
create index if not exists flow_ai_announcements_published_idx
  on public.flow_ai_announcements (published_at desc)
  where status = 'published';
alter table public.flow_ai_announcements enable row level security;
drop policy if exists "Authenticated users can read published Flow announcements" on public.flow_ai_announcements;
create policy "Authenticated users can read published Flow announcements"
  on public.flow_ai_announcements for select to authenticated
  using (status = 'published');
revoke all on public.flow_ai_announcements from anon, authenticated;
grant select on public.flow_ai_announcements to authenticated;
