import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "../proxy";
const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getUser } }) }));
beforeEach(() => { vi.stubEnv("PIPKEEP_STORAGE", "supabase"); vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co"); vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test"); });
afterEach(() => vi.unstubAllEnvs());
it.each([undefined, 0, 429, 503])("keeps auth status %s separate from a missing session", async status => {
  getUser.mockResolvedValue({ data: { user: null }, error: { status } });
  const response = await proxy(new NextRequest("https://pipkeep.example/"));
  expect(response.status).toBe(503);
  expect(response.headers.get("location")).toBeNull();
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect((await response.json()).error.code).toBe("AUTH_UNAVAILABLE");
});
it("redirects a visitor with no valid session", async () => {
  getUser.mockResolvedValue({ data: { user: null }, error: { status: 401 } });
  const response = await proxy(new NextRequest("https://pipkeep.example/"));
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe("https://pipkeep.example/login");
});
