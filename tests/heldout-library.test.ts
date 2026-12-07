import { describe, expect, it } from "vitest";
import run from "../evals/extraction/results/2026-12-04-dev-labels2-claude-opus-5-5-responses.json";
import study from "../evals/search/dev-set.json";
import { libraryFromRun } from "../evals/acceptance/build-library";
import { evaluate, format, replaceQueries, toRecommendation, validateSet } from "../evals/search/run";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Checked against a real saved run: the 4 December development responses.
describe("building a search library from a saved extraction run", () => {
  const built = libraryFromRun(run as never);
  const byId = (id: string) => built.records.find(record => record.id === id);

  it("keeps a source with one positive candidate, using the model's own values", () => {
    expect(byId("r01")).toEqual({ id: "r01", item: "Juniper Noodles", recommender: "Maya", location: "Palo Alto", category: null, reason: "The hand-pulled noodles are so good, perfect for a quick dinner after class.", note: expect.stringContaining("Maya: Try Juniper Noodles") });
  });

  it("gives a screenshot no note, so only its extracted details are searched", () => {
    expect(byId("i01")).toMatchObject({ item: "Juniper Noodles", note: null });
    const record = toRecommendation(byId("i01")!);
    expect(record.source).toMatchObject({ kind: "image", original_note: null });
    expect(record.status).toBe("ready");
  });

  it("skips what the app would send to review: several candidates, a warning, or nothing found", () => {
    const skipped = Object.fromEntries(built.skipped.map(source => [source.id, source.reason]));
    expect(skipped.i03).toBe("2 candidate(s) waiting for review");
    expect(skipped.x07).toBe("no recommendation found");
    expect(byId("i03")).toBeUndefined();
    expect(built.records.length + built.skipped.length).toBe(40);
  });

  it("produces a library the search scorer accepts, alone or with distractor records", () => {
    const queries = [{ id: "h1", kind: "exact", query: "Juniper Noodles", expected: ["r01", "i01"], expectedOutcome: "close", requiredConflicts: [] }];
    expect(evaluate({ description: "test", ...built, queries }).top1).toBe(1);
    const extra = validateSet(study).records.map(record => ({ ...record, id: `dev-${record.id}` }));
    const both = libraryFromRun(run as never, extra);
    expect(both.records).toHaveLength(built.records.length + extra.length);
    expect(() => libraryFromRun(run as never, [{ ...extra[0], id: "r01" }])).toThrow("both libraries");
  });

  it("retains queries whose source failed extraction in the answerable denominator", () => {
    const queries = [{ id: "h1", kind: "exact", query: "unknown recommendation", expected: [built.skipped[0].id], expectedOutcome: "close", requiredConflicts: [] }];
    expect(evaluate({ description: "test", ...built, queries })).toMatchObject({ answerable: 1, top3: 0, quality: 0, errors: 0, skippedSources: built.skipped.length });
    expect(() => evaluate({ description: "test", ...built, queries: [{ ...queries[0], expected: ["not-a-source"] }] })).toThrow("invalid gold IDs");
  });

  it("does not count incomplete empty results as successful no-answer responses", () => {
    const queries = [{ id: "none", kind: "no-answer", query: "no such recommendation", expected: [], expectedOutcome: "none", requiredConflicts: [] }];
    const summary = evaluate({ description: "test", ...built, queries }, () => ({ outcome: "none", degraded: false, search_mode: "keyword", results: [] }));
    expect(summary).toMatchObject({ noAnswer: 1, falseAny: 0, quality: 0 });
    expect(summary.results[0]).toMatchObject({ incomplete: true, outcomeCorrect: false, quality: false });
    expect(format(summary)).toContain("no full-response or successful no-answer credit");
  });

  it("scores all queries even when no source was accepted", () => {
    const allFailed = { ...run, summary: { results: run.summary.results.map(result => ({ id: result.id, error: true })) } };
    const queries = [{ id: "h1", kind: "exact", query: "Juniper Noodles", expected: ["r01"], expectedOutcome: "close", requiredConflicts: [] }];
    const emptyLibrary = libraryFromRun(allFailed);
    expect(emptyLibrary.records).toEqual([]);
    expect(evaluate({ description: "test", ...emptyLibrary, queries })).toMatchObject({ answerable: 1, top1: 0, top3: 0, quality: 0, skippedSources: 40 });
  });

  it("reserves skipped IDs and rejects duplicate distractors", () => {
    const record = built.records[0];
    expect(() => libraryFromRun(run as never, [{ ...record, id: built.skipped[0].id }])).toThrow("both libraries");
    expect(() => libraryFromRun(run as never, [{ ...record, id: "extra" }, { ...record, id: "extra" }])).toThrow("duplicated");
    const queries = [{ id: "h1", kind: "exact", query: "Juniper Noodles", expected: ["r01"], expectedOutcome: "close", requiredConflicts: [] }];
    expect(() => validateSet({ description: "test", ...built, skipped: [...built.skipped, { id: "r01", reason: "collision" }], queries })).toThrow("overlapping");
  });

  it("accounts for missing results and rejects duplicate or foreign result/source IDs", () => {
    const missing = { ...run, summary: { results: run.summary.results.slice(1) } };
    expect(libraryFromRun(missing as never).skipped).toContainEqual({ id: run.summary.results[0].id, reason: "no extraction result was saved" });
    expect(() => libraryFromRun({ ...run, summary: { results: [...run.summary.results, run.summary.results[0]] } } as never)).toThrow("duplicate extraction");
    expect(() => libraryFromRun({ ...run, summary: { results: [{ id: "foreign", error: true }] } })).toThrow("Unknown");
    expect(() => libraryFromRun({ ...run, dataset: { sources: [...run.dataset.sources, run.dataset.sources[0]] } } as never)).toThrow("Duplicate or empty source");
  });

  it("keeps skipped IDs in the CLI artifact that is passed to the scorer", () => {
    const dir = mkdtempSync(join(tmpdir(), "pipkeep-heldout-"));
    try {
      const input = join(dir, "run.json");
      writeFileSync(input, JSON.stringify(run));
      const result = spawnSync(process.execPath, ["--import", "tsx", "evals/acceptance/build-library.ts", input], { encoding: "utf8" });
      expect(result.status, result.stderr).toBe(0);
      const artifact = JSON.parse(result.stdout);
      expect(artifact.skipped).toEqual(built.skipped);
      expect(artifact.records).toEqual(built.records);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("does not let a query file replace the frozen library with reference records", () => {
    const library = { description: "frozen", ...built };
    const queries = [{ id: "h1", kind: "exact", query: "Juniper Noodles", expected: ["r01"], expectedOutcome: "close", requiredConflicts: [] }];
    expect(replaceQueries(library, { description: "new queries", queries })).toMatchObject({ ...built, queries });
    expect(() => replaceQueries(library, { queries, records: study.records, skipped: [] })).toThrow();
  });
});
