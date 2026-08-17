// The shared document: one JSON blob replicated to every phone.
//
// Every entity carries `updatedAt`, so two people editing different things at
// the same time merge cleanly instead of clobbering each other. Deletes are
// tombstones ({deleted:true}) for the same reason.

import { BASELINE_EVENTS, SEED_TASKS, SEED_NOTES } from '../data/itinerary.js';
import { DEFAULT_MEMBERS } from '../data/trip.js';

export const DOC_VERSION = 1;

export function seedDoc() {
  const now = new Date().toISOString();
  const stamp = (items) =>
    Object.fromEntries(items.map((item) => [item.id, { ...item, updatedAt: now }]));
  return {
    version: DOC_VERSION,
    members: DEFAULT_MEMBERS.map((m) => ({ ...m, updatedAt: now })),
    events: {}, // user events + overrides of baseline events, keyed by id
    tasks: stamp(SEED_TASKS),
    notes: stamp(SEED_NOTES),
    towels: {}, // { id: { id, memberId, outAt, returnedAt|null } }
    meta: { createdAt: now, updatedAt: now },
  };
}

const COLLECTIONS = ['events', 'tasks', 'notes', 'towels'];

function newer(a, b) {
  const at = a?.updatedAt ? Date.parse(a.updatedAt) : 0;
  const bt = b?.updatedAt ? Date.parse(b.updatedAt) : 0;
  return bt > at ? b : a;
}

/** Per-entity last-write-wins merge of two replicas of the document. */
export function mergeDocs(local, remote) {
  if (!remote) return local;
  if (!local) return remote;

  const out = {
    version: DOC_VERSION,
    members: mergeMembers(local.members, remote.members),
    meta: {
      ...remote.meta,
      ...local.meta,
      updatedAt: new Date().toISOString(),
    },
  };

  for (const key of COLLECTIONS) {
    const merged = { ...(remote[key] || {}) };
    for (const [id, item] of Object.entries(local[key] || {})) {
      merged[id] = newer(merged[id], item);
    }
    out[key] = merged;
  }
  return out;
}

function mergeMembers(a = [], b = []) {
  const byId = new Map();
  for (const m of [...b, ...a]) {
    const existing = byId.get(m.id);
    byId.set(m.id, existing ? newer(existing, m) : m);
  }
  return [...byId.values()].sort((x, y) => x.id.localeCompare(y.id));
}

/** Baseline events plus user edits, tombstones removed, sorted for display. */
export function resolveEvents(doc) {
  const overrides = doc?.events || {};
  const out = [];

  for (const base of BASELINE_EVENTS) {
    const patch = overrides[base.id];
    if (patch?.deleted) continue;
    out.push({ ...base, ...(patch || {}), id: base.id, source: 'baseline' });
  }

  for (const [id, item] of Object.entries(overrides)) {
    if (item.deleted) continue;
    if (BASELINE_EVENTS.some((b) => b.id === id)) continue;
    out.push({ ...item, id, source: 'user' });
  }

  return out.sort(compareEvents);
}

export function compareEvents(a, b) {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const aAll = a.allDay || a.timeTBD;
  const bAll = b.allDay || b.timeTBD;
  if (aAll !== bAll) return aAll ? -1 : 1;
  return String(a.start || '').localeCompare(String(b.start || ''));
}

export function listOf(doc, key) {
  return Object.values(doc?.[key] || {}).filter((item) => !item.deleted);
}

export function eventsOnDate(doc, dateStr) {
  return resolveEvents(doc).filter((e) => e.date === dateStr);
}

/** Towels currently checked out, and the dollars at risk right now. */
export function towelExposure(doc, holdAmount = 15) {
  const towels = listOf(doc, 'towels');
  const out = towels.filter((t) => !t.returnedAt);
  return {
    out: out.length,
    returned: towels.filter((t) => t.returnedAt).length,
    total: towels.length,
    exposure: out.length * holdAmount,
    towels: towels.sort((a, b) => String(b.outAt).localeCompare(String(a.outAt))),
  };
}

export function nextId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
