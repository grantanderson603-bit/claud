-- Kept — initial schema (covers P1–P4 so later phases add behaviour, not structure).
--
-- Every table has an owner_id and Row Level Security: a signed-in user can only
-- see and change their own rows. Sharing (P4) will add extra SELECT/UPDATE
-- policies driven by the `shares` table.
--
-- Sync model: the browser keeps everything in IndexedDB and pushes rows here.
-- `updated_at` is the client's edit time (used for last-writer-wins).
-- `synced_at` is set by the server on every write and is the pull cursor, so a
-- device with a wrong clock can never hide its changes from other devices.

create extension if not exists vector;
create extension if not exists pgcrypto;

-- ───────────────────────────── Enums ─────────────────────────────
do $$ begin
  create type note_source as enum ('typed','voice','clip','email','api','import','share','chat');
exception when duplicate_object then null; end $$;
do $$ begin
  create type version_reason as enum ('edit','restore','cleanup','voice','chat','import');
exception when duplicate_object then null; end $$;
do $$ begin
  create type attachment_kind as enum ('image','pdf','file','audio','email');
exception when duplicate_object then null; end $$;
do $$ begin
  create type attachment_status as enum ('processing','understood','error','external');
exception when duplicate_object then null; end $$;
do $$ begin
  create type share_resource as enum ('note','collection','template');
exception when duplicate_object then null; end $$;
do $$ begin
  create type share_role as enum ('viewer','editor');
exception when duplicate_object then null; end $$;
do $$ begin
  create type chat_feedback as enum ('up','down');
exception when duplicate_object then null; end $$;

-- Server-side write time, used as the pull cursor.
create or replace function kept_touch_synced_at() returns trigger
language plpgsql as $$
begin
  new.synced_at := clock_timestamp();
  return new;
end $$;

-- ───────────────────────────── Notes ─────────────────────────────
create table if not exists notes (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default '',
  content_json jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}',
  content_md text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  trashed_at timestamptz,
  pinned_at timestamptz,
  pin_order integer,
  source note_source not null default 'typed',
  source_meta jsonb not null default '{}',
  synced_at timestamptz not null default clock_timestamp()
);
create index if not exists notes_owner_synced on notes (owner_id, synced_at);
create index if not exists notes_owner_updated on notes (owner_id, updated_at desc);
create index if not exists notes_trashed on notes (trashed_at) where trashed_at is not null;

