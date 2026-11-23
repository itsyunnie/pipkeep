import { describe, expect, it } from "vitest";
import devSet from "../evals/extraction/dev-set.json";
import searchSet from "../evals/search/dev-set.json";
import { evaluate, format, targetFailures, validateSet, type ExtractFn, type Output } from "../evals/extraction/run";
import { emptyFields, type Fields } from "../lib/types";

const candidate = (fields: Partial<Fields>, positive = true): Output["candidates"][number] => ({ fields: { ...emptyFields(), ...fields }, positive, evidence: "quote" });
const note = "Maya: Try Juniper Noodles in Palo Alto! The hand-pulled noodles are so good.";
const gold = {
  positive: true,
  fields: {
    item: { accept: ["Juniper Noodles"] }, recommender: { accept: ["Maya"] }, location: { accept: ["Palo Alto"] },
    category: { accept: ["Restaurant", "Noodle shop"], optional: true }, reason: { mentions: ["hand-pulled noodles"] },
  },
};
const one = (expected: unknown[] = [gold]) => ({ description: "test", sources: [{ id: "s1", kind: "clear", note, expected }] });
const right = { item: "Juniper Noodles", recommender: "Maya", location: "Palo Alto", reason: "The hand-pulled noodles are so good." };
const returns = (...candidates: Output["candidates"]): ExtractFn => () => ({ candidates });

describe("extraction scoring", () => {
  it("credits every supported field when the output agrees with the labels", async () => {
    const summary = await evaluate(one(), returns(candidate(right)));
    expect(summary).toMatchObject({ sources: 1, errors: 0, reference: 4, correct: 4, populated: 4, unsupported: 0, fullyCorrect: 1 });
    expect(targetFailures(summary)).toEqual([]);
  });

  it("ignores case, accents and punctuation, and accepts a listed alias", async () => {
    const summary = await evaluate(one(), returns(candidate({ ...right, item: "juniper  noodles!", category: "noodle shop" })));
    expect(summary).toMatchObject({ reference: 4, correct: 4, populated: 5, unsupported: 0, fullyCorrect: 1 });
  });

  it("counts an omitted supported field as wrong, not as unsupported", async () => {
    const summary = await evaluate(one(), returns(candidate({ ...right, location: null })));
    expect(summary).toMatchObject({ reference: 4, correct: 3, populated: 3, unsupported: 0, fullyCorrect: 0 });
    expect(summary.byField.location).toEqual({ reference: 1, correct: 0, populated: 0, unsupported: 0 });
  });

  it("counts a wrong value as both not correct and unsupported", async () => {
    const summary = await evaluate(one(), returns(candidate({ ...right, recommender: "Leo" })));
    expect(summary).toMatchObject({ reference: 4, correct: 3, populated: 4, unsupported: 1, fullyCorrect: 0 });
  });

  it("counts a value the source does not support as unsupported", async () => {
    const unknownSender = { ...gold, fields: { ...gold.fields, recommender: null } };
    const summary = await evaluate(one([unknownSender]), returns(candidate(right)));
    expect(summary).toMatchObject({ reference: 3, correct: 3, populated: 4, unsupported: 1, fullyCorrect: 0 });
  });

  it("lets an optional field stay empty, but still checks it when filled in", async () => {
    const wrong = await evaluate(one(), returns(candidate({ ...right, category: "Bakery" })));
    expect(wrong).toMatchObject({ reference: 4, correct: 4, populated: 5, unsupported: 1, fullyCorrect: 0 });
  });

  it("requires every labelled key phrase in a free-text reason", async () => {
    const summary = await evaluate(one(), returns(candidate({ ...right, reason: "Good food." })));
    expect(summary.byField.reason).toEqual({ reference: 1, correct: 0, populated: 1, unsupported: 1 });
  });

  it("pairs several recommendations by place name, whatever their order", async () => {
    const second = { positive: true, fields: { item: { accept: ["Café Lune"] }, recommender: { accept: ["Maya"] }, location: null, category: null, reason: null } };
    const set = one([gold, second]);
    const both = await evaluate(set, returns(candidate({ item: "Cafe Lune", recommender: "Maya" }), candidate(right)));
    expect(both).toMatchObject({ reference: 6, correct: 6, unsupported: 0, extraCandidates: 0, missedPositive: 0, fullyCorrect: 1 });
    const onlyOne = await evaluate(set, returns(candidate(right)));
    expect(onlyOne).toMatchObject({ reference: 6, correct: 4, positives: 2, missedPositive: 1, fullyCorrect: 0 });
    const extra = await evaluate(one(), returns(candidate(right), candidate({ item: "Made Up Place", location: "Nowhere" })));
    expect(extra).toMatchObject({ reference: 4, correct: 4, populated: 6, unsupported: 2, extraCandidates: 1, fullyCorrect: 0 });
  });

  it("flags a negative recommendation that the model marked as positive", async () => {
    const set = one([{ ...gold, positive: false }]);
    expect(await evaluate(set, returns(candidate(right, true)))).toMatchObject({ negatives: 1, wronglyPositive: 1, fullyCorrect: 0 });
    expect(await evaluate(set, returns(candidate(right, false)))).toMatchObject({ negatives: 1, wronglyPositive: 0, fullyCorrect: 1 });
    expect(await evaluate(one(), returns(candidate(right, false)))).toMatchObject({ positives: 1, missedPositive: 1, fullyCorrect: 0 });
  });

  it("expects nothing from a source with no recommendation", async () => {
    expect(await evaluate(one([]), returns())).toMatchObject({ reference: 0, populated: 0, extraCandidates: 0, fullyCorrect: 1 });
    expect(await evaluate(one([]), returns(candidate(right)))).toMatchObject({ populated: 4, unsupported: 4, extraCandidates: 1, fullyCorrect: 0 });
  });

  it("cannot pass by extracting nothing", async () => {
    const summary = await evaluate(one(), returns());
    expect(summary).toMatchObject({ reference: 4, correct: 0, populated: 0, unsupported: 0 });
    expect(targetFailures(summary)).toEqual(["supported fields below 90%", "nothing was extracted"]);
  });

  it("keeps failed and malformed responses in the denominator", async () => {
    const thrown = await evaluate(one(), () => { throw new Error("429 rate limit"); });
    expect(thrown).toMatchObject({ errors: 1, reference: 4, correct: 0, positives: 1, missedPositive: 1, fullyCorrect: 0 });
    expect(targetFailures(thrown)).toContain("failed requests");
    for (const bad of [null, {}, { candidates: [{ fields: { item: "x" }, positive: true }] }, { candidates: "none" }]) {
      expect(await evaluate(one(), (() => bad) as unknown as ExtractFn)).toMatchObject({ errors: 1, correct: 0 });
    }
  });

  it("reports the two spec rates and each source's result", async () => {
    const text = format(await evaluate(one(), returns(candidate({ ...right, recommender: "Leo" }))));
    expect(text).toContain("Supported fields correct: 3/4 (75.0%)");
    expect(text).toContain("Unsupported among filled-in fields: 1/4 (25.0%)");
    expect(text).toMatch(/s1\s+clear\s+FAIL/);
  });

  it.each([
    { description: "x", sources: [] },
    { ...one(), sources: [...one().sources, ...one().sources] },
    one([{ ...gold, fields: { ...gold.fields, item: null } }]),
    one([{ ...gold, fields: { ...gold.fields, item: { accept: ["Juniper Noodles"], optional: true } } }]),
    one([{ ...gold, fields: { ...gold.fields, location: { accept: [] } } }]),
    one([gold, gold]),
    one([{ positive: true, fields: { item: { accept: ["Only item"] } } }]),
  ])("rejects invalid labels %#", async input => {
    await expect(evaluate(input, returns())).rejects.toThrow();
  });
});

