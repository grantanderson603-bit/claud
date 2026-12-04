/**
 * Browser Supabase client. Created lazily from the public env vars; returns
 * null when they are missing (the app then shows the setup screen — there is
 * no silent fallback).
 */
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { checkConfig } from './env';

let client: SupabaseClient | null | undefined;

export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  const cfg = checkConfig();
  if (!cfg.ok) {
    client = null;
    return client;
  }
  client = createClient(cfg.supabase.url, cfg.supabase.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
    },
  });
  return client;
}

/** Sends a sign-in link to `email`; the link returns to the current page. */
export async function sendMagicLink(email: string): Promise<void> {
  const sb = getSupabase();
  if (!sb) throw new Error('Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY).');
  const redirect = typeof window !== 'undefined' ? `${window.location.origin}/` : undefined;
  const { error } = await sb.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirect } });
  if (error) throw error;
}

export async function signOut(): Promise<void> {
  const sb = getSupabase();
  if (!sb) return;
  const { error } = await sb.auth.signOut();
  if (error) throw error;
}

export async function getSession(): Promise<Session | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session;
}

/** Calls `cb` with the current session now and whenever it changes. Returns an unsubscribe. */
export function onAuth(cb: (session: Session | null) => void): () => void {
  const sb = getSupabase();
  if (!sb) {
    cb(null);
    return () => {};
  }
  let active = true;
  void sb.auth.getSession().then(({ data }) => {
    if (active) cb(data.session);
  });
  const { data } = sb.auth.onAuthStateChange((_event, session) => {
    if (active) cb(session);
  });
  return () => {
    active = false;
    data.subscription.unsubscribe();
  };
}
