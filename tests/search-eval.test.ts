import { describe, expect, it } from "vitest";
import set from "../evals/search/dev-set.json";
import secondBatch from "../evals/search/check-queries.json";
import thirdBatch from "../evals/search/check-queries-2.json";
import similarities from "../evals/search/similarities.json";
import { baselineFailures, evaluate, format, savedSearch, validateSet, type Baseline, type EvalQuery, type SavedSimilarities, type SearchFn } from "../evals/search/run";
import { rankRecords } from "../lib/search";
import type { SearchResponse } from "../lib/types";

const devSet = validateSet(set);
// Keyword baseline after the Alpha plural/tie fixes. These are development results, not final targets.
const baseline: Baseline = {
  answerable: 29, noAnswer: 4, partial: 6, total: 33, top1: 23, top3: 27,
  quality: 16, partialQuality: 2, falseAny: 3, falseClose: 0, wrongClose: 0,
};
const empty: SearchResponse = { outcome: "none", results: [], degraded: false, search_mode: "keyword" };
const query = (id: string) => devSet.queries.find(q => q.id === id)!;
const one = (id: string) => ({ ...devSet, queries: [query(id)] });
const gold: SearchFn = (records, input) => {
  const q = devSet.queries.find(q => q.query === input)!;
  return q.expectedOutcome === "none" ? empty : {
    ...empty, outcome: q.expectedOutcome,
    results: [{ record: records.find(r => r.id === q.expected[0])!, match: q.expectedOutcome, matched_terms: ["fixture"], conflicts: q.requiredConflicts }],
  };
};

describe("search evaluation set", () => {
  it("keeps fixed denominators and coverage of each query type", () => {
    expect(devSet.records.map(r => r.id)).toEqual(Array.from({ length: 20 }, (_, i) => `r${String(i + 1).padStart(2, "0")}`));
    expect(devSet.queries.map(q => q.id)).toEqual(Array.from({ length: 33 }, (_, i) => `q${String(i + 1).padStart(2, "0")}`));
    expect(Object.fromEntries(["exact", "paraphrase", "mistaken", "no-answer"].map(kind => [kind, devSet.queries.filter(q => q.kind === kind).length])))
      .toEqual({ exact: 6, paraphrase: 17, mistaken: 6, "no-answer": 4 });
    expect(devSet.queries.filter(q => q.expectedOutcome === "none").map(q => q.id)).toEqual(["q17", "q18", "q19", "q20"]);
  });

  it("keeps unsupported opening times and campus proximity out of close-match gold", () => {
    expect(query("q27")).toMatchObject({ query: "a bakery that only opens on Sunday", expected: ["r06"], expectedOutcome: "partial", requiredConflicts: ["opens"] });
    expect(devSet.records.find(r => r.id === "r06")!.note).toContain("bakes a country loaf on Sundays only");
    expect(query("q31")).toMatchObject({ query: "coffee near campus", expected: ["r03", "r04"], expectedOutcome: "partial", requiredConflicts: ["campus"] });
    for (const id of query("q31").expected) expect(devSet.records.find(r => r.id === id)!.note).not.toMatch(/campus/i);
    expect(query("q16")).toMatchObject({ expected: ["r09"], expectedOutcome: "partial", requiredConflicts: ["palo", "alto"] });
    expect(["q21", "q32", "q33"].map(id => query(id).expected)).toEqual([["r11"], ["r01"], ["r07", "r13"]]);
  });

  it.each([
    { ...devSet, queries: [] },
    { ...devSet, records: [...devSet.records, devSet.records[0]] },
    { ...devSet, queries: [...devSet.queries, devSet.queries[0]] },
    { ...one("q01"), queries: [{ ...query("q01"), expected: ["unknown"] }] },
    { ...one("q01"), queries: [{ ...query("q01"), expected: ["r01", "r01"] }] },
    { ...one("q01"), queries: [{ ...query("q01"), expectedOutcome: "none" }] },
    { ...one("q16"), queries: [{ ...query("q16"), requiredConflicts: [] }] },
    { ...one("q17"), queries: [{ ...query("q17"), expected: ["r01"] }] },
    { ...one("q01"), queries: [{ ...query("q01"), expectedOutcome: undefined }] },
  ])("rejects invalid gold labels %#", input => {
    expect(() => evaluate(input)).toThrow();
  });

  it("keyword search does not regress below the measured rates", () => {
    expect(baselineFailures(evaluate(devSet), baseline)).toEqual([]);
  });

  it("does not depend on input record order", () => {
    expect(evaluate({ ...devSet, records: [...devSet.records].reverse() })).toEqual(evaluate(devSet));
  });

  it("rejects an unchanged hit count after adding 100 failed queries", () => {
    const extra: EvalQuery[] = Array.from({ length: 100 }, (_, i) => ({ ...query("q01"), id: `extra${i}`, query: `unmatched ${i}` }));
    const summary = evaluate({ ...devSet, queries: [...devSet.queries, ...extra] }, (records, input) => input.startsWith("unmatched") ? empty : rankRecords(records, input));
    expect(summary.top1).toBe(baseline.top1);
    expect(baselineFailures(summary, baseline)).toEqual(expect.arrayContaining(["answerable count changed", "query count changed", "top-1 rate regressed", "top-3 rate regressed", "quality rate regressed"]));
  });
});

