import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { EMBEDDING_DIMENSIONS } from "../lib/embeddings";
import { SIMILARITY, fuse, searchLibrary } from "../lib/hybrid-search";
import { LocalStore } from "../lib/store";
import { emptyFields, type Fields, type Recommendation } from "../lib/types";

const noodles: Fields = { item: "Juniper Noodles", recommender: "Maya", location: "Palo Alto", category: "Restaurant", reason: "Hand-pulled noodles" };
const pasta: Fields = { item: "Trattoria Lupo", recommender: "Jason", location: "New York", category: "Restaurant", reason: "Fresh pasta" };
const cafe: Fields = { item: "Café Lune", recommender: "Leo", location: "University Avenue", category: "Café", reason: "Quiet tables" };

// A stand-in for the provider: every text about the same subject gets the same direction.
const subjects: [RegExp, number][] = [[/noodle/i, 0], [/pasta|italian/i, 1], [/caf[eé]|coffee|study/i, 2]];
const direction = (text: string) => { const vector = new Array(EMBEDDING_DIMENSIONS).fill(0); vector[subjects.find(([words]) => words.test(text))?.[1] ?? 9] = 1; return vector; };

describe("searching a library by words and by meaning", () => {
  let dir: string, store: LocalStore;
  const fetchMock = vi.fn<typeof fetch>();
  const asked = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)) as { input: string[]; input_type: string });
  const save = (fields: Fields, note: string) => store.create({ capture_id: randomUUID(), note, fields });
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "pipkeep-hybrid-")); store = new LocalStore(dir);
    vi.stubEnv("VOYAGE_API_KEY", "test-key"); vi.stubEnv("VOYAGE_MODEL", ""); vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(async (_url, init) => {
      const input = JSON.parse(String(init?.body)).input as string[];
      return new Response(JSON.stringify({ data: input.map((text, index) => ({ index, embedding: direction(text) })), usage: { total_tokens: input.length } }), { status: 200 });
    });
  });
  afterEach(() => { fetchMock.mockReset(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); store.close(); rmSync(dir, { recursive: true, force: true }); });

  it("finds a record that shares no word with the query", async () => {
    save(noodles, "Maya: Try Juniper Noodles in Palo Alto.");
    const lupo = save(pasta, "Jason: the fresh pasta at Trattoria Lupo in New York.");
    const found = await searchLibrary(store, "that Italian spot");
    expect(found.search_mode).toBe("hybrid");
    expect(found.outcome).toBe("partial");
    expect(found.results.map(hit => hit.record.id)).toEqual([lupo.id]);
    expect(found.results[0].record.source.original_note).toContain("Trattoria Lupo");
  });

  it("returns nothing when no record is near the query in words or in meaning", async () => {
    save(noodles, "Maya: Try Juniper Noodles in Palo Alto.");
    expect(await searchLibrary(store, "Korean barbecue")).toMatchObject({ outcome: "none", results: [], search_mode: "hybrid" });
  });

  it("makes a vector for each record once, then only for the query", async () => {
    save(noodles, "Maya: Try Juniper Noodles in Palo Alto.");
    save(cafe, "Leo: Café Lune has quiet tables.");
    await searchLibrary(store, "noodles");
    expect(asked().filter(call => call.input_type === "document").flatMap(call => call.input)).toHaveLength(2);
    fetchMock.mockClear();
    await searchLibrary(store, "coffee");
    expect(asked().map(call => call.input_type)).toEqual(["query"]);
  });

  it("makes a new vector after a record's details change", async () => {
    const r = save(noodles, "Maya's pick in Palo Alto.");
    await searchLibrary(store, "noodles");
    store.update(r.id, r.revision, { ...noodles, item: "Trattoria Lupo", reason: "Fresh pasta" });
    fetchMock.mockClear();
    const found = await searchLibrary(store, "Italian");
    expect(asked().filter(call => call.input_type === "document").flatMap(call => call.input)).toHaveLength(1);
    expect(found.results.map(hit => hit.record.id)).toEqual([r.id]);
  });

  it("is plain keyword search without a key, and calls no provider", async () => {
    vi.stubEnv("VOYAGE_API_KEY", "");
    save(pasta, "Jason: the fresh pasta at Trattoria Lupo in New York.");
    expect(await searchLibrary(store, "that Italian spot")).toMatchObject({ outcome: "none", search_mode: "keyword" });
    expect((await searchLibrary(store, "pasta")).results).toHaveLength(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to keyword results when the provider fails", async () => {
    save(pasta, "Jason: the fresh pasta at Trattoria Lupo in New York.");
    fetchMock.mockResolvedValue(new Response("{}", { status: 500 }));
    const found = await searchLibrary(store, "pasta");
    expect(found).toMatchObject({ outcome: "close", search_mode: "keyword" });
    expect(found.results).toHaveLength(1);
  });

  it("does not hide a mistake in our own code as a provider failure", async () => {
    save(pasta, "Jason: the fresh pasta at Trattoria Lupo in New York.");
    vi.spyOn(store, "similarities").mockImplementation(() => { throw new TypeError("bug"); });
    await expect(searchLibrary(store, "pasta")).rejects.toThrow("bug");
  });

  it("asks the provider nothing for a search made only of ignored words", async () => {
    save(noodles, "Maya: Try Juniper Noodles in Palo Alto.");
    expect((await searchLibrary(store, "the place")).results).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps a category filter and never returns sources waiting on unconfirmed suggestions", async () => {
    save(cafe, "Leo: Café Lune has quiet tables.");
    const waiting = store.create({ capture_id: randomUUID(), note: "Leo: skip the coffee at Bean Bar, try Café Lune." });
    const started = store.beginProcess(waiting.id, waiting.revision);
    store.finishProcess(waiting.id, started.record.revision, started.token, [{ fields: { ...emptyFields(), item: "Bean Bar" }, positive: false, evidence: "skip" }, { fields: { ...emptyFields(), item: "Café Lune" }, positive: true, evidence: "try" }]);
    const all = await searchLibrary(store, "somewhere to study");
    expect(all.results.map(hit => hit.record.fields.item)).toEqual(["Café Lune"]);
    expect(all.degraded).toBe(true);
    expect((await searchLibrary(store, "somewhere to study", "Restaurant")).results).toEqual([]);
  });
});

