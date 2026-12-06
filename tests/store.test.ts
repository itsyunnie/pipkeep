import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { LocalStore } from "../lib/store";
import type { Fields } from "../lib/types";
import { MAX_IMAGE_BYTES } from "../lib/validation";
import { storeContract } from "./store-contract";

const fields: Fields = { item: "Juniper Noodles", recommender: "Maya", location: "Palo Alto", category: "Restaurant", reason: "Hand-pulled noodles" };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4//8/AAX+Av5Y8msOAAAAAElFTkSuQmCC", "base64");

storeContract("local store", () => {
  const dir = mkdtempSync(join(tmpdir(), "pipkeep-unit-")), store = new LocalStore(dir);
  return { ana: store.forOwner("ana"), ben: store.forOwner("ben"), close: () => { store.close(); rmSync(dir, { recursive: true, force: true }); } };
});

// What only the local store does: one file on disk, and screenshots kept beside it.
describe("durable local store", () => {
  let dir: string, store: LocalStore;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "pipkeep-unit-")); store = new LocalStore(dir); });
  afterEach(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });
  const capture = () => ({ capture_id: randomUUID(), note: "Maya: Try Juniper Noodles in Palo Alto for hand-pulled noodles." });

  it("persists across closing and reopening the database", () => {
    const r = store.create(capture());
    store.close();
    store = new LocalStore(dir);
    expect(store.get(r.id)).toEqual(r);
  });

  it("preserves original screenshot bytes across a field edit", () => {
    const r = store.create({ ...capture(), image: { data: png, mimeType: "image/png", filename: "../private.png" } });
    expect(r.source.filename).toBe("private.png");
    store.update(r.id, 1, fields);
    expect(store.source(r.id).data.equals(png)).toBe(true);
  });

  it("rejects a disguised file and oversized image", () => {
    expect(() => store.create({ ...capture(), image: { data: Buffer.from("<script>attack</script>"), mimeType: "image/png", filename: "a.png" } })).toThrow("not a supported");
    expect(() => store.create({ ...capture(), image: { data: Buffer.alloc(MAX_IMAGE_BYTES + 1), mimeType: "image/png", filename: "a.png" } })).toThrow("10 MB");
    expect(store.list()).toHaveLength(0);
  });

  it("deletes a record and its original; deletion is idempotent", () => {
    const r = store.create({ ...capture(), fields, image: { data: png, mimeType: "image/png", filename: "a.png" } });
    store.delete(r.id);
    store.delete(r.id);
    expect(store.list()).toHaveLength(0);
    expect(() => store.get(r.id)).toThrow();
    expect(() => store.source(r.id)).toThrow();
  });
});
