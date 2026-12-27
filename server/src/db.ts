import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is missing");

export const db = new pg.Pool({
  connectionString: url,
  // Supabase needs TLS; a local Postgres usually has none
  ssl: url.includes("localhost") ? false : { rejectUnauthorized: false },
  max: 5,
});
db.on("error", (e) => console.error("db pool:", e.message));

// Safe to run on every start: creates only what is missing
export async function migrate() {
  await db.query(`
    create table if not exists users (
      id serial primary key, email text not null unique, password_hash text not null,
      name text not null, role text not null default 'fan' check (role in ('fan','admin')));
    create table if not exists matches (
      id text primary key, team_a text not null, team_b text not null, status text not null default 'live');
    create table if not exists balls (
      match_id text not null references matches(id), seq int not null, game int not null,
      innings int not null, over_no int not null, ball_no int not null,
      batter text not null, bowler text not null, runs_bat int not null default 0,
      extras int not null default 0, extra_type text, wicket_type text, player_out text,
      commentary text, created_at timestamptz not null default now(), primary key (match_id, seq));
    create table if not exists predictions (
      id serial primary key, user_id int not null references users(id),
      match_id text not null references matches(id), game int not null, innings int not null,
      over_no int not null, bucket text not null, points int,
      unique (user_id, match_id, game, innings, over_no));
    create table if not exists chat_messages (
      id serial primary key, match_id text not null references matches(id),
      user_id int not null references users(id), text text not null,
      created_at timestamptz not null default now());
    create table if not exists ai_cache (key text primary key, text text not null);
    create table if not exists push_subscriptions (endpoint text primary key, user_id int not null references users(id), data jsonb not null);
    alter table users add column if not exists token_version int not null default 0;
    alter table push_subscriptions enable row level security;
    alter table users enable row level security;
    alter table matches enable row level security;
    alter table balls enable row level security;
    alter table predictions enable row level security;
    alter table chat_messages enable row level security;
    alter table ai_cache enable row level security;
    insert into matches (id, team_a, team_b) values ('demo','Mumbai','Chennai') on conflict do nothing;
  `);
}
