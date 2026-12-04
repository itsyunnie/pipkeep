import { NextResponse } from "next/server";
import { type CaptureInput } from "@/lib/store";
import { getRequestStore } from "@/lib/request-store";
import { guard } from "@/lib/http";
import { AppError,captureSchema,MAX_IMAGE_BYTES,validateImageContents } from "@/lib/validation";
export const runtime="nodejs";
export const dynamic="force-dynamic";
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
    if(image instanceof File&&image.size){if(image.size>MAX_IMAGE_BYTES)throw new AppError("IMAGE_TOO_LARGE","Choose a JPG or PNG smaller than 10 MB.",413);input.image={data:Buffer.from(await image.arrayBuffer()),mimeType:image.type,filename:image.name};}
  }else input=captureSchema.parse(await request.json());
  if(input.image)await validateImageContents(input.image.data,input.image.mimeType);
  return NextResponse.json({record:await (await getRequestStore(owner)).create(input)},{status:201});
});}
