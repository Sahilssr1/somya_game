-- Progress through The Lost Lexicon. An island is won by solving its mystery word, so each row points at that solved game.
create table voyage (
  player_id uuid not null references players (id) on delete cascade,
  island integer not null check (island between 0 and 4),
  session_id uuid not null unique references sessions (id) on delete cascade,
  won_at timestamptz not null default now(),
  primary key (player_id, island)
);
