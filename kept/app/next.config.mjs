import path from 'node:path';

/** @type {import('next').NextConfig} */
const nextConfig = {
  // This folder is the project root (a parent folder has its own lockfile).
  turbopack: { root: path.resolve(import.meta.dirname) },
  outputFileTracingRoot: path.resolve(import.meta.dirname),
  // Phase 2 runs as a normal Next.js server: the AI routes under src/app/api/ai hold the gateway key.
  reactStrictMode: true,
  // The end-to-end tests use their own build (no Supabase keys) so they never touch the real one.
  distDir: process.env.KEPT_DIST_DIR || '.next',
};

export default nextConfig;
