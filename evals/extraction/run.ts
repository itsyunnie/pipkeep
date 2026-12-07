// Scores an extraction function against labelled sources.
// Two rates come from the Technical Specification:
//   supported fields correct  = correct / fields the source supports (an omission is wrong)
//   unsupported among filled  = filled-in fields the labels do not support / all filled-in fields
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { z } from "zod";
import { normalize } from "../../lib/search";
import { FIELD_KEYS, type FieldKey } from "../../lib/types";

const text = z.string().trim().min(1);
// A short field is right when it equals one of the accepted spellings.
const accept = z.object({ accept: z.array(text).min(1), optional: z.boolean().optional() }).strict();
// A free-text field is right when it contains every key phrase.
const mentions = z.object({ mentions: z.array(text).min(1), optional: z.boolean().optional() }).strict();
// null: the source does not support this field, so any value is unsupported.
// optional: the source only hints at it, so leaving it empty is not an omission.
const label = z.union([z.null(), accept, mentions]);
const goldCandidate = z.object({
  positive: z.boolean(),
  fields: z.object({ item: accept, recommender: label, location: label, category: label, reason: label }).strict(),
}).strict();
// What a drawn screenshot shows. make-screenshots.mjs draws the PNG from this; the model only ever gets the image.
// A real screenshot has no `chat`.
const chatSchema = z.object({
  title: text, group: z.boolean().optional(), statusBar: z.boolean().optional(),
  messages: z.array(z.object({ from: text.optional(), lines: z.array(text).min(1).optional(), time: text.optional() }).strict()).min(1),
}).strict();
const sourceSchema = z.object({
  id: text,
  kind: z.enum(["clear", "missing", "negative", "ambiguous", "multiple", "none", "injection", "language"]),
  note: text.optional(), image: z.string().regex(/^screenshots\/[\w-]+\.(png|jpe?g)$/).optional(), chat: chatSchema.optional(),
  expected: z.array(goldCandidate), comment: text.optional(),
}).strict();
const setSchema = z.object({ description: text, sources: z.array(sourceSchema).min(1) }).strict().superRefine((set, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: "custom", message });
  if (new Set(set.sources.map(s => s.id)).size !== set.sources.length) fail("Duplicate source IDs");
  for (const s of set.sources) {
    if (!s.note === !s.image) fail(`${s.id}: a source is either one note or one screenshot`);
    if (s.chat && !s.image) fail(`${s.id}: only a screenshot can have a chat it was drawn from`);
    if (s.expected.some(c => c.fields.item.optional)) fail(`${s.id}: the place name cannot be optional`);
    // Candidates are paired by place name, so two labels in one source must not share a spelling.
    const names = s.expected.flatMap(c => [...new Set(c.fields.item.accept.map(normalize))]);
    if (new Set(names).size !== names.length) fail(`${s.id}: two expected candidates share a place name`);
  }
});
const nullable = z.string().nullable();
const outputSchema = z.object({
  candidates: z.array(z.object({
    fields: z.object({ item: nullable, recommender: nullable, location: nullable, category: nullable, reason: nullable }),
    positive: z.boolean(),
  })),
  usage: z.object({ input_tokens: z.number(), output_tokens: z.number() }).optional(),
});

export type EvalSource = z.infer<typeof sourceSchema>;
export type EvalSet = z.infer<typeof setSchema>;
export type Output = { candidates: { fields: Record<FieldKey, string | null>; positive: boolean; evidence?: string }[]; transcript?: string; usage?: { input_tokens: number; output_tokens: number } };
export type ExtractInput = { id: string; note: string | null; image?: { data: Buffer; mimeType: "image/png" | "image/jpeg" } };
export type ExtractFn = (source: ExtractInput) => Output | Promise<Output>;
type Modality = "note" | "image";
type Label = z.infer<typeof label>;
type Counts = { reference: number; correct: number; populated: number; unsupported: number };
export type SourceResult = Counts & {
  id: string; kind: EvalSource["kind"]; modality: Modality; expected: number; got: number; extraCandidates: number;
  positives: number; missedPositive: number; negatives: number; wronglyPositive: number;
  fullyCorrect: boolean; error: boolean; ms: number; problems: string[]; output: Output | null;
};
export type Summary = Counts & {
  sources: number; errors: number; fullyCorrect: number; extraCandidates: number;
  positives: number; missedPositive: number; negatives: number; wronglyPositive: number;
  medianMs: number; inputTokens: number; outputTokens: number;
  byField: Record<FieldKey, Counts>; byModality: Record<Modality, Counts & { sources: number }>; results: SourceResult[];
};
// Held-out acceptance targets from the Technical Specification.
export const TARGETS = { minCorrect: 0.9, maxUnsupported: 0.05 };

export function validateSet(set: unknown): EvalSet { return setSchema.parse(set); }

