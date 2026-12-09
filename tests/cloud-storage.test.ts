import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CloudSources, ownedUpload, type UploadedImage } from "../lib/cloud-storage";
import { SupabaseStore } from "../lib/supabase-store";
import { MAX_IMAGE_BYTES } from "../lib/validation";
import { emptyFields } from "../lib/types";
import { saveAdditionalCandidate } from "../lib/candidates";

// A storage boundary double, not a replacement for the live RLS checks.
function boundary() {
  const rows: Record<string, unknown>[] = [], files = new Map<string, Buffer>(), events: string[] = [];
  let failRemove = false, silentRemove = false, insertFailure: "before" | "after" | null = null;
  const uploaded = vi.fn(async (path: string, options: unknown) => ({ data: { path, token: "upload-token", signedUrl: `https://storage.test/upload/${path}` }, error: null }));
  const signed = vi.fn(async (path: string, ttl: number) => ({ data: { signedUrl: `https://storage.test/read/${path}?token=private-download` }, error: null }));
  const remove = vi.fn(async (paths: string[]) => {
    events.push("remove");
    if (failRemove) return { data: null, error: new Error("offline") };
    if (silentRemove) return { data: [], error: null };
    for (const path of paths) {
      if (rows.some(row => row.source_path === path && !row.deleted)) throw new Error("attempted to remove a saved original");
      files.delete(path);
    }
    return { data: [], error: null };
  });
  class Query {
    kind = "select"; payload: Record<string, unknown> = {}; filters: [string, unknown][] = []; singleRow = false;
    select() { return this; }
    eq(key: string, value: unknown) { this.filters.push([key, value]); return this; }
    order() { return this; }
    range() { return this; }
    insert(input: Record<string, unknown>) { this.kind = "insert"; this.payload = input; return this; }
    update(input: Record<string, unknown>) { this.kind = "update"; this.payload = input; return this; }
    delete() { this.kind = "delete"; return this; }
    maybeSingle<T>() { this.singleRow = true; return this.execute() as Promise<{ data: T | null; error: { code: string } | null }>; }
    single<T>() { return this.maybeSingle<T>(); }
    overrideTypes() { return this; }
    async execute(): Promise<{ data: unknown; error: { code: string } | null }> {
      let selected = rows.filter(row => this.filters.every(([key, value]) => row[key] === value));
      if (this.kind === "insert") {
        if (rows.some(row => row.owner_id === this.payload.owner_id && row.capture_id === this.payload.capture_id)) return { data: null, error: { code: "23505" } };
        if (insertFailure === "before") return { data: null, error: { code: "NETWORK" } };
        const row = { ...this.payload, id: randomUUID(), deleted: false };
        rows.push(row); selected = [row]; events.push("insert");
        if (insertFailure === "after") return { data: null, error: { code: "NETWORK" } };
      }
      if (this.kind === "update") { for (const row of selected) Object.assign(row, this.payload); events.push(this.payload.deleted ? "hide" : "update"); }
      if (this.kind === "delete") { for (const row of selected) rows.splice(rows.indexOf(row), 1); events.push("delete"); }
      const copied = selected.map(row => structuredClone(row));
      return { data: this.singleRow ? copied[0] ?? null : copied, error: null };
    }
    then(resolve: (value: unknown) => unknown, reject?: (error: unknown) => unknown) { return this.execute().then(resolve, reject); }
  }
  const client = { from: () => new Query(), storage: { from: () => ({ createSignedUploadUrl: uploaded, createSignedUrl: signed, remove, exists: async (path: string) => ({ data: files.has(path), error: null }) }) } } as unknown as SupabaseClient;
  const fetchMock = vi.fn(async (url: string | URL | Request) => {
    const path = new URL(String(url)).pathname.replace("/read/", "");
    const file = files.get(path);
    return file ? new Response(new Uint8Array(file), { headers: { "Content-Length": String(file.length) } }) : new Response(null, { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { client, rows, files, events, uploaded, signed, remove, fetchMock,
    failRemove: (value: boolean) => { failRemove = value; }, silentRemove: (value: boolean) => { silentRemove = value; }, failInsert: (value: typeof insertFailure) => { insertFailure = value; } };
}

describe("private cloud screenshots", () => {
  let api: ReturnType<typeof boundary>, owner: string, capture: string, png: Buffer, store: SupabaseStore;
  const image = (path: string): UploadedImage => ({ path, mimeType: "image/png", filename: "../../chat.png" });
  const path = () => `${owner}/${capture}/${randomUUID()}.png`;
  beforeEach(async () => {
    owner = randomUUID(); capture = randomUUID(); api = boundary(); store = new SupabaseStore(api.client, owner);
    png = await sharp({ create: { width: 50, height: 30, channels: 3, background: "#eee8f6" } }).png().toBuffer();
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("retains note suggestions and recovers an extra save after an ambiguous committed insert", async () => {
    const fields = { ...emptyFields(), item: "First Cafe" };
    const second = { fields: { ...emptyFields(), item: "Second Cafe" }, positive: true, evidence: "Try Second Cafe too" };
    const original = await store.create({ capture_id: capture, note: "Synthetic: try First Cafe and Second Cafe", is_sample: true });
    const p = await store.beginProcess(original.id, original.revision);
    const extracted = await store.finishProcess(original.id, p.record.revision, p.token, [{ fields, positive: true, evidence: "Try First Cafe" }, second]);
    const saved = await store.update(original.id, extracted.revision, fields, 0);
    const reopened = new SupabaseStore(api.client, owner);
    expect((await reopened.get(original.id)).candidates).toEqual([second]);
    api.failInsert("after");
    await expect(saveAdditionalCandidate(reopened, saved.id, saved.revision, 0)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    expect(api.rows).toHaveLength(2);
    api.failInsert(null);
    const child = await saveAdditionalCandidate(new SupabaseStore(api.client, owner), saved.id, saved.revision, 0);
    expect(api.rows).toHaveLength(2);
    expect(child).toMatchObject({ fields: second.fields, source: original.source, is_sample: true });
    const edited = await reopened.update(child.id, child.revision, { ...second.fields, reason: "My correction" });
    expect(await saveAdditionalCandidate(reopened, saved.id, saved.revision, 0)).toEqual(edited);
    await expect(saveAdditionalCandidate(new SupabaseStore(api.client, randomUUID()), saved.id, saved.revision, 0)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("retains screenshot suggestions but never silently turns them into note-only copies", async () => {
    const source = path(); api.files.set(source, png);
    const fields = { ...emptyFields(), item: "First Cafe" };
    const second = { fields: { ...fields, item: "Second Cafe" }, positive: true, evidence: "Try Second Cafe too" };
    const original = await store.create({ capture_id: capture, note: "A caption", uploaded_image: image(source) });
    const p = await store.beginProcess(original.id, original.revision);
    const extracted = await store.finishProcess(original.id, p.record.revision, p.token, [{ fields, positive: true, evidence: "Try First Cafe" }, second]);
    const saved = await store.update(original.id, extracted.revision, fields, 0);
    expect(saved.candidates).toEqual([second]);
    await expect(saveAdditionalCandidate(store, saved.id, saved.revision, 0)).rejects.toMatchObject({ code: "REUPLOAD_SCREENSHOT" });
    expect(api.rows).toHaveLength(1);
    expect((await store.source(original.id)).data).toEqual(png);
  });

  it("issues an owned, unique non-overwriting upload and checks size/type first", async () => {
    const signed = await store.prepareUpload({ capture_id: capture, filename: "chat.png", mimeType: "image/png", size: png.length });
    expect(signed.path).toMatch(new RegExp(`^${owner}/${capture}/`));
    expect(api.uploaded).toHaveBeenCalledWith(signed.path, { upsert: false });
    const again = await store.prepareUpload({ capture_id: capture, filename: "chat.png", mimeType: "image/png", size: png.length });
    expect(again.path).not.toBe(signed.path);
    for (const size of [0, MAX_IMAGE_BYTES + 1, NaN]) await expect(store.prepareUpload({ capture_id: capture, filename: "x", mimeType: "image/png", size })).rejects.toThrow();
    await expect(store.prepareUpload({ capture_id: capture, filename: "x", mimeType: "image/gif", size: 100 })).rejects.toMatchObject({ code: "INVALID_IMAGE" });
    expect(api.uploaded).toHaveBeenCalledTimes(2);
  });

  it("rejects forged owner/capture paths and traversal before reading storage", async () => {
    for (const invalid of [`${randomUUID()}/${capture}/${randomUUID()}.png`, `${owner}/${randomUUID()}/${randomUUID()}.png`, `${owner}/${capture}/../a.png`, `${owner}/${capture}/${randomUUID()}.jpg`]) {
      await expect(store.create({ capture_id: capture, uploaded_image: image(invalid) })).rejects.toMatchObject({ code: "INVALID_UPLOAD" });
    }
    expect(api.signed).not.toHaveBeenCalled(); expect(api.rows).toHaveLength(0);
  });

  it("fully decodes before saving and returns the unchanged original through both source methods", async () => {
    const source = path(); api.files.set(source, png);
    const record = await store.create({ capture_id: capture, uploaded_image: image(source) });
    expect(record.source).toMatchObject({ kind: "image", filename: "chat.png", image_url: `/api/recommendations/${record.id}/source` });
    expect(JSON.stringify(record)).not.toContain(source);
    expect((await store.source(record.id)).data).toEqual(png);
    const streamed = await store.sourceStream(record.id);
    expect(Buffer.from(await new Response(streamed.body).arrayBuffer())).toEqual(png);
    expect(api.signed).toHaveBeenLastCalledWith(source, 60);
    expect(api.fetchMock).toHaveBeenCalledWith(expect.stringContaining("private-download"), expect.objectContaining({ cache: "no-store" }));
    const other = new SupabaseStore(api.client, randomUUID());
    await expect(other.source(record.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("does not save truncated, disguised or oversized uploads", async () => {
    const source = path();
    for (const bad of [Buffer.from("not an image"), png.subarray(0, 45), Buffer.alloc(MAX_IMAGE_BYTES + 1)]) {
      api.files.set(source, bad);
      await expect(store.create({ capture_id: capture, uploaded_image: image(source) })).rejects.toThrow();
      expect(api.rows).toHaveLength(0); expect(api.files.has(source)).toBe(false);
    }
  });

  it("bounds a streamed body even when content-length is missing", async () => {
    api.fetchMock.mockImplementationOnce(async () => new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(MAX_IMAGE_BYTES)); controller.enqueue(new Uint8Array(1)); controller.close(); } })));
    await expect(new CloudSources(api.client, owner).read(path())).rejects.toMatchObject({ code: "IMAGE_TOO_LARGE" });
  });

  it("returns the same capture on retry and never removes its retained image", async () => {
    const source = path(); api.files.set(source, png);
    const first = await store.create({ capture_id: capture, uploaded_image: image(source) });
    expect(await store.create({ capture_id: capture, uploaded_image: image(source) })).toEqual(first);
    expect(api.rows).toHaveLength(1); expect(api.signed).toHaveBeenCalledTimes(1); expect(api.remove).not.toHaveBeenCalled();
  });

  it("settles simultaneous captures on one original and only removes the losing upload", async () => {
    const first = path(), second = path(); api.files.set(first, png); api.files.set(second, png);
    const saved = await Promise.all([first, second].map(source => store.create({ capture_id: capture, uploaded_image: image(source) })));
    expect(saved[0].id).toBe(saved[1].id); expect(api.rows).toHaveLength(1);
    const retained = api.rows[0].source_path as string;
    expect(api.files.has(retained)).toBe(true); expect(api.files.size).toBe(1);
    expect(api.remove).not.toHaveBeenCalledWith([retained]);
  });

  it.each(["before", "after"] as const)("keeps an upload after an ambiguous %s-commit failure and recovers on retry", async failure => {
    const source = path(); api.files.set(source, png); api.failInsert(failure);
    await expect(store.create({ capture_id: capture, uploaded_image: image(source) })).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    expect(api.remove).not.toHaveBeenCalled(); expect(api.files.has(source)).toBe(true);
    api.failInsert(null);
    const record = await store.create({ capture_id: capture, uploaded_image: image(source) });
    expect((await store.source(record.id)).data).toEqual(png); expect(api.rows).toHaveLength(1);
  });

  it("hides a failed deletion, cancels extraction and completes cleanup on retry", async () => {
    const source = path(); api.files.set(source, png);
    const record = await store.create({ capture_id: capture, uploaded_image: image(source) });
    const processing = await store.beginProcess(record.id, record.revision);
    api.failRemove(true);
    await expect(store.delete(record.id)).rejects.toMatchObject({ code: "DELETE_INCOMPLETE", retryable: true });
    expect(await store.list()).toEqual([]);
    await expect(store.get(record.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(store.sourceStream(record.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(store.finishProcess(record.id, processing.record.revision, processing.token, [])).rejects.toMatchObject({ code: "NOT_FOUND" });
    await store.failProcess(record.id, processing.record.revision, processing.token, "late failure");
    await expect(store.create({ capture_id: capture, uploaded_image: image(source) })).rejects.toMatchObject({ code: "CAPTURE_DELETED" });
    expect(api.rows[0].lease_token).toBeNull();
    api.failRemove(false); await store.delete(record.id); await store.delete(record.id);
    expect(api.rows).toHaveLength(0); expect(api.files.size).toBe(0);
    expect(api.events.indexOf("hide")).toBeLessThan(api.events.indexOf("remove"));
    expect(api.events.lastIndexOf("remove")).toBeLessThan(api.events.indexOf("delete"));
  });

  it("does not discard the cleanup row when Storage silently refuses deletion", async () => {
    const source = path(); api.files.set(source, png);
    const record = await store.create({ capture_id: capture, uploaded_image: image(source) });
    api.silentRemove(true);
    await expect(store.delete(record.id)).rejects.toMatchObject({ code: "DELETE_INCOMPLETE" });
    expect(api.rows).toHaveLength(1); expect(api.rows[0].deleted).toBe(true); expect(api.files.has(source)).toBe(true);
    api.silentRemove(false); await store.delete(record.id);
    expect(api.rows).toHaveLength(0); expect(api.files.size).toBe(0);
  });

  it("preserves the image when editable fields are changed", async () => {
    const source = path(); api.files.set(source, png);
    const record = await store.create({ capture_id: capture, uploaded_image: image(source) });
    const edited = await store.update(record.id, 1, { ...emptyFields(), item: "Cafe" });
    expect(edited.source).toEqual(record.source); expect((await store.source(record.id)).data).toEqual(png);
    expect(ownedUpload(image(source), owner, capture).filename).toBe("chat.png");
  });
});
