import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { Store } from "../lib/store";
import { emptyFields, type Fields } from "../lib/types";
import { EMBEDDING_DIMENSIONS } from "../lib/embeddings";
import { saveAdditionalCandidate } from "../lib/candidates";

// What every store has to do, whichever database is behind it.
// Each test starts with two empty libraries that belong to two different owners.
export type Libraries = { ana: Store; ben: Store; close: () => void | Promise<void> };

const fields: Fields = { item: "Juniper Noodles", recommender: "Maya", location: "Palo Alto", category: "Restaurant", reason: "Hand-pulled noodles" };
const note = "Maya: Try Juniper Noodles in Palo Alto for hand-pulled noodles.";
const capture = () => ({ capture_id: randomUUID(), note });
// A vector that points along one axis, so two different axes have nothing in common.
const axis = (n: number) => { const vector = new Float32Array(EMBEDDING_DIMENSIONS); vector[n] = 1; return vector; };
// A store may answer at once (SQLite) or with a promise (Postgres); this reads a failure from either.
const failure = (action: () => unknown) => expect((async () => action())()).rejects;

export function storeContract(name: string, open: () => Libraries | Promise<Libraries>) {
  describe(name, () => {
    let ana: Store, ben: Store, close: Libraries["close"];
    beforeEach(async () => { ({ ana, ben, close } = await open()); });
    afterEach(async () => { vi.useRealTimers(); await close(); });

    it("keeps unorganized sources while no model is connected", async () => {
      const r = await ana.create(capture());
      expect(r.status).toBe("needs_review");
      expect(r.revision).toBe(1);
      expect(r.fields).toEqual(emptyFields());
      expect(r.source).toEqual({ kind: "note", original_note: note, image_url: null, filename: null });
      expect(await ana.get(r.id)).toEqual(r);
    });

    it("saves confirmed details with a new capture", async () => {
      const r = await ana.create({ ...capture(), fields, is_sample: true });
      expect(r.status).toBe("ready");
      expect(r.index_status).toBe("ready");
      expect(r.method).toBe("manual");
      expect(r.fields).toEqual(fields);
      expect(r.is_sample).toBe(true);
    });

    it("deduplicates only a repeated capture ID", async () => {
      const input = capture(), a = await ana.create(input);
      expect(await ana.create(input)).toEqual(a);
      expect((await ana.create({ ...input, capture_id: randomUUID() })).id).not.toBe(a.id);
      expect(await ana.list()).toHaveLength(2);
    });

    it("lists the newest capture first", async () => {
      const first = await ana.create(capture()), second = await ana.create(capture()), third = await ana.create(capture());
      expect((await ana.list()).map(r => r.id)).toEqual([third.id, second.id, first.id]);
    });

    it("changes fields while preserving the original source", async () => {
      const r = await ana.create(capture()), updated = await ana.update(r.id, r.revision, fields);
      expect(updated.source).toEqual(r.source);
      expect(updated.status).toBe("ready");
      expect(updated.method).toBe("manual");
      expect(updated.revision).toBe(2);
      expect(await ana.get(r.id)).toEqual(updated);
    });

    it("rejects stale writes without losing newer edits", async () => {
      const r = await ana.create(capture());
      await ana.update(r.id, 1, fields);
      await failure(() => ana.update(r.id, 1, { ...fields, item: "Wrong" })).toThrow("changed");
      expect((await ana.get(r.id)).fields.item).toBe(fields.item);
    });

    it("lets only one of two simultaneous edits or extractions win", async () => {
      const r = await ana.create(capture());
      const edits = await Promise.allSettled([1, 2].map(async n => ana.update(r.id, 1, { ...fields, reason: "Edit " + n })));
      expect(edits.map(e => e.status).sort()).toEqual(["fulfilled", "rejected"]);
      expect((await ana.get(r.id)).revision).toBe(2);
      const other = await ana.create(capture());
      const starts = await Promise.allSettled([1, 2].map(async () => ana.beginProcess(other.id, 1)));
      expect(starts.map(e => e.status).sort()).toEqual(["fulfilled", "rejected"]);
    });

    it("rejects a missing source, overlong note and missing confirmation name", async () => {
      await failure(() => ana.create({ capture_id: randomUUID() })).toThrow();
      await failure(() => ana.create({ capture_id: randomUUID(), note: "x".repeat(12001) })).toThrow();
      const r = await ana.create(capture());
      await failure(() => ana.update(r.id, 1, emptyFields())).toThrow("place name");
      expect(await ana.list()).toHaveLength(1);
    });

    it("treats an ID that was never issued as missing", async () => {
      for (const id of [randomUUID(), "not-an-id"]) {
        await failure(() => ana.get(id)).toThrow("not be found");
        await failure(() => ana.update(id, 1, fields)).toThrow("not be found");
        await failure(() => ana.beginProcess(id, 1)).toThrow("not be found");
        await ana.delete(id);
      }
    });

    it("deletes a record; deletion is idempotent", async () => {
      const r = await ana.create({ ...capture(), fields });
      await ana.delete(r.id);
      await ana.delete(r.id);
      expect(await ana.list()).toHaveLength(0);
      await failure(() => ana.get(r.id)).toThrow("not be found");
    });

    it("rejects overlapping processing leases", async () => {
      const r = await ana.create(capture()), p = await ana.beginProcess(r.id, 1);
      expect(p.record.status).toBe("processing");
      await failure(() => ana.beginProcess(r.id, p.record.revision)).toThrow("already being processed");
    });

    it("makes one positive supported candidate searchable", async () => {
      const r = await ana.create(capture()), p = await ana.beginProcess(r.id, 1);
      const end = await ana.finishProcess(r.id, p.record.revision, p.token, [{ fields, positive: true, evidence: "Try Juniper Noodles" }]);
      expect(end.status).toBe("ready");
      expect(end.index_status).toBe("ready");
      expect(end.fields.item).toBe("Juniper Noodles");
      expect(end.candidates).toEqual([]);
      expect(await ana.get(r.id)).toEqual(end);
    });

    it("keeps multiple and negative candidates in review", async () => {
      const r = await ana.create(capture()), p = await ana.beginProcess(r.id, 1);
      const end = await ana.finishProcess(r.id, p.record.revision, p.token, [{ fields, positive: false, evidence: "Avoid" }]);
      expect(end.status).toBe("needs_review");
      expect(end.fields).toEqual(emptyFields());
      expect(end.candidates).toEqual([{ fields, positive: false, evidence: "Avoid" }]);
    });

    it("keeps other positive suggestions after confirming one, reopening and editing it", async () => {
      const r = await ana.create(capture()), p = await ana.beginProcess(r.id, 1);
      const second = { fields: { ...fields, item: "Second Cafe" }, positive: true, evidence: "Also try Second Cafe" };
      const end = await ana.finishProcess(r.id, p.record.revision, p.token, [{ fields, positive: true, evidence: "Try Juniper" }, second, { fields: { ...fields, item: "Avoided Bar" }, positive: false, evidence: "Avoid it" }]);
      const saved = await ana.update(end.id, end.revision, fields, 0);
      expect(saved.candidates).toEqual([second]);
      expect((await ana.get(saved.id)).candidates).toEqual([second]);
      const edited = await ana.update(saved.id, saved.revision, { ...fields, reason: "My correction" });
      expect(edited.candidates).toEqual([second]);
      expect(edited.source).toEqual(r.source);
      await failure(() => ana.update(edited.id, saved.revision, fields, 0)).toThrow("changed");
      await failure(() => ana.update(edited.id, edited.revision, fields, 0)).toThrow("suggestion changed");
      expect(await ana.get(edited.id)).toEqual(edited);
    });

    it("saves an additional suggestion idempotently across retries, reopening and parent edits", async () => {
      const r = await ana.create({ ...capture(), is_sample: true }), p = await ana.beginProcess(r.id, 1);
      const second = { fields: { ...fields, item: "Second Cafe" }, positive: true, evidence: "Also try Second Cafe" };
      const end = await ana.finishProcess(r.id, p.record.revision, p.token, [{ fields, positive: true, evidence: "Try Juniper" }, second]);
      const saved = await ana.update(end.id, end.revision, fields, 0);
      const copies = await Promise.all([1, 2].map(() => saveAdditionalCandidate(ana, saved.id, saved.revision, 0)));
      expect(copies[0].id).toBe(copies[1].id);
      expect(copies[0].source).toEqual(saved.source);
      expect(copies[0].fields).toEqual(second.fields);
      expect(copies[0].is_sample).toBe(true);
      const child = await ana.update(copies[0].id, copies[0].revision, { ...second.fields, reason: "My later correction" });
      const parent = await ana.update(saved.id, saved.revision, { ...fields, reason: "Primary correction" });
      expect(await saveAdditionalCandidate(ana, parent.id, parent.revision, 0)).toEqual(child);
      expect(await ana.list()).toHaveLength(2);
      await failure(() => saveAdditionalCandidate(ana, parent.id, saved.revision, 0)).toThrow("changed");
      await failure(() => saveAdditionalCandidate(ben, parent.id, parent.revision, 0)).toThrow("not be found");
      expect(await ben.list()).toEqual([]);
    });

    it("rejects nonexistent selections without changing a record or creating another", async () => {
      const r = await ana.create(capture());
      await failure(() => ana.update(r.id, r.revision, fields, 7)).toThrow("suggestion changed");
      expect(await ana.get(r.id)).toEqual(r);
      await failure(() => saveAdditionalCandidate(ana, r.id, r.revision, 0)).toThrow("positive suggestion");
      expect(await ana.list()).toHaveLength(1);
    });

    it("never overwrites manual corrections with late extraction", async () => {
      const r = await ana.create(capture()), p = await ana.beginProcess(r.id, 1);
      await ana.update(r.id, p.record.revision, fields);
      await failure(() => ana.finishProcess(r.id, p.record.revision, p.token, [])).toThrow("changed");
      const saved = await ana.get(r.id);
      expect(saved.fields.item).toBe(fields.item);
      await failure(() => ana.beginProcess(r.id, saved.revision)).toThrow("Manual details");
    });

    it("cannot resurrect a deleted record", async () => {
      const r = await ana.create(capture()), p = await ana.beginProcess(r.id, 1);
      await ana.delete(r.id);
      await failure(() => ana.finishProcess(r.id, p.record.revision, p.token, [])).toThrow("not be found");
      await ana.failProcess(r.id, p.record.revision, p.token, "failure");
      expect(await ana.list()).toEqual([]);
    });

    it("retains input after a provider failure and permits retry", async () => {
      const r = await ana.create(capture()), p = await ana.beginProcess(r.id, 1);
      await ana.failProcess(r.id, p.record.revision, p.token, "Provider unavailable");
      const failed = await ana.get(r.id);
      expect(failed.status).toBe("failed");
      expect(failed.error).toBe("Provider unavailable");
      expect(failed.source).toEqual(r.source);
      expect((await ana.beginProcess(r.id, failed.revision)).record.status).toBe("processing");
    });

    it("ignores a failure report from a process that no longer holds the record", async () => {
      const r = await ana.create(capture()), p = await ana.beginProcess(r.id, 1);
      await ana.failProcess(r.id, p.record.revision, randomUUID(), "Not mine");
      expect((await ana.get(r.id)).status).toBe("processing");
    });

    it("rejects an expired lease and permits a new lease", async () => {
      // Only the clock is faked, so a store that talks over the network keeps working.
      vi.useFakeTimers({ toFake: ["Date"] });
      const r = await ana.create(capture()), p = await ana.beginProcess(r.id, 1);
      vi.setSystemTime(Date.now() + 56000);
      await failure(() => ana.finishProcess(r.id, p.record.revision, p.token, [])).toThrow("expired");
      const next = await ana.beginProcess(r.id, p.record.revision);
      expect(next.token).not.toBe(p.token);
      await failure(() => ana.finishProcess(r.id, p.record.revision, p.token, [])).toThrow();
    });

    it("keeps one vector per record and replaces it when the record's text changes", async () => {
      const r = await ana.create(capture());
      expect(await ana.vectorHashes()).toEqual(new Map());
      await ana.saveVectors([{ id: r.id, hash: "first", vector: axis(0) }]);
      expect(await ana.vectorHashes()).toEqual(new Map([[r.id, "first"]]));
      await ana.saveVectors([{ id: r.id, hash: "second", vector: axis(1) }]);
      expect(await ana.vectorHashes()).toEqual(new Map([[r.id, "second"]]));
      expect((await ana.similarities(axis(1))).get(r.id)).toBeCloseTo(1);
    });

    it("says how close each record is to a query vector", async () => {
      const near = await ana.create(capture()), far = await ana.create(capture()), bare = await ana.create(capture());
      await ana.saveVectors([{ id: near.id, hash: "n", vector: axis(0) }, { id: far.id, hash: "f", vector: axis(1) }]);
      const found = await ana.similarities(axis(0));
      expect(found.get(near.id)).toBeCloseTo(1);
      expect(found.get(far.id)).toBeCloseTo(0);
      expect(found.has(bare.id)).toBe(false);
    });

    it("forgets a record's vector when the record is deleted", async () => {
      const r = await ana.create(capture());
      await ana.saveVectors([{ id: r.id, hash: "h", vector: axis(0) }]);
      await ana.delete(r.id);
      expect(await ana.vectorHashes()).toEqual(new Map());
      expect(await ana.similarities(axis(0))).toEqual(new Map());
    });

    it("keeps each owner's vectors apart and ignores a vector for a record that is not theirs", async () => {
      const r = await ana.create(capture());
      await ana.saveVectors([{ id: r.id, hash: "mine", vector: axis(0) }]);
      await ben.saveVectors([{ id: r.id, hash: "taken over", vector: axis(1) }, { id: randomUUID(), hash: "no such record", vector: axis(1) }]);
      expect(await ben.vectorHashes()).toEqual(new Map());
      expect(await ben.similarities(axis(0))).toEqual(new Map());
      expect(await ana.vectorHashes()).toEqual(new Map([[r.id, "mine"]]));
      expect((await ana.similarities(axis(0))).get(r.id)).toBeCloseTo(1);
    });

    it("lists only the owner's own records", async () => {
      const mine = await ana.create(capture());
      expect((await ana.list()).map(r => r.id)).toEqual([mine.id]);
      expect(await ben.list()).toEqual([]);
    });

    it("treats another owner's record ID as missing for every operation", async () => {
      const r = await ana.create(capture());
      await failure(() => ben.get(r.id)).toThrow("not be found");
      await failure(() => ben.update(r.id, r.revision, fields)).toThrow("not be found");
      await failure(() => ben.source(r.id)).toThrow("not be found");
      await failure(() => ben.beginProcess(r.id, r.revision)).toThrow("not be found");
      await ben.failProcess(r.id, r.revision, randomUUID(), "Not mine");
      await ben.delete(r.id);
      expect(await ana.get(r.id)).toEqual(r);
    });

    it("keeps a repeated capture ID separate between owners", async () => {
      const capture_id = randomUUID();
      const a = await ana.create({ capture_id, note }), b = await ben.create({ capture_id, note: "Leo: Café Lune has quiet tables." });
      expect(b.id).not.toBe(a.id);
      expect(b.source.original_note).toContain("Café Lune");
      expect((await ana.create({ capture_id, note })).id).toBe(a.id);
    });
  });
}
