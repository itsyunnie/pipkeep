import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import library from "../evals/acceptance/study/library.json";
import captures from "../evals/acceptance/study/captures.json";
import reference from "../evals/acceptance/study/reference-queries.json";
import { validateSet as validateSources } from "../evals/extraction/run";
import { evaluate, validateSet as validateQueries } from "../evals/search/run";
import { libraryRows } from "../scripts/study-accounts";

// The study material is fixed before the sessions. These checks keep its pieces consistent with each other.
describe("five-user study fixtures", () => {
  const rows = (file: string) => readFileSync(file, "utf8").trim().split("\n").map(line => line.split(","));
  const plan = rows("evals/acceptance/study/sessions-plan.csv");
  const column = (name: string) => plan[0].indexOf(name);
  const planned = plan.slice(1).map(row => Object.fromEntries(plan[0].map((name, i) => [name, row[i]])));

  it("has a library of 16 records with distinct IDs and names", () => {
    expect(library.records.map(r => r.id)).toEqual(Array.from({ length: 16 }, (_, i) => `s${String(i + 1).padStart(2, "0")}`));
    expect(new Set(library.records.map(r => r.item)).size).toBe(16);
  });

  it("has three labelled capture tasks: two notes and one screenshot", () => {
    const set = validateSources(captures);
    expect(set.sources.map(s => [s.id, s.image ? "image" : "note"])).toEqual([["capture-1", "note"], ["capture-2", "note"], ["capture-3", "image"]]);
    expect(readFileSync("evals/acceptance/study/screenshots/capture-3.png").subarray(1, 4).toString()).toBe("PNG");
  });

  it("has two matched sets of four search tasks with answers in the library", () => {
    const set = validateQueries({ ...library, queries: reference.queries });
    const kinds = (prefix: string) => set.queries.filter(q => q.id.startsWith(prefix)).map(q => q.kind);
    expect(kinds("A")).toEqual(["paraphrase", "paraphrase", "mistaken", "no-answer"]);
    expect(kinds("B")).toEqual(kinds("A"));
  });

  it("keeps every task answerable as intended with keyword search alone", () => {
    const summary = evaluate({ ...library, queries: reference.queries });
    expect(summary).toMatchObject({ answerable: 7, top3: 7, noAnswer: 2, falseAny: 0, errors: 0 });
  });

  it("plans 15 captures and 40 searches, with every participant doing both modes and both sets", () => {
    expect(plan[0]).toEqual(rows("evals/acceptance/user-study-template.csv")[0]);
    expect(planned.filter(r => r.task_type === "capture")).toHaveLength(15);
    expect(planned.filter(r => r.task_type === "search")).toHaveLength(40);
    expect(planned.filter(r => r.task_type === "exit")).toHaveLength(5);
    for (const participant of ["p01", "p02", "p03", "p04", "p05"]) {
      const searches = planned.filter(r => r.participant_id === participant && r.task_type === "search");
      expect(searches.map(r => r.planned_mode).sort()).toEqual([...Array(4).fill("hybrid"), ...Array(4).fill("keyword")]);
      expect(new Set(searches.map(r => `${r.planned_mode}/${r.query_set}`)).size).toBe(2);
      expect(new Set(searches.map(r => r.query_set))).toEqual(new Set(["A", "B"]));
    }
    expect(column("expected_record_ids")).toBeGreaterThan(-1);
    for (const search of planned.filter(r => r.task_type === "search")) {
      const answer = reference.queries.find(q => q.id === search.task_id)!.expected;
      expect(search.expected_record_ids).toBe(answer.join(" ") || "none");
    }
  });

  it("gives an account the library as confirmed, clearly marked sample notes in a fixed order", () => {
    const made = libraryRows(library.records, "owner-id", Date.parse("2026-12-07T00:00:00Z"));
    expect(made).toHaveLength(16);
    expect(new Set(made.map(r => r.capture_id)).size).toBe(16);
    for (const row of made) expect(row).toMatchObject({ owner_id: "owner-id", status: "ready", index_status: "ready", source_kind: "note", method: "manual", is_sample: true, revision: 1 });
    expect(made.map(r => r.fields.item)).toEqual(library.records.map(r => r.item));
    expect(made.map(r => r.created_at)).toEqual([...made.map(r => r.created_at)].sort());
  });
});
