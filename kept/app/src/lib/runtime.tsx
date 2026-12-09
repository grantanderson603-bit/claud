'use client';
import { createContext, useContext, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { DexieNotesRepository } from './repo/dexieRepository';
import type { SyncEngine } from './sync/syncEngine';
import type { AiService } from './ai/AiService';
import type { Indexer, VectorCache } from './ai/indexer';

export interface Runtime {
  repo: DexieNotesRepository;
  sync: SyncEngine;
  /** Set at start-up from /api/ai/status: the gateway client, or the "not configured" service. */
  ai: AiService;
  indexer: Indexer;
  vectors: VectorCache;
  mode: 'local' | 'cloud';
  userEmail: string | null;
  signOut: () => Promise<void>;
  leaveLocalMode: () => void;
}

const Ctx = createContext<Runtime | null>(null);
let current: Runtime | null = null;

/** Called once when the runtime is created (before any child renders). */
export function setRuntime(value: Runtime): Runtime {
  current = value;
  return value;
}

export function RuntimeProvider({ value, children }: { value: Runtime; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRuntime(): Runtime {
  const r = useContext(Ctx);
  if (!r) throw new Error('Runtime not ready');
  return r;
}

export function useRepo(): DexieNotesRepository {
  return useRuntime().repo;
}

/** For non-React code (keyboard handlers, editor plugins). */
export function runtime(): Runtime {
  if (!current) throw new Error('Runtime not ready');
  return current;
}

/** Live query against the repository; re-renders when IndexedDB changes. */
export function useLive<T>(fn: (repo: DexieNotesRepository) => Promise<T>, deps: unknown[], fallback: T): T {
  const repo = useRepo();
  const v = useLiveQuery(() => fn(repo), [repo, ...deps]);
  return v === undefined ? fallback : v;
}

/** Like useLive but distinguishes "still loading" (undefined) from a loaded value. */
export function useLiveMaybe<T>(fn: (repo: DexieNotesRepository) => Promise<T>, deps: unknown[]): T | undefined {
  const repo = useRepo();
  return useLiveQuery(() => fn(repo), [repo, ...deps]);
}