describe("combining the two rankings", () => {
  const record = (id: string, fields: Fields, note: string): Recommendation => ({
    id, capture_id: id, revision: 1, status: "ready", index_status: "ready", fields, source: { kind: "note", original_note: note, image_url: null, filename: null },
    created_at: "2026-11-01T00:00:00.000Z", updated_at: "2026-11-01T00:00:00.000Z", method: "manual", error: null, candidates: [], is_sample: false,
  });
  const records = [record("noodles", noodles, "Maya: Try Juniper Noodles in Palo Alto."), record("pasta", pasta, "Jason: fresh pasta in New York."), record("cafe", cafe, "Leo: quiet tables.")];
  const near = SIMILARITY + 0.05, far = SIMILARITY - 0.05;
  const ids = (found: { results: { record: { id: string } }[] }) => found.results.map(hit => hit.record.id);

  it("retrieves a similar record but keeps unverified words in a partial warning", () => {
    const found = fuse(records, "hand pulled dinner spot", undefined, new Map([["noodles", near], ["pasta", far], ["cafe", 0.1]]));
    expect(ids(found)).toEqual(["noodles"]);
    expect(found.results[0]).toMatchObject({ match: "partial", conflicts: ["Not found in this saved source: dinner, spot"] });
  });

  it("calls a similar record partial when the query names a place it is not in, and says so", () => {
    const found = fuse(records, "noodles in New York", undefined, new Map([["noodles", near], ["pasta", far]]));
    expect(found.results[0].record.id).toBe("noodles");
    expect(found.results[0].match).toBe("partial");
    expect(found.results[0].conflicts[0]).toMatch(/new.*york/);
  });

  it("does not confirm a location absent from the whole library just because similarity is high", () => {
    const found = fuse([records[0]], "noodles in Boston", undefined, new Map([["noodles", 0.99]]));
    expect(found.results[0]).toMatchObject({ match: "partial", conflicts: ["Not found in this saved source: boston"] });
  });

  it("returns nothing when only the place matches and the subject is something else", () => {
    expect(fuse(records, "sushi in Palo Alto", undefined, new Map([["noodles", far], ["pasta", 0.3], ["cafe", 0.2]]))).toMatchObject({ outcome: "none", results: [] });
  });

  it("shows what a named person recommended as a partial match, ahead of records that only fit the rest", () => {
    const found = fuse(records, "Jason's cafe", undefined, new Map([["cafe", 0.56], ["pasta", 0.4], ["noodles", 0.2]]));
    expect(ids(found)).toEqual(["pasta", "cafe"]);
    expect(found.results.map(hit => hit.match)).toEqual(["partial", "partial"]);
    expect(found.results[0].conflicts[0]).toContain("cafe");
    expect(found.results[1].conflicts[0]).toContain("jason");
  });

  it("keeps a strongly related record ahead of one that only shares a stray word", () => {
    const found = fuse(records, "quiet spot for fresh pasta", undefined, new Map([["pasta", near], ["cafe", 0.3], ["noodles", 0.2]]));
    expect(found.results.map(hit => [hit.record.id, hit.match])).toEqual([["pasta", "partial"], ["cafe", "partial"]]);
  });

  it("keeps a matching record but warns about unverified extra words", () => {
    const found = fuse(records, "pasta in the new place uptown", undefined, new Map([["pasta", near]]));
    expect(found.results[0]).toMatchObject({ match: "partial", conflicts: ["Not found in this saved source: uptown"] });
  });

  it("puts a record both rankings agree on ahead of one that only one of them likes", () => {
    const found = fuse(records, "noodles", undefined, new Map([["noodles", 0.9], ["pasta", 0.8], ["cafe", 0.1]]));
    expect(ids(found)).toEqual(["noodles", "pasta"]);
  });

  it("keeps the keyword result of a record that has no vector", () => {
    expect(fuse(records, "Maya noodles", undefined, new Map())).toMatchObject({ outcome: "close", search_mode: "hybrid" });
    const partial = fuse(records, "noodles Berkeley", undefined, new Map());
    expect(partial.outcome).toBe("partial");
    expect(partial.results[0].conflicts[0]).toContain("berkeley");
  });

  it("names only the words a record really lacks, even when keyword search ranked it below its first 20", () => {
    const coffee: Fields = { item: "Bean Bar", recommender: "Leo", location: "Palo Alto", category: "Coffee", reason: null };
    const many = Array.from({ length: 20 }, (_, i) => record(`leo-${String(i).padStart(2, "0")}`, coffee, "Leo: coffee in Palo Alto."));
    const maya = record("maya", { ...coffee, item: "Dockside Roasters", recommender: "Maya", location: "Boston" }, "Maya: coffee in Boston.");
    const found = fuse([...many, maya], "Maya coffee Palo Alto", undefined, new Map([["maya", 0.9], ...many.map(r => [r.id, 0.1] as [string, number])]));
    expect(found.results[0].record.id).toBe("maya");
    expect(found.results[0].match).toBe("partial");
    expect(found.results[0].matched_terms.sort()).toEqual(["coffee", "maya"]);
    expect(found.results[0].conflicts).toEqual(["Not found in this saved source: palo, alto"]);
    expect(found.results).toHaveLength(20);
  });

  it("gives every partial result a reason and no close result one", () => {
    const found = fuse(records, "Maya pasta New York", undefined, new Map([["noodles", far], ["pasta", near], ["cafe", 0.2]]));
    expect(found.results.length).toBeGreaterThan(1);
    for (const hit of found.results) expect(hit.conflicts.length > 0).toBe(hit.match === "partial");
    expect(found.outcome).toBe(found.results[0].match);
  });

  it("leaves a search made only of ignored words to keyword search", () => {
    expect(fuse(records, "the place", undefined, new Map([["noodles", 0.9]]))).toMatchObject({ results: [], search_mode: "keyword" });
  });
});
