import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMBEDDING_DIMENSIONS, cosine, documentText, embed, embeddingsEnabled, textHash } from "../lib/embeddings";
import { emptyFields, type Recommendation } from "../lib/types";

const vector = (first: number) => Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => (i === 0 ? first : 0));
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const record = (overrides: Partial<Recommendation> = {}): Recommendation => ({
  id: "a", capture_id: "a", revision: 1, status: "ready", index_status: "ready",
  fields: { item: "Juniper Noodles", recommender: "Maya", location: "Palo Alto", category: "Restaurant", reason: "Hand-pulled noodles" },
  source: { kind: "note", original_note: "Maya: Try Juniper Noodles in Palo Alto.", image_url: null, filename: null },
  created_at: "2026-11-01T00:00:00.000Z", updated_at: "2026-11-01T00:00:00.000Z", method: "manual", error: null, candidates: [], is_sample: false, ...overrides,
});

describe("Voyage embeddings client", () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => { vi.stubGlobal("fetch", fetchMock); vi.stubEnv("VOYAGE_API_KEY", "test-key"); vi.stubEnv("VOYAGE_MODEL", ""); });
  afterEach(() => { fetchMock.mockReset(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it("is off without a key and never calls the provider", async () => {
    vi.stubEnv("VOYAGE_API_KEY", "  ");
    expect(embeddingsEnabled()).toBe(false);
    await expect(embed(["noodles"], "query")).rejects.toMatchObject({ code: "EMBEDDINGS_UNAVAILABLE", status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the texts with their role and returns one vector per text, in the order asked", async () => {
    fetchMock.mockResolvedValue(reply({ data: [{ index: 1, embedding: vector(0.2) }, { index: 0, embedding: vector(0.1) }], usage: { total_tokens: 7 } }));
    const result = await embed(["first", "second"], "document");
    expect(result.tokens).toBe(7);
    expect(result.vectors).toHaveLength(2);
    expect(result.vectors[0]).toBeInstanceOf(Float32Array);
    expect(result.vectors[0][0]).toBeCloseTo(0.1);
    expect(result.vectors[1][0]).toBeCloseTo(0.2);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.voyageai.com/v1/embeddings");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer test-key");
    expect(JSON.parse(String(init?.body))).toEqual({ input: ["first", "second"], model: "voyage-4", input_type: "document", output_dimension: EMBEDDING_DIMENSIONS });
  });

  it("asks for nothing when there is nothing to embed", async () => {
    expect(await embed([], "document")).toEqual({ vectors: [], tokens: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("splits a large library into several requests", async () => {
    fetchMock.mockImplementation(async (_url, init) => {
      const input = JSON.parse(String(init?.body)).input as string[];
      return reply({ data: input.map((text, index) => ({ index, embedding: vector(Number(text)) })), usage: { total_tokens: input.length } });
    });
    const texts = Array.from({ length: 300 }, (_, i) => String(i));
    const result = await embed(texts, "document");
    expect(fetchMock.mock.calls.length).toBeGreaterThan(1);
    expect(result.tokens).toBe(300);
    expect(result.vectors.map(v => v[0])).toEqual(texts.map(Number));
  });

  it("reports a rate limit, a rejected key and other failures separately", async () => {
    fetchMock.mockResolvedValueOnce(reply({ detail: "slow down" }, 429));
    await expect(embed(["x"], "query")).rejects.toMatchObject({ code: "EMBEDDINGS_QUOTA", retryable: true });
    fetchMock.mockResolvedValueOnce(reply({ detail: "bad key" }, 401));
    await expect(embed(["x"], "query")).rejects.toMatchObject({ code: "EMBEDDINGS_UNAVAILABLE" });
    fetchMock.mockResolvedValueOnce(reply({ detail: "oops" }, 500));
    await expect(embed(["x"], "query")).rejects.toMatchObject({ code: "EMBEDDINGS_FAILED", retryable: true });
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(embed(["x"], "query")).rejects.toMatchObject({ code: "EMBEDDINGS_FAILED" });
  });

  it("rejects an answer with the wrong number or size of vectors", async () => {
    fetchMock.mockResolvedValueOnce(reply({ data: [], usage: { total_tokens: 1 } }));
    await expect(embed(["x"], "query")).rejects.toMatchObject({ code: "EMBEDDINGS_FAILED" });
    fetchMock.mockResolvedValueOnce(reply({ data: [{ index: 0, embedding: [0.1, 0.2] }], usage: { total_tokens: 1 } }));
    await expect(embed(["x"], "query")).rejects.toMatchObject({ code: "EMBEDDINGS_FAILED" });
    fetchMock.mockResolvedValueOnce(new Response("not json", { status: 200 }));
    await expect(embed(["x"], "query")).rejects.toMatchObject({ code: "EMBEDDINGS_FAILED" });
  });

  it("never puts the key or the provider's message in the error", async () => {
    fetchMock.mockResolvedValueOnce(reply({ detail: "key test-key is invalid" }, 401));
    const error = await embed(["x"], "query").catch(e => e);
    expect(String(error.message)).not.toContain("test-key");
  });
});

describe("the text that stands for a record", () => {
  it("uses the confirmed details and the original note of an organized record", () => {
    const text = documentText(record())!;
    for (const part of ["Juniper Noodles", "Restaurant", "Palo Alto", "Maya", "Hand-pulled noodles", "Try Juniper Noodles"]) expect(text).toContain(part);
  });

  it("leaves out details that are empty", () => {
    const text = documentText(record({ fields: { ...emptyFields(), item: "Juniper Noodles" } }))!;
    expect(text).not.toMatch(/null|undefined|Location|Recommended by/);
  });

  it("uses only the original words of a note that is not organized yet, never unconfirmed details", () => {
    const text = documentText(record({ status: "needs_review", method: null, fields: { ...emptyFields(), item: "Unconfirmed name" } }));
    expect(text).toBe("Maya: Try Juniper Noodles in Palo Alto.");
  });

  it("has no text for a source that keyword search would not search either", () => {
    const candidates = [{ fields: emptyFields(), positive: false, evidence: "skip it" }];
    expect(documentText(record({ status: "needs_review", method: null, candidates }))).toBeNull();
    expect(documentText(record({ status: "needs_review", method: null, source: { kind: "image", original_note: null, image_url: "/x", filename: "a.png" } }))).toBeNull();
  });

  it("gives the same text the same fingerprint and a changed text a different one", () => {
    expect(textHash("a")).toBe(textHash("a"));
    expect(textHash("a")).not.toBe(textHash("b"));
  });
});

describe("cosine similarity", () => {
  it("is 1 for the same direction, 0 for unrelated and -1 for opposite vectors", () => {
    expect(cosine(new Float32Array([1, 0]), new Float32Array([2, 0]))).toBeCloseTo(1);
    expect(cosine(new Float32Array([1, 0]), new Float32Array([0, 3]))).toBeCloseTo(0);
    expect(cosine(new Float32Array([1, 0]), new Float32Array([-1, 0]))).toBeCloseTo(-1);
    expect(cosine(new Float32Array([0, 0]), new Float32Array([1, 0]))).toBe(0);
  });
});
