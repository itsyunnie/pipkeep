import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError, MAX_IMAGE_BYTES, validateImageContents } from "./validation";

export type UploadedImage = { path: string; mimeType: "image/png" | "image/jpeg"; filename: string };
export type UploadRequest = { capture_id: string; mimeType: string; filename: string; size: number };
export type SignedUpload = { path: string; signedUrl: string; token: string };
export const SOURCE_BUCKET = "sources";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const unavailable = () => new AppError("STORAGE_UNAVAILABLE", "The original screenshot could not be reached. Please try again.", 503, true);
const invalidPath = () => new AppError("INVALID_UPLOAD", "This upload does not belong to this capture. Upload the screenshot again.", 400);
const tooLarge = () => new AppError("IMAGE_TOO_LARGE", "Choose a JPG or PNG smaller than 10 MB.", 413);
const mime = (value: string): UploadedImage["mimeType"] => {
  if (value !== "image/png" && value !== "image/jpeg") throw new AppError("INVALID_IMAGE", "Choose a JPG or PNG image.", 415);
  return value;
};
const filename = (value: string) => value.replace(/\\/g, "/").split("/").pop()!.replace(/\0/g, "").slice(0, 200) || "screenshot";

export function ownedUpload(image: UploadedImage, owner: string, captureId: string): UploadedImage {
  const type = mime(image.mimeType), parts = image.path.split("/"), extension = type === "image/png" ? ".png" : ".jpg";
  if (!UUID.test(owner) || !UUID.test(captureId) || parts.length !== 3 || parts[0] !== owner.toLowerCase() || parts[1] !== captureId.toLowerCase() || !parts[2].endsWith(extension) || !UUID.test(parts[2].slice(0, -extension.length))) throw invalidPath();
  return { path: image.path, mimeType: type, filename: filename(image.filename) };
}

// The signed download URL stays on the server. Only its bytes leave the source route.
export class CloudSources {
  constructor(private client: SupabaseClient, private owner: string) {}
  private bucket() { return this.client.storage.from(SOURCE_BUCKET); }

  async prepareUpload(input: UploadRequest): Promise<SignedUpload> {
    const type = mime(input.mimeType);
    if (!UUID.test(this.owner) || !UUID.test(input.capture_id)) throw invalidPath();
    if (!Number.isSafeInteger(input.size) || input.size < 1) throw new AppError("INVALID_IMAGE", "Choose a nonempty JPG or PNG image.", 415);
    if (input.size > MAX_IMAGE_BYTES) throw tooLarge();
    const path = `${this.owner.toLowerCase()}/${input.capture_id.toLowerCase()}/${randomUUID()}.${type === "image/png" ? "png" : "jpg"}`;
    const { data, error } = await this.bucket().createSignedUploadUrl(path, { upsert: false });
    if (error || !data) throw unavailable();
    return { path, signedUrl: data.signedUrl, token: data.token };
  }

  async stream(path: string): Promise<ReadableStream<Uint8Array>> {
    const { data, error } = await this.bucket().createSignedUrl(path, 60);
    if (error || !data) throw unavailable();
    let response: Response;
    try { response = await fetch(data.signedUrl, { cache: "no-store", signal: AbortSignal.timeout(15_000) }); }
    catch { throw unavailable(); }
    if (!response.ok || !response.body) throw unavailable();
    if (Number(response.headers.get("content-length")) > MAX_IMAGE_BYTES) { await response.body.cancel(); throw tooLarge(); }
    const reader = response.body.getReader();
    let size = 0;
    return new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const chunk = await reader.read();
          if (chunk.done) { controller.close(); return; }
          size += chunk.value.byteLength;
          if (size > MAX_IMAGE_BYTES) { await reader.cancel(); controller.error(tooLarge()); return; }
          controller.enqueue(chunk.value);
        } catch { controller.error(unavailable()); }
      },
      async cancel(reason) { await reader.cancel(reason); },
    });
  }

  async read(path: string): Promise<Buffer> {
    return Buffer.from(await new Response(await this.stream(path)).arrayBuffer());
  }

  async validate(image: UploadedImage, captureId: string): Promise<UploadedImage> {
    const owned = ownedUpload(image, this.owner, captureId);
    await validateImageContents(await this.read(owned.path), owned.mimeType);
    return owned;
  }

  async remove(path: string): Promise<void> {
    const { error } = await this.bucket().remove([path]);
    if (error) throw unavailable();
    // Storage can return an empty successful deletion when RLS refuses it. Keep the tombstone until absence is confirmed.
    const remaining = await this.bucket().exists(path);
    if (remaining.data !== false) throw unavailable();
  }
}
