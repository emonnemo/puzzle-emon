-- Puzzle Emon — Phase 2 Supabase Schema & Row Level Security
-- Run this SQL in your Supabase project's SQL Editor.

-- 1. Puzzles table (stores immutable cut configuration + image path + share link)
create table if not exists public.puzzles (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid references auth.users (id) on delete set null,
  share_slug text not null unique,
  title text not null,
  image_storage_path text not null,
  aspect_ratio_id text not null check (aspect_ratio_id in ('50:70', '70:50', '50:50', '30:90')),
  difficulty text not null check (difficulty in ('casual', 'classic', 'medium', 'challenge')),
  cols integer not null check (cols > 0 and cols <= 50),
  rows integer not null check (rows > 0 and rows <= 50),
  seed bigint not null,
  rotation_enabled boolean not null default true,
  face_down_scramble boolean not null default true,
  is_public boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_puzzles_share_slug on public.puzzles (share_slug);
create index if not exists idx_puzzles_creator on public.puzzles (creator_id);

-- 2. Puzzle Sessions table (stores per-user cloud save progress)
create table if not exists public.puzzle_sessions (
  id uuid primary key default gen_random_uuid(),
  puzzle_id uuid not null references public.puzzles (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  cluster_state jsonb not null default '[]'::jsonb,
  elapsed_seconds integer not null default 0,
  progress_pct integer not null default 0,
  surface text not null default 'oak' check (surface in ('oak', 'felt', 'marble')),
  completed boolean not null default false,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (puzzle_id, user_id)
);

create index if not exists idx_sessions_user_updated on public.puzzle_sessions (user_id, updated_at desc);

-- 3. Explicit Role Grants + Row-Level Security
grant usage on schema public to anon, authenticated;
grant select on public.puzzles to anon;
grant select, insert, update, delete on public.puzzles to authenticated;
grant select, insert, update, delete on public.puzzle_sessions to authenticated;

alter table public.puzzles enable row level security;
alter table public.puzzle_sessions enable row level security;

-- Puzzles policies:
-- Anyone can read a public shared puzzle (or their own private puzzles)
drop policy if exists "Read public or own puzzles" on public.puzzles;
create policy "Read public or own puzzles"
  on public.puzzles for select
  using (is_public = true or auth.uid() = creator_id);

-- Signed-in users can create puzzles owned by themselves
drop policy if exists "Authenticated users can insert puzzles" on public.puzzles;
create policy "Authenticated users can insert puzzles"
  on public.puzzles for insert
  to authenticated
  with check (auth.uid() = creator_id);

-- Creators can update/delete their own puzzles
drop policy if exists "Creators can update own puzzles" on public.puzzles;
create policy "Creators can update own puzzles"
  on public.puzzles for update
  to authenticated
  using (auth.uid() = creator_id);

drop policy if exists "Creators can delete own puzzles" on public.puzzles;
create policy "Creators can delete own puzzles"
  on public.puzzles for delete
  to authenticated
  using (auth.uid() = creator_id);

-- Puzzle Sessions policies: strictly private per user
drop policy if exists "Users read own sessions" on public.puzzle_sessions;
create policy "Users read own sessions"
  on public.puzzle_sessions for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users insert own sessions" on public.puzzle_sessions;
create policy "Users insert own sessions"
  on public.puzzle_sessions for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own sessions" on public.puzzle_sessions;
create policy "Users update own sessions"
  on public.puzzle_sessions for update
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users delete own sessions" on public.puzzle_sessions;
create policy "Users delete own sessions"
  on public.puzzle_sessions for delete
  to authenticated
  using (auth.uid() = user_id);

-- 4. Storage bucket for cropped puzzle images
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'puzzle-images',
  'puzzle-images',
  true,
  5242880, -- 5MB max per optimized cropped JPEG
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

-- Storage policies: public read (via unguessable folder/filename), authenticated user write to own folder
drop policy if exists "Public read puzzle images" on storage.objects;
create policy "Public read puzzle images"
  on storage.objects for select
  using (bucket_id = 'puzzle-images');

drop policy if exists "Authenticated upload own puzzle images" on storage.objects;
create policy "Authenticated upload own puzzle images"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'puzzle-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Authenticated delete own puzzle images" on storage.objects;
create policy "Authenticated delete own puzzle images"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'puzzle-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
