import { NextResponse } from "next/server";
import { z } from "zod";
import { guard } from "@/lib/http";
import { getRequestStore } from "@/lib/request-store";
import { AppError, MAX_IMAGE_BYTES } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const uploadSchema = z.object({
  capture_id: z.string().uuid(), filename: z.string().min(1).max(200),
  mimeType: z.enum(["image/png", "image/jpeg"]), size: z.number().int().positive().max(MAX_IMAGE_BYTES),
}).strict();

export async function POST(request: Request) {
  return guard(request, async owner => {
    if (Number(request.headers.get("content-length") || 0) > 2048) throw new AppError("TOO_LARGE", "Send the screenshot details first.", 413);
    const input = uploadSchema.parse(await request.json());
    const store = await getRequestStore(owner);
    if (!store.prepareUpload) throw new AppError("LOCAL_UPLOAD", "Save the screenshot directly in local mode.", 400);
    return NextResponse.json(await store.prepareUpload(input));
  });
}
