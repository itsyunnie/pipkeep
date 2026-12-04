import { NextResponse } from "next/server";
import type { CaptureInput } from "@/lib/store";
import { getRequestStore } from "@/lib/request-store";
import { cloudEnabled } from "@/lib/cloud";
import { z } from "zod";
import { guard } from "@/lib/http";
import { AppError,captureSchema,MAX_IMAGE_BYTES,validateImageContents } from "@/lib/validation";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const cloudCaptureSchema=captureSchema.extend({uploaded_image:z.object({path:z.string().min(1).max(300),mimeType:z.enum(["image/png","image/jpeg"]),filename:z.string().min(1).max(200)}).strict().optional()});
export async function GET(request:Request){return guard(request,async owner=>{
  const category=new URL(request.url).searchParams.get("category");
  return NextResponse.json({items:(await (await getRequestStore(owner)).list()).filter(r=>!category||r.fields.category===category)});
});}
export async function POST(request:Request){return guard(request,async owner=>{
  if(Number(request.headers.get("content-length")||0)>MAX_IMAGE_BYTES+100000)throw new AppError("TOO_LARGE","Choose a source smaller than 10 MB.",413);
  let input:CaptureInput;
  if(request.headers.get("content-type")?.includes("multipart/form-data")){
    const form=await request.formData();
    input=captureSchema.parse({capture_id:form.get("capture_id"),note:form.get("note")||undefined});
    const image=form.get("image");
    if(image instanceof File&&image.size){if(cloudEnabled())throw new AppError("DIRECT_UPLOAD_REQUIRED","Upload the screenshot before saving its details.",400);if(image.size>MAX_IMAGE_BYTES)throw new AppError("IMAGE_TOO_LARGE","Choose a JPG or PNG smaller than 10 MB.",413);input.image={data:Buffer.from(await image.arrayBuffer()),mimeType:image.type,filename:image.name};}
  }else input=cloudCaptureSchema.parse(await request.json());
  if(input.uploaded_image&&!cloudEnabled())throw new AppError("CLOUD_UPLOAD_REQUIRED","Cloud screenshots need a signed-in cloud library.",400);
  if(input.image)await validateImageContents(input.image.data,input.image.mimeType);
  return NextResponse.json({record:await (await getRequestStore(owner)).create(input)},{status:201});
});}