// Hybrid search needs the provider, which unit tests never call. These use cosine scores measured once with the real
// model and saved in evals/search/similarities.json, so a change to the combining rule shows up here.
describe("hybrid search on measured similarities", () => {
  const hybrid = savedSearch(similarities as SavedSimilarities);
  const batch = (queries: unknown) => evaluate({ ...devSet, queries }, hybrid);

  it.each(["q27", "q31"])("keeps the unsupported detail in %s partial with measured similarities", id => {
    const result = evaluate({ ...devSet, queries: [query(id)] }, hybrid);
    expect(result).toMatchObject({ quality: 1, wrongClose: 0 });
  });

  it("has a saved score for every query and record", () => {
    for (const q of [...devSet.queries, ...secondBatch.queries, ...thirdBatch.queries]) expect(Object.keys(similarities.scores[q.query as keyof typeof similarities.scores] ?? {}).sort()).toEqual(devSet.records.map(r => r.id));
  });

  it("replays conservative labels on the first 33 development queries", () => {
    expect(evaluate(devSet, hybrid)).toMatchObject({ top1: 29, top3: 29, quality: 22, partialQuality: 5, falseAny: 0, falseClose: 0, wrongClose: 0, errors: 0 });
  });

  it("replays conservative labels on the second development batch", () => {
    expect(batch(secondBatch.queries)).toMatchObject({ answerable: 19, top1: 19, top3: 19, quality: 13, falseAny: 0, wrongClose: 0, errors: 0 });
  });

  it("replays conservative labels on the third development batch", () => {
    expect(batch(thirdBatch.queries)).toMatchObject({ answerable: 16, top1: 15, top3: 15, quality: 13, falseAny: 1, wrongClose: 0, errors: 0 });
  });

  it("beats keyword search on every batch", () => {
    for (const queries of [devSet.queries, secondBatch.queries, thirdBatch.queries]) {
      const words = evaluate({ ...devSet, queries }), both = evaluate({ ...devSet, queries }, hybrid);
      expect(both.quality).toBeGreaterThan(words.quality);
      expect(both.falseAny).toBeLessThan(words.falseAny);
      expect(both.top1).toBeGreaterThan(words.top1);
    }
  });
});

