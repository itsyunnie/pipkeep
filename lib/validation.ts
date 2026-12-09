import { z } from "zod";
import sharp from "sharp";
import { FIELD_KEYS, type Fields } from "./types";

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_PIXELS = 16_000_000;
export const MAX_NOTE_LENGTH = 12000;
export class AppError extends Error {
  constructor(public code: string, message: string, public status = 400, public retryable = false) { super(message); }
}
const shortField = z.string().trim().max(200).nullable();
export const fieldsSchema = z.object({ item: shortField, recommender: shortField, location: shortField, category: shortField, reason: z.string().trim().max(2000).nullable() }).strict();
export const captureSchema = z.object({ capture_id: z.string().uuid(), note: z.string().trim().max(MAX_NOTE_LENGTH).optional(), fields: fieldsSchema.optional() }).strict();
export const patchSchema = z.object({ revision: z.number().int().positive(), fields: fieldsSchema, candidate_index: z.number().int().min(0).max(7).optional() }).strict();
export const candidateSaveSchema = z.object({ revision: z.number().int().positive(), candidate_index: z.number().int().min(0).max(7) }).strict();
export const revisionSchema = z.object({ revision: z.number().int().positive() }).strict();
export const searchSchema = z.object({ query: z.string().trim().min(1).max(500), category: z.string().trim().max(200).optional() }).strict();
export function normalizeFields(fields: Fields): Fields {
  return Object.fromEntries(FIELD_KEYS.map(key => [key, fields[key]?.trim() || null])) as Fields;
}
export function validateImage(data: Buffer, claimedType: string): "image/png" | "image/jpeg" {
  if (data.length > MAX_IMAGE_BYTES) throw new AppError("IMAGE_TOO_LARGE", "Choose a JPG or PNG smaller than 10 MB.", 413);
  const png = data.length >= 45 && data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && data.toString("ascii",12,16)==="IHDR";
  const jpeg = data.length >= 32 && data[0] === 255 && data[1] === 216 && data[2] === 255;
  const actual = png ? "image/png" : jpeg ? "image/jpeg" : null;
  if (!actual || actual !== claimedType) throw new AppError("INVALID_IMAGE", "This file is not a supported JPG or PNG image.", 415);
  return actual;
}

/** Decode a bounded thumbnail to validate contents; persist the untouched input bytes. */
export async function validateImageContents(data: Buffer, claimedType: string): Promise<"image/png" | "image/jpeg"> {
  const actual = validateImage(data, claimedType);
  try {
    const decoder = sharp(data, { limitInputPixels: MAX_IMAGE_PIXELS, failOn: "warning" });
    const metadata = await decoder.metadata();
    const expectedFormat = actual === "image/png" ? "png" : "jpeg";
    if (metadata.format !== expectedFormat || !metadata.width || !metadata.height || metadata.width * metadata.height > MAX_IMAGE_PIXELS) {
      throw new Error("Invalid image dimensions or format");
    }
    await decoder.resize({ width: 64, height: 64, fit: "inside", withoutEnlargement: true }).png().toBuffer();
    return actual;
  } catch {
    throw new AppError("INVALID_IMAGE", "This image could not be read. Choose a complete JPG or PNG with no more than 16 million pixels.", 415);
  }
}
