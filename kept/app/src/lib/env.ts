/**
 * Public configuration. Next.js inlines NEXT_PUBLIC_* at build time, so these
 * must be referenced literally.
 */
export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export type ConfigCheck = { ok: true; supabase: SupabaseConfig } | { ok: false; missing: string[] };

export function checkConfig(): ConfigCheck {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  const missing: string[] = [];
  if (!url) missing.push('NEXT_PUBLIC_SUPABASE_URL');
  if (!anonKey) missing.push('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  return missing.length ? { ok: false, missing } : { ok: true, supabase: { url, anonKey } };
}
