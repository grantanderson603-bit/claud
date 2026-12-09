import path from 'node:path';

/** @type {import('next').NextConfig} */
const nextConfig = {
  // This folder is the project root (a parent folder has its own lockfile).
  turbopack: { root: path.resolve(import.meta.dirname) },
  outputFileTracingRoot: path.resolve(import.meta.dirname),
  // Phase 2 runs as a normal Next.js server: the AI routes under src/app/api/ai hold the gateway key.
  reactStrictMode: true,
};

export default nextConfig;