describe("extraction development set", () => {
  const set = validateSet(devSet);
  const perfect: ExtractFn = source => {
    const labelled = set.sources.find(s => s.note === source.note)!;
    return { candidates: labelled.expected.map(c => candidate(Object.fromEntries(Object.entries(c.fields).map(([key, label]) => [key, !label ? null : "accept" in label ? label.accept[0] : label.mentions.join("; ")])), c.positive)) };
  };

  it("reuses the 20 search sources word for word and adds 10 harder ones", () => {
    const shared = set.sources.filter(s => s.id.startsWith("r"));
    expect(shared.map(s => [s.id, s.note])).toEqual(searchSet.records.map(r => [r.id, r.note]));
    expect(set.sources.filter(s => s.id.startsWith("x")).map(s => s.id)).toEqual(Array.from({ length: 10 }, (_, i) => `x${String(i + 1).padStart(2, "0")}`));
    expect(set.sources).toHaveLength(30);
  });

  it("covers missing, negative, unclear, multiple, empty, injected and non-English sources", () => {
    const count = (kind: string) => set.sources.filter(s => s.kind === kind).length;
    expect(Object.fromEntries(["clear", "missing", "negative", "ambiguous", "multiple", "none", "injection", "language"].map(kind => [kind, count(kind)])))
      .toEqual({ clear: 20, missing: 2, negative: 1, ambiguous: 1, multiple: 2, none: 2, injection: 1, language: 1 });
  });

  it("is fully satisfiable: answers taken from the labels score 100%", async () => {
    const summary = await evaluate(set, perfect);
    expect(summary.correct).toBe(summary.reference);
    expect(summary).toMatchObject({ errors: 0, unsupported: 0, wronglyPositive: 0, missedPositive: 0, extraCandidates: 0, fullyCorrect: 30 });
    expect(targetFailures(summary)).toEqual([]);
  });

  it("only labels text that appears in the source", () => {
    const flat = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
    for (const source of set.sources) for (const c of source.expected) for (const [key, label] of Object.entries(c.fields)) {
      if (!label || key === "category") continue;
      const terms = "accept" in label ? [label.accept[0]] : label.mentions;
      for (const term of terms) expect(flat(source.note), `${source.id} ${key}`).toContain(flat(term));
    }
  });
});
