import { describe, expect, it } from "vitest";
import run from "../evals/extraction/results/2026-12-04-dev-labels2-claude-opus-5-5-responses.json";
import study from "../evals/search/dev-set.json";
import { libraryFromRun } from "../evals/acceptance/build-library";
import { evaluate, toRecommendation, validateSet } from "../evals/search/run";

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
    expect(evaluate({ description: "test", records: built.records, queries }).top1).toBe(1);
    const extra = validateSet(study).records.map(record => ({ ...record, id: `dev-${record.id}` }));
    const both = libraryFromRun(run as never, extra);
    expect(both.records).toHaveLength(built.records.length + extra.length);
    expect(() => libraryFromRun(run as never, [{ ...extra[0], id: "r01" }])).toThrow("both libraries");
  });
});
