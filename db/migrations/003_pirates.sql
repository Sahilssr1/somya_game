-- Pirates of the Lost Words: one save per player, and the rooms people meet in.
create table pirate_saves (
  player_id uuid primary key references players (id) on delete cascade,
  save jsonb not null,
  -- Copies of the numbers the leaderboard sorts by.
  xp integer not null default 0,
  words integer not null default 0,
  -- The room the player is in. Only that room may write, so one left behind cannot undo later progress.
  room       text,
  updated_at timestamptz not null default now()
);
create index pirate_saves_xp_idx on pirate_saves (xp desc);

create table pirate_rooms (
  code text primary key,
  name text not null,
  open boolean not null,
  pvp boolean not null default false,
  solo boolean not null default false,
  owner_id uuid references players (id) on delete set null,
  -- The server instance that runs this room's world, until the lease runs out.
  host text,
  lease_until timestamptz,
  created_at timestamptz not null default now(),
  active_at timestamptz not null default now()
);
create index pirate_rooms_open_idx on pirate_rooms (active_at desc) where open;

create table pirate_presence (
  room text not null references pirate_rooms (code) on delete cascade,
  player_id uuid not null references players (id) on delete cascade,
  instance text not null,
  seen_at timestamptz not null default now(),
  primary key (room, player_id)
);
