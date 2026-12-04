import path from 'node:path';

/** @type {import('next').NextConfig} */
const nextConfig = {
  // This folder is the project root (a parent folder has its own lockfile).
  turbopack: { root: path.resolve(import.meta.dirname) },
  outputFileTracingRoot: path.resolve(import.meta.dirname),
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
};

export default nextConfig;
