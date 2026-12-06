import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SupabaseStore } from "../lib/supabase-store";
import { storeContract } from "./store-contract";

const note = "Maya: Try Juniper Noodles in Palo Alto for hand-pulled noodles.";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4//8/AAX+Av5Y8msOAAAAAElFTkSuQmCC", "base64");
const memoryOnly = { auth: { persistSession: false, autoRefreshToken: false } };

describe("Supabase store without a connection", () => {
  // Nothing listens on this port, so every request fails. Retries are off so the test does not wait for them.
  const store = new SupabaseStore(createClient("http://127.0.0.1:9", "sb_publishable_none", { ...memoryOnly, db: { retry: false } }), randomUUID());

  it("reports an unreachable library as retryable, not as an empty one", async () => {
    await expect(store.list()).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE", status: 503, retryable: true });
    await expect(store.get(randomUUID())).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    await expect(store.create({ capture_id: randomUUID(), note })).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    await expect(store.delete(randomUUID())).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });

  it("checks a capture before sending anything", async () => {
    await expect(store.create({ capture_id: randomUUID() })).rejects.toMatchObject({ code: "SOURCE_REQUIRED" });
    await expect(store.create({ capture_id: randomUUID(), note, image: { data: png, mimeType: "image/png", filename: "a.png" } })).rejects.toMatchObject({ code: "DIRECT_UPLOAD_REQUIRED", status: 400 });
    await expect(store.get("not-an-id")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

// The rest runs against a real Supabase project: `pnpm test:supabase` reads the keys from .env.local.
// Plain `pnpm test` has no keys and skips it, so the unit tests never use the network.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, secret = process.env.SUPABASE_SECRET_KEY;

describe.skipIf(!url || !publishable || !secret)("Supabase store on a real project", { timeout: 30_000 }, () => {
  type User = { id: string; client: SupabaseClient };
  let admin: SupabaseClient, visitor: SupabaseClient, ana: User, ben: User;

  // Two throwaway users, made for this run and deleted after it. Deleting a user deletes their rows.
  async function signUp(): Promise<User> {
    const email = `pipkeep-test-${randomUUID()}@example.com`, password = randomUUID() + randomUUID();
    const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (made.error) throw made.error;
    const client = createClient(url!, publishable!, memoryOnly);
    const session = await client.auth.signInWithPassword({ email, password });
    if (session.error) throw session.error;
    return { id: made.data.user.id, client };
  }
  beforeAll(async () => {
    admin = createClient(url!, secret!, memoryOnly);
    visitor = createClient(url!, publishable!, memoryOnly);
    ana = await signUp();
    ben = await signUp();
  });
  afterAll(async () => {
    for (const user of [ana, ben]) if (user) await admin.auth.admin.deleteUser(user.id);
  });

  storeContract("keeps the same rules as the local store", async () => {
    const cleared = await admin.from("recommendations").delete().in("owner_id", [ana.id, ben.id]);
    if (cleared.error) throw cleared.error;
    return { ana: new SupabaseStore(ana.client, ana.id), ben: new SupabaseStore(ben.client, ben.id), close: () => {} };
  });

  // These go around the store and ask the database directly, so they pass only if the database itself refuses.
  describe("row-level security", () => {
    const row = (owner: string) => ({ owner_id: owner, capture_id: randomUUID(), status: "needs_review", index_status: "not_eligible", fields: {}, source_kind: "note", original_note: note });
    let mine: string;
    // Ana has one row and Ben has none, so anything Ben can see or touch is hers.
    beforeAll(async () => {
      await admin.from("recommendations").delete().in("owner_id", [ana.id, ben.id]);
      mine = (await new SupabaseStore(ana.client, ana.id).create({ capture_id: randomUUID(), note })).id;
    });

    it("shows a signed-in user none of another user's rows", async () => {
      const all = await ben.client.from("recommendations").select("id");
      expect(all.error).toBeNull();
      expect(all.data).toEqual([]);
      const one = await ben.client.from("recommendations").select("id").eq("id", mine);
      expect(one.data).toEqual([]);
    });

    it("lets a signed-in user neither change nor delete another user's row", async () => {
      const changed = await ben.client.from("recommendations").update({ original_note: "Taken over" }).eq("id", mine).select("id");
      expect(changed.data).toEqual([]);
      const removed = await ben.client.from("recommendations").delete().eq("id", mine).select("id");
      expect(removed.data).toEqual([]);
      const still = await ana.client.from("recommendations").select("original_note").eq("id", mine);
      expect(still.data).toEqual([{ original_note: note }]);
    });

    it("refuses a row saved under another user's name, and a row handed to another user", async () => {
      const planted = await ben.client.from("recommendations").insert(row(ana.id)).select("id");
      expect(planted.error?.code).toBe("42501");
      const handed = await ana.client.from("recommendations").update({ owner_id: ben.id }).eq("id", mine).select("id");
      expect(handed.error?.code).toBe("42501");
      expect((await ben.client.from("recommendations").select("id")).data).toEqual([]);
    });

    it("keeps another user's vectors out of reach as well", async () => {
      const store = new SupabaseStore(ana.client, ana.id), vector = Array.from({ length: 1024 }, (_, i) => (i === 0 ? 1 : 0));
      const bare = await store.create({ capture_id: randomUUID(), note });
      await store.saveVectors([{ id: mine, hash: "h", vector: Float32Array.from(vector) }]);
      expect((await ben.client.from("recommendation_embeddings").select("recommendation_id")).data).toEqual([]);
      expect((await ben.client.rpc("recommendation_similarities", { query: JSON.stringify(vector) })).data).toEqual([]);
      // Ben cannot occupy Ana's record that has no vector yet, under his own name or hers.
      for (const owner of [ben.id, ana.id]) {
        const planted = await ben.client.from("recommendation_embeddings").insert({ recommendation_id: bare.id, owner_id: owner, content_hash: "x", embedding: vector });
        expect(planted.error?.code).toBe("42501");
      }
      expect((await visitor.rpc("recommendation_similarities", { query: JSON.stringify(vector) })).error).not.toBeNull();
      expect((await visitor.from("recommendation_embeddings").select("recommendation_id")).data ?? []).toEqual([]);
      expect([...(await store.vectorHashes()).keys()]).toEqual([mine]);
      await store.delete(bare.id);
    });

    it("gives a visitor who is not signed in nothing", async () => {
      const read = await visitor.from("recommendations").select("id");
      expect(read.data ?? []).toEqual([]);
      const written = await visitor.from("recommendations").insert(row(ana.id)).select("id");
      expect(written.error).not.toBeNull();
      const removed = await visitor.from("recommendations").delete().eq("id", mine).select("id");
      expect(removed.data ?? []).toEqual([]);
      expect((await ana.client.from("recommendations").select("id").eq("id", mine)).data).toHaveLength(1);
    });
  });

  it("keeps a real uploaded original private, unchanged and removable", async () => {
    const sharp = (await import("sharp")).default;
    const original = await sharp({ create: { width: 60, height: 40, channels: 3, background: "#eee8f6" } }).png().toBuffer();
    const store = new SupabaseStore(ana.client, ana.id), otherStore = new SupabaseStore(ben.client, ben.id);
    const capture_id = randomUUID(), upload = await store.prepareUpload({ capture_id, mimeType: "image/png", filename: "synthetic.png", size: original.length });
    let id: string | undefined;
    try {
      const sent = await ana.client.storage.from("sources").uploadToSignedUrl(upload.path, upload.token, original, { contentType: "image/png" });
      expect(sent.error).toBeNull();
      const record = await store.create({ capture_id, uploaded_image: { path: upload.path, mimeType: "image/png", filename: "synthetic.png" } });
      id = record.id;
      expect((await store.source(record.id)).data).toEqual(original);
      await expect(otherStore.source(record.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect((await ben.client.storage.from("sources").download(upload.path)).error).not.toBeNull();
      expect((await visitor.storage.from("sources").download(upload.path)).error).not.toBeNull();
      expect((await ana.client.storage.from("sources").upload(upload.path, original, { contentType: "image/png", upsert: true })).error).not.toBeNull();
      await ana.client.storage.from("sources").remove([upload.path]);
      expect((await store.source(record.id)).data).toEqual(original);
      const changed = await ana.client.from("recommendations").update({ original_note: "Changed" }).eq("id", record.id);
      expect(changed.error?.code).toBe("42501");
      await store.delete(record.id);
      expect((await ana.client.storage.from("sources").download(upload.path)).error).not.toBeNull();
      await expect(store.get(record.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    } finally {
      if (id) await store.delete(id);
      await ana.client.storage.from("sources").remove([upload.path]);
    }
  });

});
