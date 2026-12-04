import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cloudEnabled, supabaseConfig } from "../lib/cloud";
import { currentOwner } from "../lib/auth";
import { assertRequest, guard } from "../lib/http";
import { authAction } from "../lib/auth-actions";
const { client } = vi.hoisted(() => ({ client: { auth: { getUser: vi.fn(), signInWithPassword: vi.fn(), signUp: vi.fn(), signOut: vi.fn() } } }));
vi.mock("../lib/supabase-server", () => ({ createSupabaseServerClient: async () => client }));
beforeEach(() => { vi.clearAllMocks(); vi.stubEnv("VERCEL", ""); vi.stubEnv("PIPKEEP_STORAGE", "supabase"); vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co"); vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test"); });
afterEach(() => vi.unstubAllEnvs());

describe("cloud configuration", () => {
  it("keeps the local demo explicit and fails closed on Vercel", () => {
    vi.stubEnv("PIPKEEP_STORAGE", ""); expect(cloudEnabled()).toBe(false);
    vi.stubEnv("VERCEL", "1"); expect(cloudEnabled()).toBe(true);
    vi.stubEnv("PIPKEEP_STORAGE", "local"); expect(() => cloudEnabled()).toThrow();
  });
  it("rejects missing config and service credentials", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", ""); expect(() => supabaseConfig()).toThrow();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_secret_example"); expect(() => supabaseConfig()).toThrow();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", `x.${Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url")}.x`); expect(() => supabaseConfig()).toThrow();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://remote.example"); expect(() => supabaseConfig()).toThrow();
  });
});
describe("verified request owner", () => {
  it("ignores a claimed identity and uses the verified user", async () => {
    client.auth.getUser.mockResolvedValue({ data: { user: { id: "real-owner" } }, error: null });
    expect(await currentOwner(new Request("https://pipkeep.example/api/recommendations", { headers: { "x-test-user": "other-owner", "x-user-id": "other-owner" } }))).toBe("real-owner");
    expect(client.auth.getUser).toHaveBeenCalledOnce();
  });
  it("returns 401 and never reaches the store when verification fails", async () => {
    client.auth.getUser.mockResolvedValue({ data: { user: null }, error: { status: 401 } });
    const action = vi.fn();
    const response = await guard(new Request("https://pipkeep.example/api/recommendations"), action);
    expect(response.status).toBe(401); expect(action).not.toHaveBeenCalled();
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
  it.each([0, 429, 503])("does not mistake auth status %s for a signed-out session", async status => {
    client.auth.getUser.mockResolvedValue({ data: { user: null }, error: { status } });
    await expect(currentOwner(new Request("https://pipkeep.example"))).rejects.toMatchObject({ code: "AUTH_UNAVAILABLE", status: 503 });
  });
  it("accepts the original host when Next uses an internal request URL", () => {
    expect(() => assertRequest(new Request("http://localhost:3200/api/auth/signin", { headers: { host: "127.0.0.1:3200", origin: "http://127.0.0.1:3200" } }))).not.toThrow();
  });
  it("rejects cross-origin cloud writes before checking auth", async () => {
    expect(() => assertRequest(new Request("https://pipkeep.example/api/auth/signin", { headers: { origin: "https://evil.example" } }))).toThrow();
    const result = await authAction(new Request("https://pipkeep.example/api/auth/signout", { method: "POST", headers: { origin: "null" } }), "signout");
    expect(result.status).toBe(403); expect(client.auth.signOut).not.toHaveBeenCalled();
  });
});
describe("auth forms' responses", () => {
  const request = () => new Request("https://pipkeep.example/api/auth/signup", { method: "POST", body: JSON.stringify({ email: "student@example.com", password: "test-password" }) });
  it("explains confirmation when sign-up has no session", async () => {
    client.auth.signUp.mockResolvedValue({ data: { session: null }, error: null });
    const result = await authAction(request(), "signup");
    expect(result.status).toBe(202); expect(await result.json()).toEqual({ confirmation_required: true });
  });
  it("keeps credential failures generic", async () => {
    client.auth.signInWithPassword.mockResolvedValue({ data: {}, error: { status: 400, message: "private provider detail" } });
    const result = await authAction(request(), "signin"); expect(result.status).toBe(400); expect(await result.text()).not.toContain("private provider detail");
  });
});
