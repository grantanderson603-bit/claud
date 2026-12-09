-- Kept — phase 2 (AI): sync columns for embeddings and chat history, and a
-- server-side semantic search function. Run after 0001_init.sql.

-- ───────────────────────────── chunks (embeddings) ─────────────────────────────
-- Ids are deterministic per (note, file, ordinal) slot, so re-embedding updates
-- rows in place; surplus slots are soft-deleted (deleted = true) so the
-- deletion reaches other devices.
alter table chunks add column if not exists content_hash text not null default '';
alter table chunks add column if not exists deleted boolean not null default false;
alter table chunks add column if not exists updated_at timestamptz not null default now();
alter table chunks add column if not exists synced_at timestamptz not null default clock_timestamp();
create index if not exists chunks_owner_synced on chunks (owner_id, synced_at);

-- ───────────────────────────── chats ─────────────────────────────
alter table chats add column if not exists deleted boolean not null default false;
alter table chats add column if not exists synced_at timestamptz not null default clock_timestamp();
create index if not exists chats_owner_synced on chats (owner_id, synced_at);

alter table chat_messages add column if not exists model text;
alter table chat_messages add column if not exists updated_at timestamptz not null default now();
alter table chat_messages add column if not exists synced_at timestamptz not null default clock_timestamp();
create index if not exists chat_messages_owner_synced on chat_messages (owner_id, synced_at);
create index if not exists chat_messages_chat on chat_messages (chat_id, created_at);

do $$
declare t text;
begin
  foreach t in array array['chunks','chats','chat_messages']
  loop
    execute format('drop trigger if exists %I_synced_at on %I', t, t);
    execute format('create trigger %I_synced_at before insert or update on %I
                    for each row execute function kept_touch_synced_at()', t, t);
  end loop;
end $$;

-- Child rows must point at a parent the same user owns.
drop policy if exists chunks_owner_insert on chunks;
create policy chunks_owner_insert on chunks for insert to authenticated
  with check (owner_id = auth.uid() and kept_owns_note(note_id));
drop policy if exists chat_messages_owner_insert on chat_messages;
create policy chat_messages_owner_insert on chat_messages for insert to authenticated
  with check (owner_id = auth.uid() and exists (select 1 from chats c where c.id = chat_id and c.owner_id = auth.uid()));

-- ───────────────────────────── semantic search ─────────────────────────────
-- Runs as the calling user (security invoker), so Row Level Security still
-- limits results to their own notes. Used by future server-side features
-- (API, email capture); the app itself searches its local copy.
create or replace function match_chunks(query_embedding vector(1536), match_count int default 10, min_similarity float default 0.55)
returns table (chunk_id uuid, note_id uuid, attachment_id uuid, page int, text text, similarity float)
language sql stable security invoker as $$
  select c.id, c.note_id, c.attachment_id, c.page, c.text, 1 - (c.embedding <=> query_embedding) as similarity
  from chunks c
  join notes n on n.id = c.note_id and n.trashed_at is null
  where not c.deleted and c.embedding is not null
    and 1 - (c.embedding <=> query_embedding) >= min_similarity
  order by c.embedding <=> query_embedding
  limit match_count;
$$;
grant execute on function match_chunks(vector, int, float) to authenticated;