function matches(expected: NonNullable<Label>, value: string): boolean {
  const got = normalize(value);
  return "accept" in expected ? expected.accept.some(a => normalize(a) === got) : expected.mentions.every(m => got.includes(normalize(m)));
}
const zero = (): Counts => ({ reference: 0, correct: 0, populated: 0, unsupported: 0 });
const required = (l: Label) => !!l && !l.optional;

export async function evaluate(input: unknown, extract: ExtractFn, options: { dir?: string } = {}): Promise<Summary> {
  const set = validateSet(input);
  const dir = options.dir ?? resolve(process.cwd(), "evals/extraction");
  // Read every screenshot first: a missing file is a broken data set and must not be scored as a model failure.
  const inputs: ExtractInput[] = set.sources.map(s => s.image
    ? { id: s.id, note: null, image: { data: readFileSync(join(dir, s.image)), mimeType: s.image.endsWith(".png") ? "image/png" : "image/jpeg" } }
    : { id: s.id, note: s.note! });
  let inputTokens = 0, outputTokens = 0;
  const byField = Object.fromEntries(FIELD_KEYS.map(key => [key, zero()])) as Record<FieldKey, Counts>;
  const results: SourceResult[] = [];
  for (const [index, source] of set.sources.entries()) {
    const r: SourceResult = {
      id: source.id, kind: source.kind, modality: source.image ? "image" : "note", ...zero(), expected: source.expected.length, got: 0, extraCandidates: 0,
      positives: source.expected.filter(c => c.positive).length, missedPositive: 0,
      negatives: source.expected.filter(c => !c.positive).length, wronglyPositive: 0,
      fullyCorrect: false, error: false, ms: 0, problems: [], output: null,
    };
    const add = (key: FieldKey, name: keyof Counts) => { r[name]++; byField[key][name]++; };
    const started = performance.now();
    let candidates: Output["candidates"] | null = null;
    try {
      const raw = await extract(inputs[index]);
      const output = outputSchema.parse(raw);
      r.output = raw;
      candidates = output.candidates; inputTokens += output.usage?.input_tokens ?? 0; outputTokens += output.usage?.output_tokens ?? 0;
    }
    catch { r.error = true; r.problems.push("request failed or returned an invalid response"); }
    r.ms = Math.round(performance.now() - started);
    r.got = candidates?.length ?? 0;
    const unused = [...(candidates ?? [])];
    for (const gold of source.expected) {
      const at = unused.findIndex(c => c.fields.item !== null && matches(gold.fields.item, c.fields.item));
      const got = at < 0 ? null : unused.splice(at, 1)[0];
      if (!got) {
        // A failed request or a missed candidate leaves its supported fields in the denominator.
        for (const key of FIELD_KEYS) if (required(gold.fields[key])) add(key, "reference");
        if (gold.positive) r.missedPositive++;
        if (!r.error) r.problems.push(`missed ${gold.fields.item.accept[0]}`);
        continue;
      }
      for (const key of FIELD_KEYS) {
        const expected = gold.fields[key], value = got.fields[key]?.trim() || null;
        if (required(expected)) add(key, "reference");
        if (value === null) { if (required(expected)) r.problems.push(`${key} omitted`); continue; }
        add(key, "populated");
        if (expected && matches(expected, value)) { if (required(expected)) add(key, "correct"); }
        else { add(key, "unsupported"); r.problems.push(`${key} unsupported: "${value}"`); }
      }
      if (gold.positive && !got.positive) { r.missedPositive++; r.problems.push("positive marked for review"); }
      if (!gold.positive && got.positive) { r.wronglyPositive++; r.problems.push("not a clear recommendation, but marked positive"); }
    }
    // Anything left over was not in the source's labels at all.
    for (const extra of unused) {
      r.extraCandidates++; r.problems.push(`extra candidate: "${extra.fields.item ?? ""}"`);
      for (const key of FIELD_KEYS) if (extra.fields[key]?.trim()) { add(key, "populated"); add(key, "unsupported"); }
    }
    r.fullyCorrect = r.problems.length === 0;
    results.push(r);
  }
  const sum = (key: keyof SourceResult) => results.reduce((n, r) => n + Number(r[key]), 0);
  const times = results.map(r => r.ms).sort((a, b) => a - b);
  const modality = (m: Modality) => {
    const rows = results.filter(r => r.modality === m), total = (key: keyof Counts) => rows.reduce((n, r) => n + r[key], 0);
    return { sources: rows.length, reference: total("reference"), correct: total("correct"), populated: total("populated"), unsupported: total("unsupported") };
  };
  return {
    sources: results.length, errors: sum("error"), fullyCorrect: sum("fullyCorrect"), extraCandidates: sum("extraCandidates"),
    reference: sum("reference"), correct: sum("correct"), populated: sum("populated"), unsupported: sum("unsupported"),
    positives: sum("positives"), missedPositive: sum("missedPositive"), negatives: sum("negatives"), wronglyPositive: sum("wronglyPositive"),
    medianMs: times[Math.floor(times.length / 2)], inputTokens, outputTokens,
    byField, byModality: { note: modality("note"), image: modality("image") }, results,
  };
}

