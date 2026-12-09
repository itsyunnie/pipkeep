import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CloudSources, ownedUpload, type UploadedImage, type UploadRequest } from "./cloud-storage";
import { AppError } from "./validation";
import type { Candidate, Fields, Recommendation } from "./types";
import { LEASE_MS, confirmedFields, prepareCapture, remainingCandidates, settle, type CaptureInput, type Store, type VectorInput } from "./store";

// One row of public.recommendations (see supabase/migrations).
type Row = {
  id: string; owner_id: string; capture_id: string; revision: number;
  status: Recommendation["status"]; index_status: Recommendation["index_status"]; fields: Fields;
  source_kind: "note" | "image"; original_note: string | null; filename: string | null;
  source_path: string | null; mime_type: UploadedImage["mimeType"] | null; deleted: boolean;
  method: Recommendation["method"]; error: string | null; candidates: Candidate[]; is_sample: boolean;
  lease_token: string | null; lease_expires_at: string | null; created_at: string; updated_at: string;
};
type Change = Partial<Omit<Row, "id" | "owner_id" | "capture_id" | "revision" | "created_at" | "updated_at">>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE = 1000;
const DUPLICATE = "23505";
const MISSING_RECORD = "23503";
const notFound = () => new AppError("NOT_FOUND", "This recommendation could not be found.", 404);
const stale = () => new AppError("STALE_REVISION", "This recommendation changed. Reopen it and try again.", 409, true);
const unavailable = () => new AppError("STORAGE_UNAVAILABLE", "Your library could not be reached. Please try again.", 503, true);
const time = (value: string) => new Date(value).toISOString();
const toRecord = (row: Row): Recommendation => ({
  id: row.id, capture_id: row.capture_id, revision: row.revision, status: row.status, index_status: row.index_status, fields: row.fields,
  source: { kind: row.source_kind, original_note: row.original_note, image_url: row.source_kind === "image" ? `/api/recommendations/${row.id}/source` : null, filename: row.filename },
  created_at: time(row.created_at), updated_at: time(row.updated_at),
  method: row.method, error: row.error, candidates: row.candidates, is_sample: row.is_sample,
});

// The cloud library: recommendations in Supabase Postgres.
// `client` must act as the signed-in user, so the database's row-level security applies to every call.
// Each query also names the owner, so a mistake in either place alone does not expose another user's rows.
export class SupabaseStore implements Store {
  private sources: CloudSources;
  constructor(private client: SupabaseClient, private owner: string) { this.sources = new CloudSources(client, owner); }

  prepareUpload(input: UploadRequest) { return this.sources.prepareUpload(input); }

  private mine() { return this.client.from("recommendations"); }

  private async row(id: string, includeDeleted = false): Promise<Row | null> {
    if (!UUID.test(id)) return null;
    const { data, error } = await this.mine().select("*").eq("id", id).eq("owner_id", this.owner).maybeSingle<Row>();
    if (error) throw unavailable();
    return data && (includeDeleted || !data.deleted) ? data : null;
  }

  // The row, provided it still has the revision the caller read.
  private async current(id: string, revision: number): Promise<Row> {
    const row = await this.row(id);
    if (!row) throw notFound();
    if (row.revision !== revision) throw stale();
    return row;
  }

  // Writes only if the row still has this revision, and moves it on by one.
  // Returns null when the row changed or disappeared first, so two requests cannot both win.
  private async swap(id: string, revision: number, change: Change): Promise<Row | null> {
    const { data, error } = await this.mine()
      .update({ ...change, revision: revision + 1, updated_at: new Date().toISOString() })
      .eq("id", id).eq("owner_id", this.owner).eq("revision", revision).eq("deleted", false)
      .select("*").maybeSingle<Row>();
    if (error) throw unavailable();
    return data;
  }

