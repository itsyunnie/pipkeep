import { NextResponse } from "next/server";
import { getRequestStore } from "@/lib/request-store";
import { revisionSchema,AppError } from "@/lib/validation";
import { guard } from "@/lib/http";
import { extractSource } from "@/lib/extraction";
import { claimExtraction } from "@/lib/extraction-limit";
export const runtime="nodejs";
// Allow the separate source-download, quota and model timeouts to finish before Vercel stops the route.
export const maxDuration=120;
export async function POST(request:Request,context:{params:Promise<{id:string}>}){return guard(request,async owner=>{
  const {revision}=revisionSchema.parse(await request.json());const id=(await context.params).id;
  if(!process.env.ANTHROPIC_API_KEY?.trim())throw new AppError("AI_UNAVAILABLE","AI extraction is not connected. Your source is saved; add the details manually.",503);
  const store=await getRequestStore(owner);
  const saved=await store.get(id);
  const image=saved.source.kind==="image"?await store.source(id):undefined;
  // Download the immutable original before starting the model lease. The revision is checked again here.
  const {record,token}=await store.beginProcess(id,revision);
  try{
    await claimExtraction();
    const result=await extractSource({note:record.source.original_note,image});
    const updated=await store.finishProcess(id,record.revision,token,result.candidates);
    return NextResponse.json({record:updated,candidates:updated.candidates});
  }catch(error){
    const message=error instanceof AppError && error.code==="EXTRACTION_LIMIT"?error.message:"Extraction could not finish. Your original source is saved. Retry or enter the details manually.";
    await store.failProcess(id,record.revision,token,message);
    if(error instanceof AppError)throw error;
    throw new AppError("EXTRACTION_FAILED",message,503,true);
  }
});}
