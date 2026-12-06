import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claimExtraction } from "../lib/extraction-limit";

const { rpc, abortSignal, createClient } = vi.hoisted(() => ({ rpc: vi.fn(), abortSignal: vi.fn(), createClient: vi.fn() }));
vi.mock("../lib/supabase-server", () => ({ createSupabaseServerClient: createClient }));
beforeEach(() => {
  vi.clearAllMocks(); vi.stubEnv("VERCEL", ""); vi.stubEnv("PIPKEEP_STORAGE", "supabase"); vi.stubEnv("PIPKEEP_DAILY_EXTRACTION_LIMIT", "");
  rpc.mockReturnValue({ abortSignal }); abortSignal.mockResolvedValue({ data: true, error: null }); createClient.mockResolvedValue({ rpc });
});
afterEach(() => vi.unstubAllEnvs());

describe("cloud extraction allowance", () => {
  it("claims the default allowance through the user-session RPC, without an owner or date argument", async () => {
    await claimExtraction();
    expect(rpc).toHaveBeenCalledWith("claim_extraction", { daily_limit: 20 });
    expect(abortSignal.mock.calls[0][0]).toBeInstanceOf(AbortSignal);
  });
  it("uses a smaller server-configured allowance", async () => {
    vi.stubEnv("PIPKEEP_DAILY_EXTRACTION_LIMIT", "3"); await claimExtraction();
    expect(rpc).toHaveBeenCalledWith("claim_extraction", { daily_limit: 3 });
  });
  it.each(["0", "-1", "101", "1.5", "NaN", "20oops"])("fails closed for invalid configuration %s", async limit => {
    vi.stubEnv("PIPKEEP_DAILY_EXTRACTION_LIMIT", limit);
    await expect(claimExtraction()).rejects.toMatchObject({ code: "USAGE_UNAVAILABLE", status: 503 }); expect(rpc).not.toHaveBeenCalled();
  });
  it("returns a clear 429 when today's allowance is used", async () => {
    abortSignal.mockResolvedValue({ data: false, error: null });
    await expect(claimExtraction()).rejects.toMatchObject({ code: "EXTRACTION_LIMIT", status: 429, message: expect.stringContaining("00:00 UTC") });
  });
  it.each([{ data: null, error: { message: "private database detail" } }, { data: null, error: null }, { data: "true", error: null }])("does not allow extraction on an unsuccessful or malformed database reply", async reply => {
    abortSignal.mockResolvedValue(reply);
    await expect(claimExtraction()).rejects.toMatchObject({ code: "USAGE_UNAVAILABLE", status: 503 });
  });
  it("handles a lost quota response without retrying the reservation", async () => {
    abortSignal.mockRejectedValue(new Error("private connection detail"));
    await expect(claimExtraction()).rejects.toMatchObject({ code: "USAGE_UNAVAILABLE", status: 503 }); expect(rpc).toHaveBeenCalledOnce();
  });
  it("leaves the local demo independent of Supabase", async () => {
    vi.stubEnv("PIPKEEP_STORAGE", "local"); await claimExtraction(); expect(createClient).not.toHaveBeenCalled();
  });
});
