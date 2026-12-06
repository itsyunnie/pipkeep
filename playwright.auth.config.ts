import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e-auth", fullyParallel: false, workers: 1, timeout: 45_000, expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-auth-report" }]],
  use: { baseURL: "http://127.0.0.1:3200", channel: "chrome", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [{ name: "auth", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    { command: "node tests/fixtures/supabase-http.mjs", url: "http://127.0.0.1:3201/health", reuseExistingServer: false },
    { command: "node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3200", url: "http://127.0.0.1:3200/login", timeout: 60_000, reuseExistingServer: false,
      env: { PIPKEEP_STORAGE: "supabase", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:3201", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local_http_fixture", SUPABASE_SECRET_KEY: "", PIPKEEP_BUILD_DIR: ".next-auth-e2e", OPENAI_API_KEY: "", ANTHROPIC_API_KEY: "", VOYAGE_API_KEY: "", VERCEL: "", NEXT_TELEMETRY_DISABLED: "1" } },
  ],
});
