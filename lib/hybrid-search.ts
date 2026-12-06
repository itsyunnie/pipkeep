import { AppError } from "./validation";
import { documentText, embed, embeddingsEnabled, textHash } from "./embeddings";
import { RESULT_LIMIT, hasTerm, queryTerms, rankAllRecords, rankRecords, searchScope } from "./search";
import type { Store } from "./store";
import type { Recommendation, SearchHit, SearchResponse } from "./types";

// Reciprocal rank fusion: a record's score is the sum of 1 / (K + its rank) over the rankings it appears in.
const K = 60;
const position = (rank: number) => 1 / (K + rank + 1);
// Cosine similarity from which a record counts as being about the same thing as the query.
// Chosen on the development set (evals/search/results); the gap it sits in is narrow, so re-measure before changing it.
export const SIMILARITY = 0.57;
const HINTS = ["recommender", "location", "category"] as const;

// Combines keyword ranking with similarity by meaning. `similarities` holds one cosine score per record that has a vector.
//   close:   every searchable word of the query is in the record.
//   Similarity helps retrieve and rank records; it does not verify an unstated detail.
//   partial: the record shares a word about the subject, is similar but lacks something the query names, or comes from the person the query names.
//   A record that shares only the place, or nothing at all, is left out, so a search for something never saved returns nothing.
export function fuse(records: Recommendation[], query: string, category: string | undefined, similarities: Map<string, number>): SearchResponse {
  // Every keyword match is needed here, not only the first page of them: a record that meaning moves to the top
  // must still report the words it really contains.
  const keyword = rankAllRecords(records, query, category);
  const terms = queryTerms(query);
  if (!terms.length) return keyword;
  const { searched } = searchScope(records, category);
  // Query words that spell out, in full, a recommender, location or category saved somewhere in this library.
  // "Palo Alto" names a place; "city" alone does not name Redwood City.
  const naming = (field: (typeof HINTS)[number]) => new Set(searched.filter(record => record.status === "ready").flatMap(record => {
    const value = queryTerms(record.fields[field] || "");
    return value.length && value.every(word => terms.some(term => hasTerm(word, term))) ? terms.filter(term => value.some(word => hasTerm(word, term))) : [];
  }));
  const place = naming("location"), named = new Set(HINTS.flatMap(field => [...naming(field)]));
  const subject = terms.filter(term => !place.has(term));
  const byWords = new Map(keyword.results.map((hit, rank) => [hit.record.id, { hit, rank }]));
  const byMeaning = new Map(searched.flatMap(record => { const score = similarities.get(record.id); return score === undefined ? [] : [{ id: record.id, score }]; })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).map((r, rank) => [r.id, { score: r.score, rank }]));
  const ranked = searched.flatMap(record => {
    const words = byWords.get(record.id), meaning = byMeaning.get(record.id);
    const matched_terms = words?.hit.matched_terms ?? [];
    const missing = terms.filter(term => !matched_terms.includes(term));
    const similar = !!meaning && meaning.score >= SIMILARITY;
    const fromPerson = record.status === "ready" && terms.some(term => hasTerm(record.fields.recommender || "", term));
    // Sharing only the place says nothing about what the person is looking for.
    const aboutSubject = subject.length ? matched_terms.some(term => !place.has(term)) : matched_terms.length > 0;
    const close = !missing.length;
    // Keep the retrieval priority without treating similarity as evidence for missing words.
    const priority = close || (similar && !missing.some(term => named.has(term)));
    if (!close && !similar && !fromPerson && !aboutSubject) return [];
    const hit: SearchHit = { record, match: close ? "close" : "partial", matched_terms, conflicts: close ? [] : [`Not found in this saved source: ${missing.join(", ")}`] };
    // The person who recommended something is what people remember best, so a named recommender counts as a ranking of its own.
    const score = (words ? position(words.rank) : 0) + (meaning ? position(meaning.rank) : 0) + (fromPerson ? position(0) : 0);
    return [{ hit, score, similarity: meaning?.score ?? 0, priority }];
    // Fully matching or strongly related records come first, then fused rank and similarity.
  }).sort((a, b) => Number(b.priority) - Number(a.priority) || b.score - a.score || b.similarity - a.similarity || b.hit.record.created_at.localeCompare(a.hit.record.created_at) || a.hit.record.id.localeCompare(b.hit.record.id));
  const results = ranked.slice(0, RESULT_LIMIT).map(r => r.hit);
  return { outcome: results.length ? results[0].match : keyword.degraded ? "unavailable" : "none", results, degraded: keyword.degraded, search_mode: "hybrid" };
}

// Searches one owner's library. Without a Voyage key, or when the provider fails, this is plain keyword search.
export async function searchLibrary(store: Store, query: string, category?: string): Promise<SearchResponse> {
  const records = await store.list();
  const keyword = rankRecords(records, query, category);
  const { searched } = searchScope(records, category);
  if (!embeddingsEnabled() || !queryTerms(query).length || !searched.length) return keyword;
  try {
    // A record gets a new vector only when it has none or its text changed since the last one was made.
    const saved = await store.vectorHashes();
    const stale = searched.flatMap(record => { const text = documentText(record); return text && saved.get(record.id) !== textHash(text) ? [{ id: record.id, text }] : []; });
    const [documents, asked] = await Promise.all([embed(stale.map(d => d.text), "document"), embed([query], "query")]);
    await store.saveVectors(stale.map((d, i) => ({ id: d.id, hash: textHash(d.text), vector: documents.vectors[i] })));
    return fuse(records, query, category, await store.similarities(asked.vectors[0]));
  } catch (error) {
    // Keyword results are still correct on their own, so a provider problem does not fail the search.
    if (error instanceof AppError) return keyword;
    throw error;
  }
}
