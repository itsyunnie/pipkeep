import { api, jsonBody } from "./api";

export type UploadTicket = { path: string; signedUrl: string; token: string; complete?: boolean; expired?: boolean };

export async function prepareCloudUpload(file: File, captureId: string): Promise<UploadTicket> {
  return api<UploadTicket>("/api/uploads", {
    method: "POST",
    ...jsonBody({ capture_id: captureId, mimeType: file.type, filename: file.name, size: file.size }),
  });
}

export async function uploadCloudImage(file: File, ticket: UploadTicket): Promise<void> {
  if (ticket.complete) return;
  // Only image bytes go to this scoped upload URL. App cookies stay on our origin.
  const response = await fetch(ticket.signedUrl, {
    method: "PUT", body: file, credentials: "omit", signal: AbortSignal.timeout(65_000),
    headers: { "Content-Type": file.type, "Cache-Control": "max-age=0", "x-upsert": "false" },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    // A retry after a lost upload response may find the same non-overwritable object.
    // Finalization still decodes and verifies it before acknowledging a saved record.
    if (response.status !== 409 && String(body?.statusCode) !== "409") {
      if (response.status === 401 || response.status === 403) ticket.expired = true;
      throw new Error("The screenshot could not finish uploading. Please try saving again.");
    }
  }
  ticket.complete = true;
}