  async list(): Promise<Recommendation[]> {
    const rows: Row[] = [];
    // The API returns a limited number of rows per request, so a large library is read in pages.
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await this.mine().select("*").eq("owner_id", this.owner).eq("deleted", false).order("seq", { ascending: false }).range(from, from + PAGE - 1).overrideTypes<Row[], { merge: false }>();
      if (error) throw unavailable();
      rows.push(...data);
      if (data.length < PAGE) return rows.map(toRecord);
    }
  }

  async get(id: string): Promise<Recommendation> {
    const row = await this.row(id);
    if (!row) throw notFound();
    return toRecord(row);
  }

  private async capture(captureId: string): Promise<Row | null> {
    const { data, error } = await this.mine().select("*").eq("owner_id", this.owner).eq("capture_id", captureId).maybeSingle<Row>();
    if (error) throw unavailable();
    return data;
  }

  // Remove an invalid or losing upload only when no row references it. Never use this after an ambiguous insert failure.
  private async unusedUpload(image: UploadedImage | undefined, saved?: Row): Promise<void> {
    if (!image || image.path === saved?.source_path) return;
    const { data, error } = await this.mine().select("id").eq("owner_id", this.owner).eq("source_path", image.path).maybeSingle();
    if (error || data) return;
    try { await this.sources.remove(image.path); } catch { /* The saved original remains usable; orphan cleanup can be retried later. */ }
  }

  async create(input: CaptureInput): Promise<Recommendation> {
    if (input.image) throw new AppError("DIRECT_UPLOAD_REQUIRED", "Upload the screenshot before saving the cloud capture.", 400);
    const { note, fields } = prepareCapture(input);
    const image = input.uploaded_image ? ownedUpload(input.uploaded_image, this.owner, input.capture_id) : undefined;
    const previous = await this.capture(input.capture_id);
    if (previous) {
      if (previous.deleted) throw new AppError("CAPTURE_DELETED", "This capture was deleted. Start a new capture.", 409);
      await this.unusedUpload(image, previous);
      return toRecord(previous);
    }
    if (image) {
      try { await this.sources.validate(image, input.capture_id); }
      catch (error) {
        if (error instanceof AppError && (error.code === "INVALID_IMAGE" || error.code === "IMAGE_TOO_LARGE")) await this.unusedUpload(image);
        throw error;
      }
    }
    const now = new Date().toISOString();
    const { data, error } = await this.mine().insert({
      owner_id: this.owner, capture_id: input.capture_id, revision: 1,
      status: fields.item ? "ready" : "needs_review", index_status: fields.item ? "ready" : "not_eligible", fields,
      source_kind: image ? "image" : "note", original_note: note, filename: image?.filename ?? null,
      source_path: image?.path ?? null, mime_type: image?.mimeType ?? null, deleted: false, method: fields.item ? "manual" : null,
      error: null, candidates: [], is_sample: !!input.is_sample, created_at: now, updated_at: now,
    }).select("*").single<Row>();
    if (error?.code === DUPLICATE) {
      const saved = await this.capture(input.capture_id);
      if (saved) {
        if (saved.deleted) throw new AppError("CAPTURE_DELETED", "This capture was deleted. Start a new capture.", 409);
        await this.unusedUpload(image, saved);
        return toRecord(saved);
      }
    }
    // A network error can arrive after the insert committed. Keep the upload so a retry can recover it.
    if (error || !data) throw unavailable();
    return toRecord(data);
  }

  async update(id: string, revision: number, input: Fields, candidateIndex?: number): Promise<Recommendation> {
    const fields = confirmedFields(input);
    const previous = await this.current(id, revision);
    const row = await this.swap(id, revision, { fields, status: "ready", index_status: "ready", method: "manual", candidates: remainingCandidates(previous, candidateIndex), error: null, lease_token: null, lease_expires_at: null });
    if (!row) throw stale();
    return toRecord(row);
  }

  async delete(id: string): Promise<void> {
    let row = await this.row(id, true);
    if (!row) return;
    if (!row.deleted) {
      const hidden = await this.swap(id, row.revision, { deleted: true, lease_token: null, lease_expires_at: null });
      if (!hidden) {
        row = await this.row(id, true);
        if (!row) return;
        if (!row.deleted) throw stale();
      } else row = hidden;
    }
    try {
      if (row.source_path) await this.sources.remove(row.source_path);
      const { error } = await this.mine().delete().eq("id", id).eq("owner_id", this.owner).eq("deleted", true);
      if (error) throw unavailable();
    } catch {
      throw new AppError("DELETE_INCOMPLETE", "Hidden from your library. Retry deletion to finish removing the source.", 503, true);
    }
  }

  private async image(id: string): Promise<{ path: string; mimeType: UploadedImage["mimeType"] }> {
    const row = await this.row(id);
    if (!row || !row.source_path || !row.mime_type) throw notFound();
    return { path: row.source_path, mimeType: row.mime_type };
  }

  async source(id: string): Promise<{ data: Buffer; mimeType: UploadedImage["mimeType"] }> {
    const image = await this.image(id);
    return { data: await this.sources.read(image.path), mimeType: image.mimeType };
  }

  async sourceStream(id: string): Promise<{ body: ReadableStream<Uint8Array>; mimeType: UploadedImage["mimeType"] }> {
    const image = await this.image(id);
    return { body: await this.sources.stream(image.path), mimeType: image.mimeType };
  }

  async beginProcess(id: string, revision: number): Promise<{ record: Recommendation; token: string }> {
    const row = await this.current(id, revision);
    if (row.method === "manual") throw new AppError("MANUAL_FIELDS_PRESERVED", "Manual details are already saved. They will not be overwritten by extraction.", 409);
    if (row.lease_token && row.lease_expires_at && Date.parse(row.lease_expires_at) > Date.now()) throw new AppError("BUSY", "This source is already being processed.", 409, true);
    const token = randomUUID();
    const next = await this.swap(id, revision, { lease_token: token, lease_expires_at: new Date(Date.now() + LEASE_MS).toISOString(), status: "processing", error: null });
    if (!next) throw stale();
    return { record: toRecord(next), token };
  }

  async finishProcess(id: string, revision: number, token: string, candidates: Candidate[]): Promise<Recommendation> {
    const row = await this.current(id, revision);
    if (row.lease_token !== token || !row.lease_expires_at || Date.parse(row.lease_expires_at) < Date.now()) throw new AppError("STALE_PROCESS", "This extraction expired. Reopen the record and retry.", 409, true);
    const next = await this.swap(id, revision, { ...settle(candidates), lease_token: null, lease_expires_at: null, error: null });
    if (!next) throw stale();
    return toRecord(next);
  }

  async failProcess(id: string, revision: number, token: string, message: string): Promise<void> {
    const row = await this.row(id);
    if (!row || row.revision !== revision || row.lease_token !== token) return;
    await this.swap(id, revision, { status: "failed", error: message, lease_token: null, lease_expires_at: null });
  }

  private vectorsTable() { return this.client.from("recommendation_embeddings"); }

  async vectorHashes(): Promise<Map<string, string>> {
    const hashes = new Map<string, string>();
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await this.vectorsTable().select("recommendation_id, content_hash").eq("owner_id", this.owner).order("recommendation_id").range(from, from + PAGE - 1);
      if (error) throw unavailable();
      for (const row of data) hashes.set(row.recommendation_id, row.content_hash);
      if (data.length < PAGE) return hashes;
    }
  }

  async saveVectors(items: VectorInput[]): Promise<void> {
    const ids = items.map(item => item.id).filter(id => UUID.test(id));
    if (!ids.length) return;
    // Only this owner's existing records get a vector; anything else is left out.
    const existing = await this.mine().select("id").eq("owner_id", this.owner).in("id", ids);
    if (existing.error) throw unavailable();
    const mine = new Set(existing.data.map(row => row.id as string));
    const rows = items.filter(item => mine.has(item.id)).map(item => ({ recommendation_id: item.id, owner_id: this.owner, content_hash: item.hash, embedding: Array.from(item.vector), updated_at: new Date().toISOString() }));
    if (!rows.length) return;
    const { error } = await this.vectorsTable().upsert(rows, { onConflict: "recommendation_id" });
    // A record deleted in the meantime no longer needs its vector.
    if (error && error.code !== MISSING_RECORD) throw unavailable();
  }

  async similarities(query: Float32Array): Promise<Map<string, number>> {
    const { data, error } = await this.client.rpc("recommendation_similarities", { query: JSON.stringify(Array.from(query)) });
    if (error) throw unavailable();
    return new Map((data as { recommendation_id: string; similarity: number }[]).map(row => [row.recommendation_id, row.similarity]));
  }
}
