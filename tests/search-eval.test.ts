import { describe, expect, it } from "vitest";
import set from "../evals/search/dev-set.json";
import { evaluate, type EvalSet } from "../evals/search/run";

const devSet = set as EvalSet;

describe("search evaluation set", () => {
  it("is internally consistent", () => {
    const ids = new Set(devSet.records.map(r => r.id));
    expect(ids.size).toBe(devSet.records.length);
    for (const q of devSet.queries) for (const id of q.expected) expect(ids.has(id), `${q.id} expects unknown record ${id}`).toBe(true);
    expect(devSet.queries.filter(q => q.expected.length === 0).length).toBeGreaterThanOrEqual(5);
  });

  it("keyword search does not regress below the recorded baseline", () => {
    const s = evaluate(devSet);
    // Baseline measured on 3 Nov 2026 with exact whole-word matching: top-1 22/26, top-3 24/26, 0/7 false close matches.
    // Raise these floors when search improves; never lower them.
    expect(s.top3).toBeGreaterThanOrEqual(24);
    expect(s.top1).toBeGreaterThanOrEqual(22);
    expect(s.falseClose).toBe(0);
  });
});
