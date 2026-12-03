-- Puzzle Emon — Self-Hosted PostgreSQL Schema
-- Automatically applied on server startup (idempotent).

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists user_sessions (
  token_hash text primary key,
  user_id uuid not null references users (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_user_sessions_user on user_sessions (user_id);
create index if not exists idx_user_sessions_expires on user_sessions (expires_at);

create table if not exists puzzles (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid references users (id) on delete set null,
  share_slug text not null unique,
  title text not null,
  image_filename text not null,
  aspect_ratio_id text not null check (aspect_ratio_id in ('50:70', '70:50', '50:50', '30:90')),
  difficulty text not null check (difficulty in ('casual', 'classic', 'medium', 'challenge')),
  cut_style text not null default 'classic' check (cut_style in ('classic', 'random')),
  cols integer not null check (cols > 0 and cols <= 50),
  rows integer not null check (rows > 0 and rows <= 50),
  seed bigint not null,
  rotation_enabled boolean not null default true,
  face_down_scramble boolean not null default true,
  is_public boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_puzzles_share_slug on puzzles (share_slug);
create index if not exists idx_puzzles_creator on puzzles (creator_id);

create table if not exists puzzle_sessions (
  id uuid primary key default gen_random_uuid(),
  puzzle_id uuid not null references puzzles (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  cluster_state jsonb not null default '[]'::jsonb,
  elapsed_seconds integer not null default 0,
  progress_pct integer not null default 0,
  surface text not null default 'oak' check (surface in ('oak', 'felt', 'marble')),
  completed boolean not null default false,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (puzzle_id, user_id)
);

create index if not exists idx_puzzle_sessions_user_updated on puzzle_sessions (user_id, updated_at desc);
