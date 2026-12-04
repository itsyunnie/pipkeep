import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { LocalStore } from "../lib/store";
import type { Fields } from "../lib/types";

// The signed-in user comes from lib/auth. Tests name the user in a header instead.
vi.mock("../lib/auth", () => ({ currentOwner: async (request: Request) => request.headers.get("x-test-user") || "local" }));
import { GET as listRoute, POST as createRoute } from "../app/api/recommendations/route";
import { GET as getRoute, PATCH as patchRoute, DELETE as deleteRoute } from "../app/api/recommendations/[id]/route";
import { GET as sourceRoute } from "../app/api/recommendations/[id]/source/route";
import { POST as searchRoute } from "../app/api/search/route";

const fields: Fields = { item: "Juniper Noodles", recommender: "Maya", location: "Palo Alto", category: "Restaurant", reason: "Hand-pulled noodles" };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4//8/AAX+Av5Y8msOAAAAAElFTkSuQmCC", "base64");
const note = "Maya: Try Juniper Noodles in Palo Alto for hand-pulled noodles.";

describe("each owner's records in the store", () => {
  let dir: string, store: LocalStore, ana: LocalStore, ben: LocalStore;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "pipkeep-owner-")); store = new LocalStore(dir); ana = store.forOwner("ana"); ben = store.forOwner("ben"); });
  afterEach(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });

  it("lists only the owner's own records", () => {
    const mine = ana.create({ capture_id: randomUUID(), note });
    expect(ana.list().map(r => r.id)).toEqual([mine.id]);
    expect(ben.list()).toEqual([]);
  });

  it("treats another owner's record ID as missing for every operation", () => {
    const r = ana.create({ capture_id: randomUUID(), note, image: { data: png, mimeType: "image/png", filename: "a.png" } });
    expect(() => ben.get(r.id)).toThrow("not be found");
    expect(() => ben.update(r.id, r.revision, fields)).toThrow("not be found");
    expect(() => ben.source(r.id)).toThrow("not be found");
    expect(() => ben.beginProcess(r.id, r.revision)).toThrow("not be found");
    ben.delete(r.id);
    expect(ana.get(r.id)).toEqual(r);
    expect(ana.source(r.id).data.equals(png)).toBe(true);
  });

  it("keeps a repeated capture ID separate between owners", () => {
    const capture_id = randomUUID();
    const a = ana.create({ capture_id, note }), b = ben.create({ capture_id, note: "Leo: Café Lune has quiet tables." });
    expect(b.id).not.toBe(a.id);
    expect(b.source.original_note).toContain("Café Lune");
    expect(ana.create({ capture_id, note }).id).toBe(a.id);
  });

  it("finishes removing a deleted record for any owner after a restart", () => {
    const r = ana.create({ capture_id: randomUUID(), note });
    store.close();
    const db = new DatabaseSync(join(dir, "pipkeep.sqlite"));
    db.prepare("UPDATE recommendations SET body=json_set(body,'$.deleted',json('true')) WHERE id=?").run(r.id);
    db.close();
    store = new LocalStore(dir);
    const check = new DatabaseSync(join(dir, "pipkeep.sqlite"));
    expect(check.prepare("SELECT count(*) AS n FROM recommendations").get()).toEqual({ n: 0 });
    check.close();
  });

  it("keeps records saved before owners existed, under the local owner", () => {
    store.close();
    const old = mkdtempSync(join(tmpdir(), "pipkeep-old-"));
    const db = new DatabaseSync(join(old, "pipkeep.sqlite"));
    db.exec("CREATE TABLE recommendations (id TEXT PRIMARY KEY,capture_id TEXT UNIQUE NOT NULL,body TEXT NOT NULL)");
    const body = (id: string) => JSON.stringify({ id, capture_id: id, revision: 1, status: "needs_review", index_status: "not_eligible", fields: { item: null, recommender: null, location: null, category: null, reason: null }, source: { kind: "note", original_note: note, image_url: null, filename: null }, created_at: "2026-11-01T00:00:00.000Z", updated_at: "2026-11-01T00:00:00.000Z", method: null, error: null, candidates: [], is_sample: false, image_file: null, mime_type: null, lease: null, deleted: false });
    for (const id of ["first", "second"]) db.prepare("INSERT INTO recommendations(id,capture_id,body) VALUES(?,?,?)").run(id, id, body(id));
    db.close();
    const upgraded = new LocalStore(old);
    expect(upgraded.list().map(r => r.id)).toEqual(["second", "first"]);
    expect(upgraded.forOwner("ana").list()).toEqual([]);
    upgraded.close();
    rmSync(old, { recursive: true, force: true });
    store = new LocalStore(dir);
  });
});

describe("two users through the API", () => {
  let dir: string;
  const base = "http://localhost:3000/api/recommendations";
  const as = (user: string, url: string, init: RequestInit = {}) => new Request(url, { ...init, headers: { ...init.headers as Record<string, string>, "x-test-user": user } });
  const json = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
  const context = (id: string) => ({ params: Promise.resolve({ id }) });
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "pipkeep-api-")); process.env.PIPKEEP_DATA_DIR = dir; });
  afterEach(() => { delete process.env.PIPKEEP_DATA_DIR; rmSync(dir, { recursive: true, force: true }); });

  async function upload(user: string): Promise<{ id: string; revision: number }> {
    const form = new FormData();
    form.set("capture_id", randomUUID()); form.set("note", note);
    form.set("image", new File([new Uint8Array(png)], "a.png", { type: "image/png" }));
    const created = await createRoute(as(user, base, { method: "POST", body: form }));
    expect(created.status).toBe(201);
    const { record } = await created.json();
    const saved = await patchRoute(as(user, `${base}/${record.id}`, { ...json({ revision: record.revision, fields }), method: "PATCH" }), context(record.id));
    expect(saved.status).toBe(200);
    return (await saved.json()).record;
  }

  it("neither user can list, open, edit, search or delete the other's records or source images", async () => {
    const anas = await upload("ana"), bens = await upload("ben");
    for (const [user, own, other] of [["ana", anas, bens], ["ben", bens, anas]] as const) {
      const listed = await (await listRoute(as(user, base))).json();
      expect(listed.items.map((r: { id: string }) => r.id)).toEqual([own.id]);
      const found = await (await searchRoute(as(user, "http://localhost:3000/api/search", json({ query: "juniper noodles" })))).json();
      expect(found.results.map((hit: { record: { id: string } }) => hit.record.id)).toEqual([own.id]);
      expect((await getRoute(as(user, `${base}/${other.id}`), context(other.id))).status).toBe(404);
      expect((await sourceRoute(as(user, `${base}/${other.id}/source`), context(other.id))).status).toBe(404);
      const edit = await patchRoute(as(user, `${base}/${other.id}`, { ...json({ revision: other.revision, fields: { ...fields, item: "Taken over" } }), method: "PATCH" }), context(other.id));
      expect(edit.status).toBe(404);
      expect((await deleteRoute(as(user, `${base}/${other.id}`, { method: "DELETE" }), context(other.id))).status).toBe(204);
    }
    for (const [user, own] of [["ana", anas], ["ben", bens]] as const) {
      const still = await getRoute(as(user, `${base}/${own.id}`), context(own.id));
      expect((await still.json()).record.fields.item).toBe("Juniper Noodles");
      const image = await sourceRoute(as(user, `${base}/${own.id}/source`), context(own.id));
      expect(Buffer.from(await image.arrayBuffer()).equals(png)).toBe(true);
    }
  });
});
