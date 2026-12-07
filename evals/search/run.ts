// Scores a search function against the synthetic development set.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { normalize, rankRecords } from "../../lib/search";
import { emptyFields, type Recommendation, type SearchResponse } from "../../lib/types";
import { embeddingModel, embeddingsEnabled } from "../../lib/embeddings";
import { fuse } from "../../lib/hybrid-search";
import { AppError } from "../../lib/validation";
import { loadVectors, similarities } from "./vectors";

const text = z.string().trim().min(1);
const recordSchema = z.object({
  id: text, item: text, recommender: text.nullable(), location: text.nullable(),
  category: text.nullable(), reason: text.nullable(),
  // The original words of a note. A screenshot has none: only its extracted details are searchable.
  note: text.nullable(),
}).strict();
const querySchema = z.object({
  id: text, kind: z.enum(["exact", "paraphrase", "mistaken", "no-answer"]), query: text,
  expected: z.array(text), expectedOutcome: z.enum(["close", "partial", "none"]),
  requiredConflicts: z.array(text), note: text.optional(),
}).strict();
const setSchema = z.object({
  description: text, records: z.array(recordSchema), queries: z.array(querySchema).min(1),
  skipped: z.array(z.object({ id: text, reason: text }).strict()).default([]),
}).strict().superRefine((set, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: "custom", message });
  const ids = new Set(set.records.map(r => r.id));
  if (ids.size !== set.records.length) fail("Duplicate record IDs");
  const sourceIds = new Set([...ids, ...set.skipped.map(r => r.id)]);
  if (sourceIds.size !== set.records.length + set.skipped.length) fail("Duplicate or overlapping skipped source IDs");
  if (!sourceIds.size) fail("The library needs records or explicitly skipped sources");
  if (new Set(set.queries.map(q => q.id)).size !== set.queries.length) fail("Duplicate query IDs");
  for (const q of set.queries) {
    if (new Set(q.expected).size !== q.expected.length || q.expected.some(id => !sourceIds.has(id))) fail(`${q.id}: invalid gold IDs`);
    if ((q.expectedOutcome === "none") !== (q.expected.length === 0) || (q.kind === "no-answer") !== (q.expectedOutcome === "none")) fail(`${q.id}: inconsistent no-answer label`);
    if ((q.kind === "mistaken") !== (q.expectedOutcome === "partial") || (q.expectedOutcome === "partial") !== (q.requiredConflicts.length > 0)) fail(`${q.id}: partial matches need conflict labels`);
  }
});
const responseSchema = z.object({
  outcome: z.enum(["close", "partial", "none", "unavailable"]), degraded: z.boolean(), search_mode: z.enum(["keyword", "hybrid"]),
  results: z.array(z.object({ record: z.object({ id: text }), match: z.enum(["close", "partial"]), matched_terms: z.array(text), conflicts: z.array(text) })),
});
export type EvalRecord = z.infer<typeof recordSchema>;
export type EvalQuery = z.infer<typeof querySchema>;
export type EvalSet = z.infer<typeof setSchema>;
export type SearchFn = (records: Recommendation[], query: string) => SearchResponse;
export type QueryResult = {
  id: string; kind: EvalQuery["kind"]; query: string; expected: string[]; expectedOutcome: EvalQuery["expectedOutcome"];
  got: string[]; outcome: SearchResponse["outcome"] | "error"; top1: boolean; top3: boolean;
  outcomeCorrect: boolean; conflictsCorrect: boolean; quality: boolean; falseAny: boolean; falseClose: boolean; wrongClose: boolean; incomplete: boolean; error: string | null;
};
export type Summary = {
  answerable: number; top1: number; top3: number; noAnswer: number; falseAny: number; falseClose: number;
  partial: number; partialQuality: number; wrongClose: number; quality: number; errors: number; skippedSources: number; results: QueryResult[];
};
export function validateSet(set: unknown): EvalSet { return setSchema.parse(set); }
export function replaceQueries(library: Record<string, unknown>, input: unknown): EvalSet {
  const queries = z.object({ description: text.optional(), queries: z.array(querySchema).min(1) }).strict().parse(input);
  return validateSet({ ...library, ...queries });
}

export function toRecommendation(r: EvalRecord): Recommendation {
  return {
    id: r.id, capture_id: r.id, revision: 1, status: "ready", index_status: "ready",
    fields: { ...emptyFields(), item: r.item, recommender: r.recommender, location: r.location, category: r.category, reason: r.reason },
    source: r.note ? { kind: "note", original_note: r.note, image_url: null, filename: null } : { kind: "image", original_note: null, image_url: `/api/recommendations/${r.id}/source`, filename: null },
    created_at: "2026-11-01T00:00:00.000Z", updated_at: "2026-11-01T00:00:00.000Z",
    method: "manual", error: null, candidates: [], is_sample: true,
  };
}

