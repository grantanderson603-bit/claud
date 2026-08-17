-- Shared trip state for the Anderson Family 2026 Myrtle Beach dashboard.
--
-- One row holds the whole trip document. The client merges per entity by
-- `updatedAt` before writing, so two people editing different things at the
-- same time do not clobber each other.
--
-- Run this in the Supabase SQL editor (Dashboard → SQL → New query).

create table if not exists public.trip_state (
  id          text primary key,
  doc         jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

-- Seed the row the app expects (matches VITE_TRIP_ID).
insert into public.trip_state (id, doc)
values ('anderson-myrtle-2026', '{}'::jsonb)
on conflict (id) do nothing;

alter table public.trip_state enable row level security;

-- This is a private family trip on an unguessable URL, not a public service.
-- The anon key can read and write only this one row — nothing else in the
-- project is exposed. If you would rather lock it down further, swap these
-- policies for Supabase Auth and require an authenticated session.
drop policy if exists "trip read" on public.trip_state;
create policy "trip read"
  on public.trip_state for select
  using (id = 'anderson-myrtle-2026');

drop policy if exists "trip insert" on public.trip_state;
create policy "trip insert"
  on public.trip_state for insert
  with check (id = 'anderson-myrtle-2026');

drop policy if exists "trip update" on public.trip_state;
create policy "trip update"
  on public.trip_state for update
  using (id = 'anderson-myrtle-2026')
  with check (id = 'anderson-myrtle-2026');

-- Keep updated_at honest even if a client forgets to send it.
create or replace function public.touch_trip_state()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trip_state_touch on public.trip_state;
create trigger trip_state_touch
  before insert or update on public.trip_state
  for each row execute function public.touch_trip_state();
