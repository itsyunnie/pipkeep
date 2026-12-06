import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { LocalStore } from "../lib/store";
import { AppError } from "../lib/validation";

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn(), abortSignal: vi.fn(), getStore: vi.fn(), extract: vi.fn() }));
vi.mock("../lib/supabase-server", () => ({ createSupabaseServerClient: async () => ({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc }) }));
vi.mock("../lib/request-store", () => ({ getRequestStore: mocks.getStore }));
vi.mock("../lib/extraction", () => ({ extractSource: mocks.extract }));
import { POST } from "../app/api/recommendations/[id]/process/route";

describe("extraction requests with a cloud allowance", () => {
  let directory: string, root: LocalStore, own: LocalStore;
  beforeEach(() => {
    vi.clearAllMocks(); vi.stubEnv("VERCEL", ""); vi.stubEnv("PIPKEEP_STORAGE", "supabase");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co"); vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    vi.stubEnv("ANTHROPIC_API_KEY", "test-placeholder-not-a-real-key"); vi.stubEnv("PIPKEEP_DAILY_EXTRACTION_LIMIT", "");
    directory = mkdtempSync(join(tmpdir(), "pipkeep-limit-")); root = new LocalStore(directory); own = root.forOwner("verified-owner");
    mocks.getUser.mockResolvedValue({ data: { user: { id: "verified-owner" } }, error: null });
    mocks.getStore.mockImplementation((owner: string) => root.forOwner(owner));
    mocks.rpc.mockReturnValue({ abortSignal: mocks.abortSignal }); mocks.abortSignal.mockResolvedValue({ data: true, error: null });
    mocks.extract.mockResolvedValue({ transcript: "A saved synthetic note", candidates: [] });
  });
  afterEach(() => { root.close(); rmSync(directory, { recursive: true, force: true }); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
  const capture = (store: LocalStore) => store.create({ capture_id: randomUUID(), note: "Maya recommends the fictional Juniper Noodles." });
  const processRecord = (id: string, revision: number, extra: Record<string, unknown> = {}) => POST(new Request(`https://pipkeep.example/api/recommendations/${id}/process`, {
    method: "POST", headers: { "content-type": "application/json", "x-user-id": "forged-owner" }, body: JSON.stringify({ revision, ...extra }),
  }), { params: Promise.resolve({ id }) });

  it("uses the verified owner and claims allowance before invoking the provider", async () => {
    const record = capture(own); const response = await processRecord(record.id, record.revision);
    expect(response.status).toBe(200); expect(mocks.getStore).toHaveBeenCalledWith("verified-owner");
    expect(mocks.rpc).toHaveBeenCalledWith("claim_extraction", { daily_limit: 20 });
    expect(mocks.abortSignal.mock.invocationCallOrder[0]).toBeLessThan(mocks.extract.mock.invocationCallOrder[0]);
  });
  it("blocks the model at the limit, releases the lease, and preserves the original for manual edits", async () => {
    mocks.abortSignal.mockResolvedValue({ data: false, error: null });
    const record = capture(own); const response = await processRecord(record.id, record.revision);
    expect(response.status).toBe(429); expect((await response.json()).error.code).toBe("EXTRACTION_LIMIT"); expect(mocks.extract).not.toHaveBeenCalled();
    const saved = own.get(record.id); expect(saved.source).toEqual(record.source); expect(saved.status).toBe("failed"); expect(saved.error).toContain("00:00 UTC");
    expect(own.update(saved.id, saved.revision, { ...saved.fields, item: "Juniper Noodles" }).method).toBe("manual");
  });
  it("fails closed on quota outages while retaining a retryable source", async () => {
    mocks.abortSignal.mockRejectedValue(new Error("private database detail"));
    const record = capture(own); const response = await processRecord(record.id, record.revision);
    expect(response.status).toBe(503); expect(await response.text()).not.toContain("private database detail"); expect(mocks.extract).not.toHaveBeenCalled();
    expect(own.get(record.id).source).toEqual(record.source); expect(own.get(record.id).status).toBe("failed");
  });
  it("does not reserve quota for another user's record", async () => {
    const record = capture(root.forOwner("other")); const response = await processRecord(record.id, record.revision);
    expect(response.status).toBe(404); expect(mocks.rpc).not.toHaveBeenCalled(); expect(mocks.extract).not.toHaveBeenCalled();
  });
  it("does not reserve quota when signed out", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: { status: 401 } });
    const record = capture(own); expect((await processRecord(record.id, record.revision)).status).toBe(401); expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("does not reserve quota when the provider is not configured", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", ""); const record = capture(own);
    expect((await processRecord(record.id, record.revision)).status).toBe(503);
    expect(mocks.rpc).not.toHaveBeenCalled(); expect(own.get(record.id).revision).toBe(record.revision);
  });
  it("rejects an owner or limit supplied in the request body", async () => {
    const record = capture(own);
    expect((await processRecord(record.id, record.revision, { owner: "other", daily_limit: 100 })).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled(); expect(mocks.extract).not.toHaveBeenCalled();
  });
  it("does not reserve quota for stale, manual or busy records", async () => {
    const stale = capture(own); expect((await processRecord(stale.id, stale.revision + 1)).status).toBe(409);
    const manual = own.update(stale.id, stale.revision, { ...stale.fields, item: "Juniper Noodles" }); expect((await processRecord(manual.id, manual.revision)).status).toBe(409);
    const fresh = capture(own), leased = own.beginProcess(fresh.id, fresh.revision); expect((await processRecord(fresh.id, leased.record.revision)).status).toBe(409);
    expect(mocks.rpc).not.toHaveBeenCalled(); expect(mocks.extract).not.toHaveBeenCalled();
  });
  it("keeps failed provider attempts counted; retry asks for a new slot", async () => {
    mocks.extract.mockRejectedValue(new AppError("AI_FAILED", "Provider unavailable.", 503));
    const record = capture(own); expect((await processRecord(record.id, record.revision)).status).toBe(503);
    const latest = own.get(record.id); mocks.abortSignal.mockResolvedValue({ data: false, error: null });
    expect((await processRecord(record.id, latest.revision)).status).toBe(429); expect(mocks.rpc).toHaveBeenCalledTimes(2); expect(mocks.extract).toHaveBeenCalledOnce();
  });
  it("limits parallel requests to the slots granted by the database", async () => {
    let remaining = 3;
    mocks.abortSignal.mockImplementation(async () => ({ data: remaining-- > 0, error: null }));
    const records = Array.from({ length: 8 }, () => capture(own));
    const responses = await Promise.all(records.map(record => processRecord(record.id, record.revision)));
    expect(responses.filter(response => response.status === 200)).toHaveLength(3);
    expect(responses.filter(response => response.status === 429)).toHaveLength(5);
    expect(mocks.extract).toHaveBeenCalledTimes(3);
    for (const record of records) expect(own.get(record.id).source).toEqual(record.source);
  });
  it("keeps the processing lease valid through a slow quota check and model reply", async () => {
    let now = Date.now(); vi.spyOn(Date, "now").mockImplementation(() => now);
    mocks.abortSignal.mockImplementation(async () => { now += 4_900; return { data: true, error: null }; });
    mocks.extract.mockImplementation(async () => { now += 44_900; return { candidates: [] }; });
    const record = capture(own); expect((await processRecord(record.id, record.revision)).status).toBe(200);
    expect(own.get(record.id).status).toBe("needs_review");
  });
});