export function evaluate(input: unknown, search: SearchFn = rankRecords): Summary {
  const set = validateSet(input);
  const records = set.records.map(toRecommendation);
  const recordIds = new Set(records.map(r => r.id));
  const results: QueryResult[] = set.queries.map(q => {
    const base: QueryResult = {
      id: q.id, kind: q.kind, query: q.query, expected: q.expected, expectedOutcome: q.expectedOutcome,
      got: [], outcome: "error", top1: false, top3: false, outcomeCorrect: false, conflictsCorrect: false,
      quality: false, falseAny: false, falseClose: false, wrongClose: false, incomplete: set.skipped.length > 0, error: null,
    };
    try {
      const response = responseSchema.parse(search(records, q.query));
      const hits = response.results;
      const got = hits.map(hit => hit.record.id);
      if (response.degraded || response.outcome === "unavailable" || new Set(got).size !== got.length || got.some(id => !recordIds.has(id)) ||
          (hits.length === 0 ? response.outcome !== "none" : response.outcome !== hits[0].match) ||
          hits.some(hit => (hit.match === "partial") !== (hit.conflicts.length > 0))) throw new Error("Invalid search response");
      const top1 = q.expected.includes(got[0]);
      const top3 = got.slice(0, 3).some(id => q.expected.includes(id));
      // Ranking the accepted subset still measures retrieval, but cannot establish a complete response.
      const outcomeCorrect = !base.incomplete && response.outcome === q.expectedOutcome;
      const conflictText = ` ${normalize(hits[0]?.conflicts.join(" ") ?? "")} `;
      const conflictsCorrect = q.requiredConflicts.every(term => conflictText.includes(` ${normalize(term)} `));
      const wrongClose = q.expectedOutcome === "partial" && hits.some(hit => hit.match === "close");
      return {
        ...base, got: got.slice(0, 3), outcome: response.outcome, top1, top3, outcomeCorrect, conflictsCorrect,
        // Full quality requires the first result's ID, outcome and missing-information warning to agree with gold.
        quality: outcomeCorrect && conflictsCorrect && !wrongClose && (q.expectedOutcome === "none" || top1),
        falseAny: q.expectedOutcome === "none" && hits.length > 0,
        falseClose: q.expectedOutcome === "none" && hits.some(hit => hit.match === "close"),
        wrongClose,
      };
    } catch {
      // Invalid responses and provider failures stay in the denominator and never count as correct abstentions.
      return { ...base, error: "Search failed or returned an invalid response." };
    }
  });
  const answerable = results.filter(r => r.expected.length > 0);
  const noAnswer = results.filter(r => r.expectedOutcome === "none");
  const partial = results.filter(r => r.expectedOutcome === "partial");
  return {
    answerable: answerable.length, top1: answerable.filter(r => r.top1).length, top3: answerable.filter(r => r.top3).length,
    noAnswer: noAnswer.length, falseAny: noAnswer.filter(r => r.falseAny).length, falseClose: noAnswer.filter(r => r.falseClose).length,
    partial: partial.length, partialQuality: partial.filter(r => r.quality).length, wrongClose: partial.filter(r => r.wrongClose).length,
    quality: results.filter(r => r.quality).length, errors: results.filter(r => r.error).length, skippedSources: set.skipped.length, results,
  };
}

export type Baseline = { answerable: number; noAnswer: number; partial: number; total: number; top1: number; top3: number; quality: number; partialQuality: number; falseAny: number; falseClose: number; wrongClose: number };
export function baselineFailures(summary: Summary, baseline: Baseline): string[] {
  const failures: string[] = [];
  for (const key of ["answerable", "noAnswer", "partial"] as const) if (summary[key] !== baseline[key]) failures.push(`${key} count changed`);
  if (summary.results.length !== baseline.total) failures.push("query count changed");
  const atLeast = (name: string, count: number, total: number, oldCount: number, oldTotal: number) => {
    if (!total || count / total < oldCount / oldTotal) failures.push(`${name} rate regressed`);
  };
  atLeast("top-1", summary.top1, summary.answerable, baseline.top1, baseline.answerable);
  atLeast("top-3", summary.top3, summary.answerable, baseline.top3, baseline.answerable);
  atLeast("quality", summary.quality, summary.results.length, baseline.quality, baseline.total);
  atLeast("partial quality", summary.partialQuality, summary.partial, baseline.partialQuality, baseline.partial);
  for (const key of ["falseAny", "falseClose", "wrongClose"] as const) if (summary[key] > baseline[key]) failures.push(`${key} increased`);
  if (summary.errors) failures.push("search errors");
  if (summary.skippedSources) failures.push("incomplete library");
  return failures;
}

