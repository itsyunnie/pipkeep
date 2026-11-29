import { createHash } from "node:crypto";
import { z } from "zod";
import { AppError } from "./validation";
import { searchScope } from "./search";
import type { Recommendation } from "./types";

// Text is turned into vectors by Voyage AI, so two texts can be compared by meaning and not only by shared words.
export const EMBEDDING_MODEL = "voyage-4";
export const EMBEDDING_DIMENSIONS = 1024;
const ENDPOINT = "https://api.voyageai.com/v1/embeddings";
const TIMEOUT_MS = 10_000;
// Voyage accepts up to 1,000 texts per request; smaller requests keep each one well under its token limit.
const BATCH = 128;
const answerSchema = z.object({
  data: z.array(z.object({ index: z.number().int().nonnegative(), embedding: z.array(z.number()).length(EMBEDDING_DIMENSIONS) })),
  usage: z.object({ total_tokens: z.number().nonnegative() }),
});

export const embeddingsEnabled = (): boolean => !!process.env.VOYAGE_API_KEY?.trim();
export const embeddingModel = (): string => process.env.VOYAGE_MODEL?.trim() || EMBEDDING_MODEL;

const failed = () => new AppError("EMBEDDINGS_FAILED", "Search by meaning could not finish. Try again.", 503, true);

// "document" is for saved records and "query" for what the user typed; Voyage treats the two differently.
export async function embed(texts: string[], kind: "document" | "query"): Promise<{ vectors: Float32Array[]; tokens: number }> {
  const key = process.env.VOYAGE_API_KEY?.trim();
  if (!key) throw new AppError("EMBEDDINGS_UNAVAILABLE", "Search by meaning is not connected.", 503);
  const vectors: Float32Array[] = [];
  let tokens = 0;
  for (let start = 0; start < texts.length; start += BATCH) {
    const input = texts.slice(start, start + BATCH);
    let response: Response;
    try {
      response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ input, model: embeddingModel(), input_type: kind, output_dimension: EMBEDDING_DIMENSIONS }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch { throw failed(); }
    if (response.status === 429) throw new AppError("EMBEDDINGS_QUOTA", "Search by meaning is busy. Try again in a moment.", 503, true);
    if (response.status === 401 || response.status === 403) throw new AppError("EMBEDDINGS_UNAVAILABLE", "Search by meaning is not connected.", 503);
    if (!response.ok) throw failed();
    const answer = answerSchema.safeParse(await response.json().catch(() => null));
    if (!answer.success || answer.data.data.length !== input.length) throw failed();
    const ordered = [...answer.data.data].sort((a, b) => a.index - b.index);
    if (ordered.some((item, index) => item.index !== index)) throw failed();
    for (const item of ordered) vectors.push(Float32Array.from(item.embedding));
    tokens += answer.data.usage.total_tokens;
  }
  return { vectors, tokens };
}

// The text that stands for a record when it is compared by meaning: the same content keyword search reads.
// A record keyword search would not look at has none.
export function documentText(record: Recommendation): string | null {
  if (!searchScope([record]).searched.length) return null;
  const note = record.source.original_note?.trim() || null;
  if (record.status !== "ready") return note;
  const { item, category, location, recommender, reason } = record.fields;
  return [item, category && `Category: ${category}`, location && `Location: ${location}`, recommender && `Recommended by ${recommender}`, reason && `Why: ${reason}`, note && `Original note: ${note}`].filter(Boolean).join("\n");
}

// Changes whenever the text or the model changes, so a stored vector is reused only for the text it was made from.
export function textHash(text: string): string {
  return createHash("sha256").update(`${embeddingModel()}\n${EMBEDDING_DIMENSIONS}\n${text}`).digest("hex");
}

export function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0, lengthA = 0, lengthB = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; lengthA += a[i] * a[i]; lengthB += b[i] * b[i]; }
  return lengthA && lengthB ? dot / Math.sqrt(lengthA * lengthB) : 0;
}
