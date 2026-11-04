// Scores a search function against a labeled query set. Used by `pnpm eval:search` and by tests.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { rankRecords } from "../../lib/search";
import { emptyFields, type Recommendation, type SearchResponse } from "../../lib/types";

export type EvalRecord = { id: string; item: string; recommender: string | null; location: string | null; category: string | null; reason: string | null; note: string };
export type EvalQuery = { id: string; kind: "exact" | "paraphrase" | "mistaken" | "no-answer"; query: string; expected: string[]; note?: string };
export type EvalSet = { description: string; records: EvalRecord[]; queries: EvalQuery[] };
export type SearchFn = (records: Recommendation[], query: string) => SearchResponse;

export type QueryResult = { id: string; kind: EvalQuery["kind"]; query: string; expected: string[]; got: string[]; outcome: SearchResponse["outcome"]; top1: boolean; top3: boolean; falseClose: boolean };
export type Summary = { answerable: number; top1: number; top3: number; noAnswer: number; falseClose: number; results: QueryResult[] };

export function toRecommendation(r: EvalRecord): Recommendation {
  return {
    id: r.id, capture_id: r.id, revision: 1, status: "ready", index_status: "ready",
    fields: { ...emptyFields(), item: r.item, recommender: r.recommender, location: r.location, category: r.category, reason: r.reason },
    source: { kind: "note", original_note: r.note, image_url: null, filename: null },
    created_at: "2026-11-01T00:00:00.000Z", updated_at: "2026-11-01T00:00:00.000Z",
    method: "manual", error: null, candidates: [], is_sample: true,
  };
}

export function evaluate(set: EvalSet, search: SearchFn = (records, query) => rankRecords(records, query)): Summary {
  const records = set.records.map(toRecommendation);
  const results = set.queries.map(q => {
    const response = search(records, q.query);
    const got = response.results.map(hit => hit.record.id);
    const answerable = q.expected.length > 0;
    return {
      id: q.id, kind: q.kind, query: q.query, expected: q.expected, got: got.slice(0, 3), outcome: response.outcome,
      top1: answerable && q.expected.includes(got[0]),
      top3: answerable && got.slice(0, 3).some(id => q.expected.includes(id)),
      // For a query with nothing saved, a confident "close" match is a wrong answer. A labeled partial match is acceptable.
      falseClose: !answerable && response.outcome === "close",
    };
  });
  const answerable = results.filter(r => r.expected.length > 0);
  const noAnswer = results.filter(r => r.expected.length === 0);
  return {
    answerable: answerable.length,
    top1: answerable.filter(r => r.top1).length,
    top3: answerable.filter(r => r.top3).length,
    noAnswer: noAnswer.length,
    falseClose: noAnswer.filter(r => r.falseClose).length,
    results,
  };
}

export function format(summary: Summary): string {
  const lines = summary.results.map(r => {
    const mark = r.expected.length ? (r.top1 ? "top1" : r.top3 ? "top3" : "MISS") : (r.falseClose ? "FALSE" : "ok");
    return `${r.id}  ${mark.padEnd(5)} ${r.outcome.padEnd(11)} ${r.query.padEnd(44)} got ${r.got.join(",") || "-"}`;
  });
  lines.push("", `Answerable: top-1 ${summary.top1}/${summary.answerable}, top-3 ${summary.top3}/${summary.answerable}`, `No-answer: false close matches ${summary.falseClose}/${summary.noAnswer}`);
  return lines.join("\n");
}

if (process.argv[1] && process.argv[1].endsWith("run.ts")) {
  const file = process.argv[2] ?? resolve(process.cwd(), "evals/search/dev-set.json");
  const set = JSON.parse(readFileSync(file, "utf8")) as EvalSet;
  console.log(format(evaluate(set)));
}