describe("evaluation scoring", () => {
  it("recognizes correct IDs, outcomes and conflict warnings together", () => {
    const summary = evaluate(devSet, gold);
    expect(summary).toMatchObject({ top1: 29, top3: 29, quality: 33, partialQuality: 6, falseAny: 0, falseClose: 0, wrongClose: 0, errors: 0 });
  });

  it("separates a top-3 retrieval hit from a correct first answer", () => {
    const summary = evaluate(one("q01"), (records, input) => {
      const response = gold(records, input);
      return { ...response, results: [{ ...response.results[0], record: records[1] }, ...response.results] };
    });
    expect(summary).toMatchObject({ top1: 0, top3: 1, quality: 0, errors: 0 });
  });

  it("does not credit a close answer for a mistaken-memory partial case", () => {
    const summary = evaluate(one("q16"), (records, input) => {
      const response = gold(records, input);
      return { ...response, outcome: "close", results: response.results.map(hit => ({ ...hit, match: "close", conflicts: [] })) };
    });
    expect(summary).toMatchObject({ top1: 1, top3: 1, quality: 0, partialQuality: 0, wrongClose: 1, errors: 0 });
  });

  it("rejects a confident extra result even when the first partial result is correct", () => {
    const summary = evaluate(one("q31"), (records, input) => {
      const response = gold(records, input);
      response.results.push({ ...response.results[0], record: records.find(r => r.id === "r04")!, match: "close", conflicts: [] });
      return response;
    });
    expect(summary).toMatchObject({ top1: 1, top3: 1, quality: 0, wrongClose: 1, errors: 0 });
  });

  it("checks the required conflict terms, not just a generic partial warning", () => {
    const summary = evaluate(one("q31"), (records, input) => {
      const response = gold(records, input);
      return { ...response, results: response.results.map(hit => ({ ...hit, conflicts: ["some information was missing"], matched_terms: ["campus"] })) };
    });
    expect(summary.results[0]).toMatchObject({ top1: true, outcomeCorrect: true, conflictsCorrect: false, quality: false });
  });

  it("counts partial false matches as well as confident ones on strict no-answer queries", () => {
    const partial = evaluate(one("q17"), records => ({ ...empty, outcome: "partial", results: [{ record: records[0], match: "partial", matched_terms: ["palo"], conflicts: ["sushi"] }] }));
    const close = evaluate(one("q17"), records => ({ ...empty, outcome: "close", results: [{ record: records[0], match: "close", matched_terms: ["sushi"], conflicts: [] }] }));
    expect(partial).toMatchObject({ falseAny: 1, falseClose: 0, quality: 0 });
    expect(close).toMatchObject({ falseAny: 1, falseClose: 1, quality: 0 });
    expect(format(partial)).toContain("Strict no-answer: false any 1/1, false close 0/1");
  });

  it.each([
    null, {}, { error: { code: "rate_limit_exceeded" } },
    { ...empty, outcome: "close" }, { ...empty, outcome: "unavailable" }, { ...empty, degraded: true },
    { ...empty, results: null },
  ])("fails closed on invalid or unavailable responses %#", response => {
    const summary = evaluate(devSet, (() => response) as SearchFn);
    expect(summary).toMatchObject({ answerable: 29, noAnswer: 4, errors: 33, top1: 0, top3: 0, quality: 0 });
    expect(baselineFailures(summary, baseline)).toContain("search errors");
  });

  it("keeps thrown search failures in the denominator", () => {
    const summary = evaluate(devSet, () => { throw new Error("429 rate limit"); });
    expect(summary.errors).toBe(33);
    expect(summary.quality).toBe(0);
    expect(summary.results).toHaveLength(33);
  });

  it.each(["unknown-id", "duplicate-id", "outcome-mismatch", "missing-conflict", "close-with-conflict"])("rejects malformed hit lists: %s", kind => {
    const summary = evaluate(one("q16"), (records, input) => {
      const response = gold(records, input);
      if (kind === "unknown-id") response.results[0].record = { ...response.results[0].record, id: "made-up" };
      if (kind === "duplicate-id") response.results.push(response.results[0]);
      if (kind === "outcome-mismatch") response.outcome = "none";
      if (kind === "missing-conflict") response.results[0].conflicts = [];
      if (kind === "close-with-conflict") { response.outcome = "close"; response.results[0].match = "close"; }
      return response;
    });
    expect(summary).toMatchObject({ errors: 1, top1: 0, top3: 0, quality: 0 });
  });
});
