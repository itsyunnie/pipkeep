// Embeds the development set's records and queries, for the hybrid search evaluation.
// Vectors are kept in a local cache file so repeated runs do not call the provider again.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { cosine, documentText, embed, textHash } from "../../lib/embeddings";
import type { Recommendation } from "../../lib/types";

export type Vectors = { documents: Map<string, Float32Array>; queries: Map<string, Float32Array>; tokens: number };
type Cache = Record<string, string>;
const pack = (vector: Float32Array) => Buffer.from(vector.buffer, vector.byteOffset, vector.byteLength).toString("base64");
const unpack = (text: string) => { const bytes = Buffer.from(text, "base64"); return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4).slice(); };

export async function loadVectors(records: Recommendation[], queries: string[], cacheFile: string): Promise<Vectors> {
  const cache: Cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, "utf8")) : {};
  let tokens = 0;
  async function vectorsFor(texts: string[], kind: "document" | "query"): Promise<Float32Array[]> {
    const key = (text: string) => `${kind}:${textHash(text)}`;
    const missing = [...new Set(texts.filter(text => !cache[key(text)]))];
    if (missing.length) {
      const made = await embed(missing, kind);
      tokens += made.tokens;
      missing.forEach((text, i) => { cache[key(text)] = pack(made.vectors[i]); });
    }
    return texts.map(text => unpack(cache[key(text)]));
  }
  const withText = records.map(record => ({ id: record.id, text: documentText(record) })).filter((r): r is { id: string; text: string } => !!r.text);
  const documentVectors = await vectorsFor(withText.map(r => r.text), "document");
  const queryVectors = await vectorsFor(queries, "query");
  mkdirSync(dirname(cacheFile), { recursive: true });
  writeFileSync(cacheFile, JSON.stringify(cache));
  return { documents: new Map(withText.map((r, i) => [r.id, documentVectors[i]])), queries: new Map(queries.map((q, i) => [q, queryVectors[i]])), tokens };
}

// How similar each record is to a query, by meaning.
export function similarities(vectors: Vectors, query: string): Map<string, number> {
  const q = vectors.queries.get(query);
  if (!q) throw new Error("No vector for this query.");
  return new Map([...vectors.documents].map(([id, vector]) => [id, cosine(q, vector)]));
}
