/** @type {import('next').NextConfig} */
const nextConfig = {
  // Enables the `forbidden()` / `unauthorized()` navigation helpers and their
  // boundary files (Block 29 uses `forbidden()` for the 403 ownership guard).
  experimental: {
    authInterrupts: true,
  },
};

export default nextConfig;
