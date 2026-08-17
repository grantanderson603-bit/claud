import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { seedDoc, mergeDocs, nextId, DOC_VERSION } from '../lib/doc.js';
import { pullRemote, pushRemote, SYNC_ENABLED, SYNC_MODE } from '../lib/sync.js';

const STORAGE_KEY = 'anderson-myrtle-2026:doc:v1';
const POLL_MS = 8000;
const PUSH_DEBOUNCE_MS = 900;

const TripContext = createContext(null);

function loadLocal() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== DOC_VERSION) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveLocal(doc) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
  } catch {
    /* Safari private mode — the app still works for this session. */
  }
}

export function TripProvider({ children }) {
  const [doc, setDoc] = useState(() => loadLocal() || seedDoc());
  const [sync, setSync] = useState({
    enabled: SYNC_ENABLED,
    mode: SYNC_MODE,
    status: SYNC_ENABLED ? 'connecting' : 'local',
    lastSyncedAt: null,
    error: null,
  });

  const docRef = useRef(doc);
  const dirtyRef = useRef(false);
  const pushTimer = useRef(null);

  useEffect(() => {
    docRef.current = doc;
    saveLocal(doc);
  }, [doc]);

  /** Apply a pure updater, mark dirty, schedule a push. */
  const update = useCallback((updater) => {
    setDoc((prev) => {
      const next = updater(prev);
      if (next === prev) return prev;
      next.meta = { ...next.meta, updatedAt: new Date().toISOString() };
      return next;
    });
    dirtyRef.current = true;
  }, []);

  // ——— remote pull loop ———
  useEffect(() => {
    if (!SYNC_ENABLED) return undefined;
    let cancelled = false;
    const controller = new AbortController();

    async function tick() {
      if (cancelled || document.hidden) return;
      try {
        const remote = await pullRemote(controller.signal);
        if (cancelled) return;
        if (remote?.doc) {
          setDoc((prev) => {
            const merged = mergeDocs(prev, remote.doc);
            return JSON.stringify(merged) === JSON.stringify(prev) ? prev : merged;
          });
        }
        setSync((s) => ({ ...s, status: 'ok', lastSyncedAt: new Date().toISOString(), error: null }));
      } catch (err) {
        if (cancelled || err.name === 'AbortError') return;
        setSync((s) => ({ ...s, status: 'offline', error: err.message }));
      }
    }

    tick();
    const id = setInterval(tick, POLL_MS);
    const onVisible = () => !document.hidden && tick();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);

    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, []);

  // ——— debounced push ———
  useEffect(() => {
    if (!SYNC_ENABLED || !dirtyRef.current) return undefined;
    clearTimeout(pushTimer.current);
    pushTimer.current = setTimeout(async () => {
      dirtyRef.current = false;
      try {
        setSync((s) => ({ ...s, status: 'saving' }));
        await pushRemote(docRef.current);
        setSync((s) => ({ ...s, status: 'ok', lastSyncedAt: new Date().toISOString(), error: null }));
      } catch (err) {
        dirtyRef.current = true; // retry on the next change or poll
        setSync((s) => ({ ...s, status: 'offline', error: err.message }));
      }
    }, PUSH_DEBOUNCE_MS);
    return () => clearTimeout(pushTimer.current);
  }, [doc]);

  const actions = useMemo(() => {
    const touch = (item) => ({ ...item, updatedAt: new Date().toISOString() });
    const putIn = (collection, item) => (prev) => ({
      ...prev,
      [collection]: { ...prev[collection], [item.id]: touch(item) },
    });

    return {
      // —— events ——
      saveEvent(event) {
        const id = event.id || nextId('e');
        update(putIn('events', { ...event, id }));
        return id;
      },
      patchEvent(id, patch) {
        update((prev) => ({
          ...prev,
          events: { ...prev.events, [id]: touch({ ...(prev.events[id] || {}), id, ...patch }) },
        }));
      },
      deleteEvent(id) {
        update(putIn('events', { id, deleted: true }));
      },

      // —— tasks ——
      saveTask(task) {
        const id = task.id || nextId('t');
        update(putIn('tasks', { ...task, id }));
        return id;
      },
      toggleTask(id) {
        update((prev) => {
          const current = prev.tasks[id];
          if (!current) return prev;
          return {
            ...prev,
            tasks: { ...prev.tasks, [id]: touch({ ...current, done: !current.done }) },
          };
        });
      },
      assignTask(id, memberId) {
        update((prev) => {
          const current = prev.tasks[id];
          if (!current) return prev;
          return {
            ...prev,
            tasks: {
              ...prev.tasks,
              [id]: touch({ ...current, assignee: current.assignee === memberId ? null : memberId }),
            },
          };
        });
      },
      deleteTask(id) {
        update(putIn('tasks', { id, deleted: true }));
      },

      // —— notes ——
      saveNote(note) {
        const id = note.id || nextId('n');
        update((prev) => ({
          ...prev,
          notes: {
            ...prev.notes,
            [id]: touch({
              createdAt: prev.notes[id]?.createdAt || new Date().toISOString(),
              ...note,
              id,
            }),
          },
        }));
        return id;
      },
      deleteNote(id) {
        update(putIn('notes', { id, deleted: true }));
      },

      // —— pool towels ——
      checkOutTowel(memberId) {
        const id = nextId('tw');
        update(putIn('towels', { id, memberId: memberId || null, outAt: new Date().toISOString(), returnedAt: null }));
        return id;
      },
      returnTowel(id) {
        update((prev) => {
          const current = prev.towels[id];
          if (!current) return prev;
          return {
            ...prev,
            towels: { ...prev.towels, [id]: touch({ ...current, returnedAt: new Date().toISOString() }) },
          };
        });
      },
      returnAllTowels() {
        update((prev) => {
          const now = new Date().toISOString();
          const towels = { ...prev.towels };
          for (const [id, t] of Object.entries(towels)) {
            if (!t.returnedAt && !t.deleted) towels[id] = { ...t, returnedAt: now, updatedAt: now };
          }
          return { ...prev, towels };
        });
      },
      removeTowel(id) {
        update(putIn('towels', { id, deleted: true }));
      },

      // —— members ——
      renameMember(id, name) {
        update((prev) => ({
          ...prev,
          members: prev.members.map((m) =>
            m.id === id
              ? {
                  ...m,
                  name,
                  initials: name.trim().slice(0, 2).toUpperCase() || m.initials,
                  updatedAt: new Date().toISOString(),
                }
              : m
          ),
        }));
      },

      resetTrip() {
        const fresh = seedDoc();
        setDoc(fresh);
        dirtyRef.current = true;
      },
    };
  }, [update]);

  const value = useMemo(() => ({ doc, actions, sync }), [doc, actions, sync]);
  return <TripContext.Provider value={value}>{children}</TripContext.Provider>;
}

export function useTrip() {
  const ctx = useContext(TripContext);
  if (!ctx) throw new Error('useTrip must be used inside <TripProvider>');
  return ctx;
}

/** Ticking clock shared by every countdown on screen. */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    const onVisible = () => !document.hidden && setNow(new Date());
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [intervalMs]);
  return now;
}
