'use client';
import { useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { checkConfig } from '@/lib/env';
import { DexieNotesRepository } from '@/lib/repo/dexieRepository';
import { SyncEngine } from '@/lib/sync/syncEngine';
import { SupabaseSyncAdapter } from '@/lib/sync/supabaseAdapter';
import { getSupabase, onAuth, sendMagicLink, signOut } from '@/lib/supabase';
import { UnconfiguredAiService, type AiService } from '@/lib/ai/AiService';
import { GatewayAiService, fetchAiStatus } from '@/lib/ai/gatewayClient';
import { Indexer, VectorCache } from '@/lib/ai/indexer';
import type { Attachment } from '@/lib/types';
import { RuntimeProvider, setRuntime, type Runtime } from '@/lib/runtime';
import { loadWorkspace } from '@/state/workspace';
import { Workspace } from './Workspace';

const LOCAL_KEY = 'kept.localOnly';

type Gate =
  | { kind: 'loading' }
  | { kind: 'setup'; missing: string[] }
  | { kind: 'signin' }
  | { kind: 'ready'; mode: 'local' | 'cloud'; session: Session | null };

function registerServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  if (location.hostname === 'localhost' && location.port === '3000') return; // next dev
  navigator.serviceWorker.register('/sw.js').catch(() => undefined);
}

export function KeptApp() {
  const [gate, setGate] = useState<Gate>({ kind: 'loading' });

  useEffect(() => {
    registerServiceWorker();
    const cfg = checkConfig();
    if (!cfg.ok) {
      // localStorage is only readable in the browser, so the gate is decided after mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setGate(localStorage.getItem(LOCAL_KEY) === '1' ? { kind: 'ready', mode: 'local', session: null } : { kind: 'setup', missing: cfg.missing });
      return;
    }
    return onAuth((session) => setGate(session ? { kind: 'ready', mode: 'cloud', session } : { kind: 'signin' }));
  }, []);

  if (gate.kind === 'loading') return <div className="boot" aria-busy="true" />;
  if (gate.kind === 'setup')
    return (
      <SetupScreen
        missing={gate.missing}
        onLocal={() => {
          localStorage.setItem(LOCAL_KEY, '1');
          setGate({ kind: 'ready', mode: 'local', session: null });
        }}
      />
    );
  if (gate.kind === 'signin') return <SignInScreen />;
  return (
    <Ready
      mode={gate.mode}
      session={gate.session}
      leaveLocal={() => {
        localStorage.removeItem(LOCAL_KEY);
        const cfg = checkConfig();
        setGate(cfg.ok ? { kind: 'signin' } : { kind: 'setup', missing: cfg.missing });
      }}
    />
  );
}

function Ready({ mode, session, leaveLocal }: { mode: 'local' | 'cloud'; session: Session | null; leaveLocal: () => void }) {
  const userId = session?.user.id ?? null;
  const rt = useMemo<Runtime>(() => {
    const repo = new DexieNotesRepository(userId ? `kept-${userId}` : 'kept-local');
    const sb = mode === 'cloud' ? getSupabase() : null;
    const sync = new SyncEngine(repo, sb ? new SupabaseSyncAdapter(sb) : null);
    const ai: AiService = new UnconfiguredAiService();
    const indexer = new Indexer(repo, ai);
    return setRuntime({
      repo,
      sync,
      ai,
      indexer,
      vectors: new VectorCache(repo, indexer),
      mode,
      userEmail: session?.user.email ?? null,
      signOut: async () => {
        await sync.syncNow().catch(() => undefined);
        await signOut();
      },
      leaveLocalMode: leaveLocal,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, userId]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      loadWorkspace();
      await rt.repo.setOwner(userId, session?.user.email ?? null);
      await rt.repo.ensureStarterTemplates();
      await rt.repo.purgeExpiredTrash();
      await setUpAi(rt);
      if (cancelled) return;
      (window as unknown as { __kept?: Runtime }).__kept = rt;
      setReady(true);
      rt.sync.start();
      rt.indexer.start();
    })();
    const hourly = setInterval(() => void rt.repo.purgeExpiredTrash(), 60 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(hourly);
      rt.sync.stop();
      rt.indexer.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rt]);

  if (!ready) return <div className="boot" aria-busy="true" />;
  return (
    <RuntimeProvider value={rt}>
      <Workspace />
    </RuntimeProvider>
  );
}

/**
 * Ask the server whether AI is configured. Configured (or server unreachable,
 * e.g. offline) → gateway client, which reports "offline" per call. Missing key →
 * the not-configured service, whose every call explains the setup.
 */
async function setUpAi(rt: Runtime): Promise<void> {
  const status = await Promise.race([fetchAiStatus(), new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
  const ai: AiService = status && !status.configured ? new UnconfiguredAiService() : new GatewayAiService();
  const sb = rt.mode === 'cloud' ? getSupabase() : null;
  const signedUrl = async (a: Attachment) => {
    if (!sb || !a.storage_path) return null;
    const { data } = await sb.storage.from('attachments').createSignedUrl(a.storage_path, 600);
    return data?.signedUrl ?? null;
  };
  rt.ai = ai;
  rt.indexer = new Indexer(rt.repo, ai, signedUrl);
  rt.vectors = new VectorCache(rt.repo, rt.indexer);
}

function BrandHeader() {
  return (
    <div className="brand">
      <span className="brand-mark big" aria-hidden="true" />
      <span className="brand-word">Kept</span>
    </div>
  );
}

export function SetupScreen({ missing, onLocal }: { missing: string[]; onLocal: () => void }) {
  return (
    <main className="gate" data-testid="setup-screen">
      <div className="gate-card wide">
        <BrandHeader />
        <h1>Connect Kept to your Supabase project</h1>
        <p className="muted">Kept stores your notes on this device first and syncs them to your own Supabase project. These settings are missing:</p>
        <ul className="missing-list">
          {missing.map((m) => (
            <li key={m}>
              <code>{m}</code>
            </li>
          ))}
        </ul>
        <ol className="steps">
          <li>
            In Supabase, open <strong>Project Settings → API</strong> and copy the <em>Project URL</em> and the <em>anon public</em> key.
          </li>
          <li>
            Put them in <code>app/.env.local</code> (see <code>.env.example</code>) or in your Vercel project’s Environment Variables.
          </li>
          <li>
            Run the SQL in <code>supabase/migrations/</code> once (Supabase → SQL Editor), then rebuild or redeploy.
          </li>
        </ol>
        <div className="gate-divider">
          <span>or</span>
        </div>
        <button type="button" className="btn" onClick={onLocal} data-testid="use-local">
          Use Kept on this device only
        </button>
        <p className="muted small">Notes stay in this browser and won’t sync to other devices until you set up Supabase. Nothing is invented or sample data.</p>
      </div>
    </main>
  );
}

function SignInScreen() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <main className="gate" data-testid="signin-screen">
      <div className="gate-card">
        <BrandHeader />
        <h1>Sign in</h1>
        {sent ? (
          <p>
            Check <strong>{email}</strong> for a sign-in link. Open it on this device to continue.
          </p>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              try {
                await sendMagicLink(email);
                setSent(true);
              } catch (err) {
                setError(err instanceof Error ? err.message : String(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="field">
              <span>Email</span>
              <input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            </label>
            {error && <p className="error">{error}</p>}
            <button type="submit" className="btn primary wide" disabled={busy}>
              {busy ? 'Sending…' : 'Email me a sign-in link'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