create table if not exists note_versions (
  id uuid primary key,
  note_id uuid not null references notes(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  content_json jsonb not null,
  content_md text not null default '',
  title text not null default '',
  author_id uuid references auth.users(id) on delete set null,
  author_label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reason version_reason not null default 'edit',
  synced_at timestamptz not null default clock_timestamp()
);
create index if not exists note_versions_note on note_versions (note_id, created_at desc);
create index if not exists note_versions_owner_synced on note_versions (owner_id, synced_at);

-- ───────────────────────────── Collections ─────────────────────────────
create table if not exists collections (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  pinned_at timestamptz,
  pin_order integer,
  trashed_at timestamptz,
  synced_at timestamptz not null default clock_timestamp()
);
create index if not exists collections_owner_synced on collections (owner_id, synced_at);

-- Membership. Removal is a soft delete (deleted = true) so it reaches other devices.
create table if not exists note_collections (
  note_id uuid not null references notes(id) on delete cascade,
  collection_id uuid not null references collections(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp(),
  primary key (note_id, collection_id)
);
create index if not exists note_collections_collection on note_collections (collection_id);
create index if not exists note_collections_owner_synced on note_collections (owner_id, synced_at);

-- Links created by @ mentions (soft-deleted when the mention is removed).
create table if not exists note_links (
  from_note uuid not null references notes(id) on delete cascade,
  to_note uuid not null references notes(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp(),
  primary key (from_note, to_note)
);
create index if not exists note_links_to on note_links (to_note);
create index if not exists note_links_owner_synced on note_links (owner_id, synced_at);

-- ───────────────────────────── Files ─────────────────────────────
create table if not exists attachments (
  id uuid primary key,
  note_id uuid not null references notes(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind attachment_kind not null default 'file',
  name text not null default 'file',
  storage_path text,
  mime text not null default 'application/octet-stream',
  bytes bigint not null default 0,
  status attachment_status not null default 'external',
  page_count integer,
  extracted_text text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default clock_timestamp()
);
create index if not exists attachments_note on attachments (note_id);
create index if not exists attachments_owner_synced on attachments (owner_id, synced_at);

-- Text chunks + embeddings for Deep Search, Heads Up and Chat retrieval (P2).
create table if not exists chunks (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references notes(id) on delete cascade,
  attachment_id uuid references attachments(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  ordinal integer not null default 0,
  text text not null,
  embedding vector(1536),
  page integer,
  created_at timestamptz not null default now()
);
create index if not exists chunks_note on chunks (note_id);
create index if not exists chunks_embedding on chunks using hnsw (embedding vector_cosine_ops);

create table if not exists voice_recordings (
  id uuid primary key,
  note_id uuid not null references notes(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  storage_path text,
  duration_s numeric,
  transcript_json jsonb not null default '{"segments":[]}',
  status text not null default 'processing' check (status in ('processing','ready','error')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default clock_timestamp()
);
create index if not exists voice_recordings_note on voice_recordings (note_id);
create index if not exists voice_recordings_owner_synced on voice_recordings (owner_id, synced_at);

-- ───────────────────────────── Templates ─────────────────────────────
create table if not exists templates (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  content_json jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}',
  collection_ids uuid[] not null default '{}',
  shared_with text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp()
);
create index if not exists templates_owner_synced on templates (owner_id, synced_at);

-- ───────────────────────────── Chat (P2) ─────────────────────────────
create table if not exists chats (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default '',
  model text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists chat_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references chats(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant','system','tool')),
  parts jsonb not null default '[]',
  feedback chat_feedback,
  feedback_text text,
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_chat on chat_messages (chat_id, created_at);

-- ───────────────────────────── Sharing (P4) ─────────────────────────────
create table if not exists shares (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  resource_type share_resource not null,
  resource_id uuid not null,
  grantee_email text not null,
  grantee_id uuid references auth.users(id) on delete cascade,
  role share_role not null default 'viewer',
  invited_at timestamptz not null default now(),
  unique (resource_type, resource_id, grantee_email)
);

-- ───────────────────────────── Capture (P3) ─────────────────────────────
create table if not exists api_tokens (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create table if not exists email_senders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  email text not null,
  verified_at timestamptz,
  instructions text not null default '',
  unique (owner_id, email)
);

create table if not exists user_settings (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  email_instructions text not null default '',
  default_model text,
  theme text not null default 'system'
);

-- ───────────────────────────── Tombstones ─────────────────────────────
-- Permanent deletions, so they reach other devices. id = '<table>:<row id>'.
create table if not exists tombstones (
  id text primary key,
  table_name text not null,
  row_id text not null,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  deleted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default clock_timestamp()
);
create index if not exists tombstones_owner_synced on tombstones (owner_id, synced_at);

-- ───────────────────────────── synced_at triggers ─────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['notes','note_versions','collections','note_collections','note_links',
                           'attachments','voice_recordings','templates','tombstones']
  loop
    execute format('drop trigger if exists %I_synced_at on %I', t, t);
    execute format('create trigger %I_synced_at before insert or update on %I
                    for each row execute function kept_touch_synced_at()', t, t);
  end loop;
end $$;

-- ───────────────────────────── Row Level Security ─────────────────────────────
-- Every table: the owner can select, insert, update and delete their own rows.
do $$
declare t text;
begin
  foreach t in array array['notes','note_versions','collections','note_collections','note_links',
                           'attachments','chunks','voice_recordings','templates','chats','chat_messages',
                           'shares','api_tokens','email_senders','user_settings','tombstones']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_owner_select', t);
    execute format('drop policy if exists %I on %I', t || '_owner_insert', t);
    execute format('drop policy if exists %I on %I', t || '_owner_update', t);
    execute format('drop policy if exists %I on %I', t || '_owner_delete', t);
    execute format('create policy %I on %I for select to authenticated using (owner_id = auth.uid())', t || '_owner_select', t);
    execute format('create policy %I on %I for insert to authenticated with check (owner_id = auth.uid())', t || '_owner_insert', t);
    execute format('create policy %I on %I for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())', t || '_owner_update', t);
    execute format('create policy %I on %I for delete to authenticated using (owner_id = auth.uid())', t || '_owner_delete', t);
  end loop;
end $$;

-- Child rows must point at a parent the same user owns (stops linking into
-- someone else's note by guessing an id).
create or replace function kept_owns_note(n uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from notes where id = n and owner_id = auth.uid());
$$;
create or replace function kept_owns_collection(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from collections where id = c and owner_id = auth.uid());
$$;

drop policy if exists note_collections_owner_insert on note_collections;
create policy note_collections_owner_insert on note_collections for insert to authenticated
  with check (owner_id = auth.uid() and kept_owns_note(note_id) and kept_owns_collection(collection_id));
drop policy if exists note_links_owner_insert on note_links;
create policy note_links_owner_insert on note_links for insert to authenticated
  with check (owner_id = auth.uid() and kept_owns_note(from_note) and kept_owns_note(to_note));
drop policy if exists note_versions_owner_insert on note_versions;
create policy note_versions_owner_insert on note_versions for insert to authenticated
  with check (owner_id = auth.uid() and kept_owns_note(note_id));
drop policy if exists attachments_owner_insert on attachments;
create policy attachments_owner_insert on attachments for insert to authenticated
  with check (owner_id = auth.uid() and kept_owns_note(note_id));

-- ───────────────────────────── Trash: 30-day auto-delete ─────────────────────────────
-- The app also sweeps expired trash every time it loads. To have the database
-- do it even when no device is open, enable the pg_cron extension
-- (Database → Extensions → pg_cron) and run once:
--   select cron.schedule('kept-purge-trash', '17 3 * * *', $$select kept_purge_trash()$$);
create or replace function kept_purge_trash() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer := 0; c integer := 0;
begin
  insert into tombstones (id, table_name, row_id, owner_id, deleted_at, updated_at)
    select 'notes:' || id, 'notes', id::text, owner_id, now(), now()
    from notes where trashed_at < now() - interval '30 days'
    on conflict (id) do update set deleted_at = excluded.deleted_at, updated_at = excluded.updated_at;
  delete from notes where trashed_at < now() - interval '30 days';
  get diagnostics n = row_count;
  insert into tombstones (id, table_name, row_id, owner_id, deleted_at, updated_at)
    select 'collections:' || id, 'collections', id::text, owner_id, now(), now()
    from collections where trashed_at < now() - interval '30 days'
    on conflict (id) do update set deleted_at = excluded.deleted_at, updated_at = excluded.updated_at;
  delete from collections where trashed_at < now() - interval '30 days';
  get diagnostics c = row_count;
  return n + c;
end $$;
revoke all on function kept_purge_trash() from public, anon, authenticated;

-- ───────────────────────────── Storage ─────────────────────────────
-- Private bucket; objects live under '<user id>/<attachment id>/<file name>'.
insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 26214400)
on conflict (id) do nothing;

drop policy if exists "kept attachments read" on storage.objects;
drop policy if exists "kept attachments insert" on storage.objects;
drop policy if exists "kept attachments update" on storage.objects;
drop policy if exists "kept attachments delete" on storage.objects;
create policy "kept attachments read" on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "kept attachments insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "kept attachments update" on storage.objects for update to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "kept attachments delete" on storage.objects for delete to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);

-- Realtime (used by P4 sharing; harmless now).
do $$ begin
  alter publication supabase_realtime add table notes, collections, note_collections;
exception when others then null; end $$;
