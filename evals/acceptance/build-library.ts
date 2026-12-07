// Turns a saved extraction run into the library the search evaluation runs on.
//   node --import tsx evals/acceptance/build-library.ts <saved-run.json> [--with <library.json>] > library.json
// A source becomes a searchable record exactly when the app would save it without review: the model returned
// one positive candidate with a name. The model's own field values are kept as they are, right or wrong, so
// keyword and hybrid search are compared on the same retained text. Everything else is listed as skipped.
import { readFileSync } from "node:fs";
import { settle } from "../../lib/store";
import type { Candidate } from "../../lib/types";
import type { EvalRecord } from "../search/run";

type SavedRun = {
  dataset: { sources: { id: string; note?: string }[] };
  summary: { results: { id: string; error: boolean; output?: { candidates: Candidate[] } | null }[] };
};
export type BuiltLibrary = { records: EvalRecord[]; skipped: { id: string; reason: string }[] };

export function libraryFromRun(run: SavedRun, extra: EvalRecord[] = []): BuiltLibrary {
  const notes = new Map(run.dataset.sources.map(source => [source.id, source.note ?? null]));
  if (notes.size !== run.dataset.sources.length || [...notes.keys()].some(id => !id.trim())) throw new Error("Duplicate or empty source IDs.");
  const records: EvalRecord[] = [], skipped: BuiltLibrary["skipped"] = [];
  const seen = new Set<string>();
  for (const result of run.summary.results) {
    if (!notes.has(result.id) || seen.has(result.id)) throw new Error("Unknown or duplicate extraction result ID.");
    seen.add(result.id);
    const candidates = result.output?.candidates ?? [];
    if (result.error || !result.output) { skipped.push({ id: result.id, reason: "the extraction request failed" }); continue; }
    const saved = settle(candidates);
    if (saved.status !== "ready") {
      skipped.push({ id: result.id, reason: candidates.length ? `${candidates.length} candidate(s) waiting for review` : "no recommendation found" });
      continue;
    }
    const { item, recommender, location, category, reason } = saved.fields;
    records.push({ id: result.id, item: item!, recommender, location, category, reason, note: notes.get(result.id) ?? null });
  }
  for (const id of notes.keys()) if (!seen.has(id)) skipped.push({ id, reason: "no extraction result was saved" });
  // A skipped source still owns its ID: a distractor must never receive credit for it.
  const taken = new Set(notes.keys());
  for (const record of extra) {
    if (taken.has(record.id)) throw new Error(`Record ID ${record.id} is in both libraries or duplicated among distractors.`);
    taken.add(record.id);
    records.push(record);
  }
  return { records, skipped };
}

if (process.argv[1]?.endsWith("build-library.ts")) {
  const args = process.argv.slice(2), withAt = args.indexOf("--with");
  const other = withAt === -1 ? undefined : args[withAt + 1];
  const file = args.find((arg, i) => arg !== "--with" && (withAt === -1 || i !== withAt + 1));
  if (!file || (withAt !== -1 && !other)) { console.error("Use: build-library.ts <saved-run.json> [--with <library.json>]"); process.exit(1); }
  try {
    const extra = other ? (JSON.parse(readFileSync(other, "utf8")) as { records: EvalRecord[] }).records : [];
    const built = libraryFromRun(JSON.parse(readFileSync(file, "utf8")) as SavedRun, extra);
    // The library goes to standard output; the notes about it go to standard error, so the output can be saved to a file.
    for (const source of built.skipped) console.error(`skipped ${source.id}: ${source.reason}`);
    console.error(`${built.records.length} records, ${built.skipped.length} sources skipped`);
    console.log(JSON.stringify({ description: `Automatically accepted extraction records${other ? " with fixed distractors" : ""}. Skipped sources remain in the scoring denominator.`, ...built }, null, 2));
  } catch (error) {
    console.error(`Could not build the library: ${error instanceof Error ? error.message : "unreadable input"}`);
    process.exit(1);
  }
}