export function format(summary: Summary): string {
  const lines = summary.results.map(r => {
    const mark = r.error ? "ERROR" : r.expected.length ? (r.top1 ? "top1" : r.top3 ? "top3" : "MISS") : (r.falseAny ? "FALSE" : "none");
    return `${r.id}  ${mark.padEnd(5)} ${r.outcome.padEnd(7)} ${r.quality ? "PASS" : "FAIL"} ${r.query.padEnd(44)} got ${r.got.join(",") || "-"}${r.incomplete ? " (incomplete library)" : ""}`;
  });
  lines.push("", `Retrieval IDs: top-1 ${summary.top1}/${summary.answerable}, top-3 ${summary.top3}/${summary.answerable}`,
    `Full response (ID + outcome + conflict): ${summary.quality}/${summary.results.length}; partial cases ${summary.partialQuality}/${summary.partial}; wrong close ${summary.wrongClose}/${summary.partial}`,
    `Strict no-answer: false any ${summary.falseAny}/${summary.noAnswer}, false close ${summary.falseClose}/${summary.noAnswer}`,
    `Search errors: ${summary.errors}/${summary.results.length}`);
  if (summary.skippedSources) lines.push(`Incomplete library: ${summary.skippedSources} skipped sources. Retrieval counts use the accepted subset; no full-response or successful no-answer credit is given.`);
  return lines.join("\n");
}

// Cosine scores measured with the real model: one per query and record.
export type SavedSimilarities = { model: string; scores: Record<string, Record<string, number>> };
const SAVED = resolve(process.cwd(), "evals/search/similarities.json");
export function savedSearch(saved: SavedSimilarities): SearchFn {
  return (records, query) => fuse(records, query, undefined, new Map(Object.entries(saved.scores[query] ?? {})));
}

// One line per query: how similar the expected records are by meaning, and which records come first.
export function formatSimilarities(set: EvalSet, similarity: (query: string) => Map<string, number>): string {
  const number = (value: number | undefined) => (value === undefined ? "  -  " : value.toFixed(3));
  return set.queries.map(q => {
    const ranked = [...similarity(q.query)].sort((a, b) => b[1] - a[1]);
    const expected = q.expected.map(id => `${id} ${number(ranked.find(r => r[0] === id)?.[1])} (rank ${ranked.findIndex(r => r[0] === id) + 1})`).join(", ") || "none";
    return `${q.id} ${q.kind.padEnd(10)} ${q.expectedOutcome.padEnd(7)} ${q.query.padEnd(48)} expected ${expected.padEnd(44)} top ${ranked.slice(0, 3).map(r => `${r[0]} ${number(r[1])}`).join(", ")}`;
  }).join("\n");
}

async function main() {
  const args = process.argv.slice(2), flags = new Set(args.filter(arg => arg.startsWith("--")));
  const files = args.filter(arg => !arg.startsWith("--"));
  const first = JSON.parse(readFileSync(files[0] ?? resolve(process.cwd(), "evals/search/dev-set.json"), "utf8"));
  // A second file replaces the queries and keeps the records: `run.ts dev-set.json check-queries.json`.
  const input: unknown = files[1] ? replaceQueries(first, JSON.parse(readFileSync(files[1], "utf8"))) : first;
  if (flags.has("--saved")) return evaluate(input, savedSearch(JSON.parse(readFileSync(SAVED, "utf8"))));
  if (!flags.has("--hybrid") && !flags.has("--similarities")) return evaluate(input);
  // Keyword search needs nothing else. The hybrid run first turns every record and query into a vector.
  if (!embeddingsEnabled()) throw new Error("Set VOYAGE_API_KEY in .env.local to evaluate hybrid search.");
  const set = validateSet(input);
  const vectors = await loadVectors(set.records.map(toRecommendation), set.queries.map(q => q.query), resolve(process.cwd(), "evals/search/.cache/embeddings.json"));
  console.log(`Model ${embeddingModel()}; ${vectors.tokens} tokens embedded in this run (0 means everything came from the local cache).\n`);
  if (flags.has("--similarities")) { console.log(formatSimilarities(set, query => similarities(vectors, query))); return null; }
  if (flags.has("--save")) {
    // Keeps the measured scores in the repository, so the hybrid results can be re-checked without a key (see tests/search-eval.test.ts).
    const saved: SavedSimilarities = existsSync(SAVED) ? JSON.parse(readFileSync(SAVED, "utf8")) : { model: embeddingModel(), scores: {} };
    if (saved.model !== embeddingModel()) throw new Error("Saved similarities come from another model.");
    for (const q of set.queries) saved.scores[q.query] = Object.fromEntries([...similarities(vectors, q.query)].map(([id, score]) => [id, Math.round(score * 1e4) / 1e4]));
    writeFileSync(SAVED, JSON.stringify(saved, null, 1) + "\n");
  }
  return evaluate(input, (records, query) => fuse(records, query, undefined, similarities(vectors, query)));
}

if (process.argv[1] && process.argv[1].endsWith("run.ts")) {
  main().then(summary => {
    if (!summary) return;
    console.log(format(summary));
    if (summary.errors || summary.skippedSources) process.exitCode = 1;
  }).catch(error => {
    console.error(error instanceof AppError || (error instanceof Error && /^(Set VOYAGE|Saved similarities)/.test(error.message)) ? error.message : "Could not evaluate: invalid dataset or unreadable file.");
    process.exitCode = 1;
  });
}
