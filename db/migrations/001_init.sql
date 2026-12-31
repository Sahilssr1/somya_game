create table puzzles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  mode text not null check (mode in ('lingoword','language-explorer','lost-in-translation','phrase-detective')),
  difficulty text not null check (difficulty in ('easy','medium','hard')),
  pool text not null default 'daily' check (pool in ('daily','practice')),
  status text not null default 'published' check (status in ('published','draft','retired')),
  -- Set by a linguist in the admin once the content has been checked.
  reviewed boolean not null default false,
  -- 'seed' rows follow content/*.json; editing one in the admin turns it into 'admin'.
  source text not null default 'seed' check (source in ('seed','admin')),
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index puzzles_mode_idx on puzzles (mode, status, pool);

create table daily_schedule (
  day date not null,
  mode text not null,
  puzzle_id uuid not null references puzzles (id),
  pinned boolean not null default false,
  primary key (day, mode)
);
create index daily_schedule_puzzle_idx on daily_schedule (puzzle_id);

create table players (
  id uuid primary key default gen_random_uuid(),
  name text,
  avatar text not null default 'अ',
  xp integer not null default 0,
  sync_hash text unique,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create unique index players_name_idx on players (lower(name)) where name is not null;

-- One row per signed-in browser. Only a hash of the cookie is stored.
create table player_tokens (
  token_hash text primary key,
  player_id uuid not null references players (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index player_tokens_player_idx on player_tokens (player_id);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players (id) on delete cascade,
  puzzle_id uuid not null references puzzles (id),
  mode text not null,
  kind text not null check (kind in ('daily','archive','practice')),
  day date,
  difficulty text not null,
  -- A copy of the puzzle, so an edit in the admin never changes a game in progress.
  data jsonb not null,
  state jsonb not null,
  status text not null default 'active' check (status in ('active','won','lost')),
  turn integer not null default 0,
  score integer,
  xp integer,
  duration_ms integer,
  -- True when a daily puzzle was finished on its own day. Only these reach the leaderboards.
  counted boolean not null default false,
  tries integer,
  unlocked jsonb not null default '[]',
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  check ((kind = 'practice') = (day is null))
);
create unique index sessions_one_per_day_idx on sessions (player_id, mode, day) where day is not null;
create index sessions_leaderboard_idx on sessions (day, player_id) where counted;
create index sessions_player_idx on sessions (player_id, mode, puzzle_id);

create table achievements (
  player_id uuid not null references players (id) on delete cascade,
  key text not null,
  earned_at timestamptz not null default now(),
  primary key (player_id, key)
);

create table rate_limits (
  key text primary key,
  count integer not null,
  resets_at timestamptz not null
);
