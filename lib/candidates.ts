import { createHash } from "node:crypto";
import { FIELD_KEYS, type Candidate, type Recommendation } from "./types";
import type { Store } from "./store";
import { AppError } from "./validation";

// UUID v5: this source is the namespace, and a particular retained suggestion is the name.
// The capture stays stable across reopening, retries, field edits and different app instances.
export function candidateCaptureId(record: Recommendation, index: number, candidate: Candidate): string {
  const name = JSON.stringify([index, FIELD_KEYS.map(key => candidate.fields[key]), candidate.evidence]);
  const bytes = createHash("sha1").update(Buffer.from(record.id.replaceAll("-", ""), "hex")).update(name).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function saveAdditionalCandidate(store: Store, id: string, revision: number, index: number): Promise<Recommendation> {
  // The request names a stored suggestion; it cannot supply another owner's source or replacement fields.
  const original = await store.get(id);
  if (original.revision !== revision) throw new AppError("STALE_REVISION", "This recommendation changed. Reload it before saving another suggestion.", 409, true);
  const candidate = original.candidates[index];
  if (original.method !== "manual" || !Number.isInteger(index) || !candidate?.positive || !candidate.fields.item) throw new AppError("INVALID_CANDIDATE", "Choose a saved positive suggestion first.", 400);
  const note = original.source.original_note;
  if (original.source.kind !== "note" || !note) throw new AppError("REUPLOAD_SCREENSHOT", "Add the original screenshot again to keep another suggestion.", 400);
  return store.create({ capture_id: candidateCaptureId(original, index, candidate), note, fields: candidate.fields, is_sample: original.is_sample });
}
