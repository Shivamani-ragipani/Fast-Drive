-- Optional: run in Supabase SQL editor. Anon key can insert/read leaderboard only.
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(display_name) between 1 and 16),
  created_at timestamptz default now()
);
create table if not exists public.leaderboard (
  id bigint generated always as identity primary key,
  player_name text not null check (char_length(player_name) between 1 and 16),
  score int not null check (score >= 0 and score < 1000000),
  environment text check (environment in ('desert','city','snow','mountain')),
  finish_time real,
  created_at timestamptz default now()
);
alter table public.leaderboard enable row level security;
create policy "read leaderboard" on public.leaderboard for select using (true);
create policy "insert leaderboard" on public.leaderboard for insert with check (true);
create index if not exists leaderboard_score_idx on public.leaderboard (score desc);