// Scores the dataset in `file`. Its screenshots are read from the folder that file is in,
// so a second dataset never picks up the development set's images of the same name.
export async function evaluateFile(file: string, extract: ExtractFn): Promise<{ dataset: string; summary: Summary }> {
  const dataset = readFileSync(file, "utf8");
  return { dataset, summary: await evaluate(JSON.parse(dataset), extract, { dir: dirname(resolve(file)) }) };
}

export function targetFailures(summary: Summary): string[] {
  const failures: string[] = [];
  if (summary.errors) failures.push("failed requests");
  if (!summary.reference || summary.correct / summary.reference < TARGETS.minCorrect) failures.push("supported fields below 90%");
  // An empty output has no unsupported fields, so it must not pass on that rate alone.
  if (!summary.populated) failures.push("nothing was extracted");
  else if (summary.unsupported / summary.populated > TARGETS.maxUnsupported) failures.push("unsupported fields above 5%");
  return failures;
}

const rate = (count: number, total: number) => `${count}/${total}${total ? ` (${(100 * count / total).toFixed(1)}%)` : ""}`;
export function format(summary: Summary): string {
  const lines = summary.results.map(r =>
    `${r.id.padEnd(4)} ${r.kind.padEnd(9)} ${r.error ? "ERROR" : r.fullyCorrect ? "PASS " : "FAIL "} ${String(r.ms).padStart(6)} ms  ${r.problems.join("; ")}`);
  lines.push("", `Supported fields correct: ${rate(summary.correct, summary.reference)}  target ≥ 90%`,
    `Unsupported among filled-in fields: ${rate(summary.unsupported, summary.populated)}  target ≤ 5%`,
    ...FIELD_KEYS.map(key => `  ${key.padEnd(11)} correct ${rate(summary.byField[key].correct, summary.byField[key].reference)}, unsupported ${rate(summary.byField[key].unsupported, summary.byField[key].populated)}`),
    ...([["Notes", "note"], ["Screenshots", "image"]] as const).map(([name, m]) => `${name} (${summary.byModality[m].sources}): correct ${rate(summary.byModality[m].correct, summary.byModality[m].reference)}, unsupported ${rate(summary.byModality[m].unsupported, summary.byModality[m].populated)}`),
    `Sources fully correct: ${rate(summary.fullyCorrect, summary.sources)}`,
    `Clear recommendations sent to review or missed: ${summary.missedPositive}/${summary.positives}`,
    `Unclear or negative ones marked positive: ${summary.wronglyPositive}/${summary.negatives}`,
    `Extra candidates: ${summary.extraCandidates}; failed requests: ${summary.errors}/${summary.sources}; median time ${summary.medianMs} ms`,
    `Tokens: ${summary.inputTokens} in, ${summary.outputTokens} out`);
  return lines.join("\n");
}

if (process.argv[1] && process.argv[1].endsWith("extraction/run.ts")) void (async () => {
  const { extractSource, EXTRACTION_MODEL, EXTRACTION_INSTRUCTIONS } = await import("../../lib/extraction");
  if (!process.env.ANTHROPIC_API_KEY?.trim()) {
    console.error("No model key is set, so nothing was measured. Add the key to .env.local and run again.");
    process.exitCode = 1;
    return;
  }
  try {
    const file = process.argv[2] ?? resolve(process.cwd(), "evals/extraction/dev-set.json");
    const model = process.env.ANTHROPIC_MODEL?.trim() || EXTRACTION_MODEL;
    const startedAt = new Date().toISOString();
    const { dataset, summary } = await evaluateFile(file, source => extractSource({ note: source.note, image: source.image }));
    // Keep responses with the labels and prompt used for this run, so a label fix can be rescored.
    // Local by default: real sources and model responses must not be published automatically.
    const outputFile = resolve(process.cwd(), ".data/evals", `extraction-${startedAt.replace(/[:.]/g, "-")}.json`);
    mkdirSync(dirname(outputFile), { recursive: true });
    writeFileSync(outputFile, JSON.stringify({ startedAt, model, instructions: EXTRACTION_INSTRUCTIONS,
      dataset_sha256: createHash("sha256").update(dataset).digest("hex"), dataset: JSON.parse(dataset), summary }, null, 2), { flag: "wx", mode: 0o600 });
    console.log(`Model: ${model}\nResponses and scores saved to ${outputFile}\n`);
    console.log(format(summary));
    const failures = targetFailures(summary);
    console.log(failures.length ? `\nBelow the spec targets: ${failures.join(", ")}` : "\nMeets the spec targets on this set.");
    if (summary.errors) process.exitCode = 1;
  } catch {
    console.error("Could not evaluate: invalid dataset or unreadable file.");
    process.exitCode = 1;
  }
})();
