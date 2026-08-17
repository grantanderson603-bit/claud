// Shared state across four phones.
//
// Backend: a single Supabase table (`trip_state`) holding one JSON document per
// trip, reached over PostgREST with fetch — no SDK, no build-time coupling. If
// the env vars are missing the app runs in single-device mode against
// localStorage and says so in the UI.
//
//   create table trip_state (
//     id text primary key,
//     doc jsonb not null,
//     updated_at timestamptz not null default now()
//   );
//
// Full SQL, including the row-level security policy, lives in supabase/schema.sql.

const URL_BASE = import.meta.env?.VITE_SUPABASE_URL?.replace(/\/$/, '') || '';
const ANON_KEY = import.meta.env?.VITE_SUPABASE_ANON_KEY || '';
export const TRIP_ROW_ID = import.meta.env?.VITE_TRIP_ID || 'anderson-myrtle-2026';

export const SYNC_ENABLED = Boolean(URL_BASE && ANON_KEY);
export const SYNC_MODE = SYNC_ENABLED ? 'shared' : 'single-device';

const TABLE = 'trip_state';

function headers(extra = {}) {
  return {
    apikey: ANON_KEY,
    Authorization: `Bearer ${ANON_KEY}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

/** @returns {Promise<{doc:object, updatedAt:string}|null>} */
export async function pullRemote(signal) {
  if (!SYNC_ENABLED) return null;
  const url = `${URL_BASE}/rest/v1/${TABLE}?id=eq.${encodeURIComponent(TRIP_ROW_ID)}&select=doc,updated_at`;
  const res = await fetch(url, { headers: headers(), signal });
  if (!res.ok) throw new Error(`Sync pull failed: ${res.status}`);
  const rows = await res.json();
  if (!rows.length) return null;
  return { doc: rows[0].doc, updatedAt: rows[0].updated_at };
}

/** Upsert the whole document. Conflicts are resolved by per-entity merge first. */
export async function pushRemote(doc, signal) {
  if (!SYNC_ENABLED) return null;
  const url = `${URL_BASE}/rest/v1/${TABLE}?on_conflict=id`;
  const res = await fetch(url, {
    method: 'POST',
    headers: headers({ Prefer: 'resolution=merge-duplicates,return=representation' }),
    body: JSON.stringify([{ id: TRIP_ROW_ID, doc, updated_at: new Date().toISOString() }]),
    signal,
  });
  if (!res.ok) throw new Error(`Sync push failed: ${res.status} ${await res.text()}`);
  const rows = await res.json();
  return rows[0] || null;
}
