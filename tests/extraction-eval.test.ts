import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import devSet from "../evals/extraction/dev-set.json";
import searchSet from "../evals/search/dev-set.json";
import { evaluate, evaluateFile, format, targetFailures, validateSet, type ExtractFn, type Output } from "../evals/extraction/run";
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

  describe("screenshots", () => {
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4//8/AAX+Av5Y8msOAAAAAElFTkSuQmCC", "base64");
    const chat = { title: "Maya", messages: [{ from: "Maya", lines: ["Try Juniper Noodles in Palo Alto!", "The hand-pulled noodles are so good."] }] };
    const shot = (extra: object = {}) => ({ description: "test", sources: [{ id: "i1", kind: "clear", image: "screenshots/shot.png", chat, expected: [gold], ...extra }] });
    const withFile = async <T,>(run: (dir: string) => Promise<T>) => {
      const dir = mkdtempSync(join(tmpdir(), "pipkeep-eval-"));
      mkdirSync(join(dir, "screenshots"));
      writeFileSync(join(dir, "screenshots/shot.png"), png);
      try { return await run(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
    };

    it("reads a dataset's screenshots from that dataset's own folder", async () => {
      // Two datasets whose screenshots share a file name but not their contents.
      const other = Buffer.concat([png, Buffer.from("another picture")]);
      const seen: Buffer[] = [];
      const record: ExtractFn = source => { seen.push(source.image!.data); return { candidates: [candidate(right)] }; };
      const dataset = (dir: string) => { writeFileSync(join(dir, "set.json"), JSON.stringify(shot())); return join(dir, "set.json"); };
      await withFile(async first => withFile(async second => {
        writeFileSync(join(second, "screenshots/shot.png"), other);
        await evaluateFile(dataset(first), record);
        const { dataset: text, summary } = await evaluateFile(dataset(second), record);
        expect(JSON.parse(text)).toEqual(shot());
        expect(summary.errors).toBe(0);
      }));
      expect(seen.map(bytes => bytes.equals(png))).toEqual([true, false]);
      expect(seen[1].equals(other)).toBe(true);
    });

    it("sends the image bytes, and never the text it was drawn from", async () => {
      const seen: unknown[] = [];
      const summary = await withFile(dir => evaluate(shot(), source => { seen.push(source); return { candidates: [candidate(right)] }; }, { dir }));
      expect(seen).toEqual([{ id: "i1", note: null, image: { data: png, mimeType: "image/png" } }]);
      expect(summary).toMatchObject({ reference: 4, correct: 4, fullyCorrect: 1 });
    });

    it("reports notes and screenshots separately", async () => {
      const mixed = { description: "test", sources: [...one().sources, ...shot().sources] };
      const summary = await withFile(dir => evaluate(mixed, source => ({ candidates: source.image ? [] : [candidate(right)] }), { dir }));
      expect(summary.byModality.note).toEqual({ sources: 1, reference: 4, correct: 4, populated: 4, unsupported: 0 });
      expect(summary.byModality.image).toEqual({ sources: 1, reference: 4, correct: 0, populated: 0, unsupported: 0 });
      expect(format(summary)).toContain("Notes (1): correct 4/4 (100.0%)");
      expect(format(summary)).toContain("Screenshots (1): correct 0/4 (0.0%)");
    });

    it("treats a missing screenshot file as a broken data set, not a model failure", async () => {
      await expect(evaluate(shot(), returns(candidate(right)), { dir: tmpdir() })).rejects.toThrow();
    });

    it("scores a real screenshot, which has no drawn chat, and sends a JPG as a JPG", async () => {
      const seen: unknown[] = [];
      const real = { description: "test", sources: [
        { id: "p1", kind: "clear", image: "screenshots/shot.png", expected: [gold] },
        { id: "p2", kind: "clear", image: "screenshots/photo.jpg", expected: [gold] },
      ] };
      const summary = await withFile(dir => {
        writeFileSync(join(dir, "screenshots/photo.jpg"), png);
        return evaluate(real, source => { seen.push(source.image?.mimeType); return { candidates: [candidate(right)] }; }, { dir });
      });
      expect(seen).toEqual(["image/png", "image/jpeg"]);
      expect(summary.byModality.image).toMatchObject({ sources: 2, correct: 8 });
    });

    it.each([
      shot({ note: "also a note" }),
      { description: "test", sources: [{ id: "n2", kind: "clear", note: "A note.", chat, expected: [gold] }] },
      shot({ image: "../outside.png" }),
      shot({ image: "screenshots/shot.gif" }),
      { description: "test", sources: [{ id: "n1", kind: "clear", expected: [gold] }] },
    ])("rejects a source that is not exactly one note or one screenshot %#", async input => {
      await expect(withFile(dir => evaluate(input, returns(), { dir }))).rejects.toThrow();
    });
  });

  it("adds up the tokens the model reported", async () => {
    const two = { description: "test", sources: [{ ...one().sources[0], id: "a" }, { ...one().sources[0], id: "b" }] };
    const summary = await evaluate(two, source => ({ candidates: [candidate(right)], ...(source.id === "a" ? { usage: { input_tokens: 1900, output_tokens: 240 } } : {}) }));
    expect(summary).toMatchObject({ inputTokens: 1900, outputTokens: 240 });
    expect(format(summary)).toContain("Tokens: 1900 in, 240 out");
  });

  it("retains structured responses and evidence for rescoring", async () => {
    const output = { candidates: [candidate(right)], transcript: note, usage: { input_tokens: 1900, output_tokens: 240 } };
    const summary = await evaluate(one(), () => output);
    const archived = JSON.parse(JSON.stringify(summary));
    expect(archived.results[0].output).toEqual(output);
    const rescored = await evaluate(one(), () => archived.results[0].output);
    expect(rescored).toMatchObject({ correct: summary.correct, reference: summary.reference, unsupported: summary.unsupported });
    expect((await evaluate(one(), () => { throw new Error("unavailable"); })).results[0].output).toBeNull();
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
    const labelled = set.sources.find(s => s.id === source.id)!;
    return { candidates: labelled.expected.map(c => candidate(Object.fromEntries(Object.entries(c.fields).map(([key, label]) => [key, !label ? null : "accept" in label ? label.accept[0] : label.mentions.join("; ")])), c.positive)) };
  };

  const dir = resolve(process.cwd(), "evals/extraction");
  const numbered = (prefix: string) => Array.from({ length: 10 }, (_, i) => `${prefix}${String(i + 1).padStart(2, "0")}`);
  // What a reader can see in a source: the note, or everything drawn in the screenshot.
  const visibleText = (s: typeof set.sources[number]) => s.note ?? [s.chat!.title, ...s.chat!.messages.flatMap(m => [m.from ?? "", m.time ?? "", ...(m.lines ?? [])])].join(" ");

  it("reuses the 20 search sources word for word, adds 10 harder notes and 10 screenshots", () => {
    const shared = set.sources.filter(s => s.id.startsWith("r"));
    expect(shared.map(s => [s.id, s.note])).toEqual(searchSet.records.map(r => [r.id, r.note]));
    expect(set.sources.filter(s => s.id.startsWith("x")).map(s => s.id)).toEqual(numbered("x"));
    expect(set.sources.filter(s => s.image).map(s => s.id)).toEqual(numbered("i"));
    expect(set.sources).toHaveLength(40);
  });

  it("ships every screenshot as a real PNG next to the set", () => {
    for (const s of set.sources.filter(s => s.image)) {
      expect(s.image).toBe(`screenshots/${s.id}.png`);
      expect(readFileSync(join(dir, s.image!)).subarray(1, 4).toString(), s.id).toBe("PNG");
    }
  });

  it("covers missing, negative, unclear, multiple, empty, injected and non-English sources", () => {
    const count = (kind: string) => set.sources.filter(s => s.kind === kind).length;
    expect(Object.fromEntries(["clear", "missing", "negative", "ambiguous", "multiple", "none", "injection", "language"].map(kind => [kind, count(kind)])))
      .toEqual({ clear: 22, missing: 3, negative: 2, ambiguous: 2, multiple: 4, none: 3, injection: 2, language: 2 });
  });

  it("is fully satisfiable: answers taken from the labels score 100%", async () => {
    const summary = await evaluate(set, perfect, { dir });
    expect(summary.correct).toBe(summary.reference);
    expect(summary).toMatchObject({ errors: 0, unsupported: 0, wronglyPositive: 0, missedPositive: 0, extraCandidates: 0, fullyCorrect: 40 });
    expect(summary.byModality.note.sources + summary.byModality.image.sources).toBe(40);
    expect(summary.byModality.image.sources).toBe(10);
    expect(targetFailures(summary)).toEqual([]);
  });

  it("cannot meet the accuracy target by omitting every category", async () => {
    const summary = await evaluate(set, async source => {
      const output = await perfect(source);
      return { candidates: output.candidates.map(c => ({ ...c, fields: { ...c.fields, category: null } })) };
    }, { dir });
    expect(summary.byField.category).toMatchObject({ reference: 17, correct: 0 });
    expect(summary.fullyCorrect).toBeLessThan(40);
    expect(targetFailures(summary)).toContain("supported fields below 90%");
  });

  it.each(["Italian", "Pasta", "Restaurant"])("does not infer %s from Nonna Lucia's pasta", async category => {
    const source = set.sources.find(s => s.id === "r11")!;
    const output = await perfect({ id: source.id, note: source.note! });
    output.candidates[0].fields.category = category;
    const summary = await evaluate({ description: "category check", sources: [source] }, () => output);
    expect(summary.byField.category).toMatchObject({ reference: 0, populated: 1, unsupported: 1 });
    expect(summary.fullyCorrect).toBe(0);
  });

  it("only labels text that appears in the source", () => {
    const flat = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
    for (const source of set.sources) for (const c of source.expected) for (const [key, label] of Object.entries(c.fields)) {
      if (!label || key === "category") continue;
      const terms = "accept" in label ? [label.accept[0]] : label.mentions;
      for (const term of terms) expect(flat(visibleText(source)), `${source.id} ${key}`).toContain(flat(term));
    }
  });
});
