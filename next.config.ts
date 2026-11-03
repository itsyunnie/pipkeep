import type { NextConfig } from "next";
const config: NextConfig = { distDir: process.env.PIPKEEP_BUILD_DIR || ".next", serverExternalPackages: ["node:sqlite"], poweredByHeader: false, turbopack: { root: process.cwd() } };
export default config;
