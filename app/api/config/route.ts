import { NextResponse } from "next/server";
import { cloudEnabled } from "@/lib/cloud";
import { guard } from "@/lib/http";
import { embeddingsEnabled } from "@/lib/embeddings";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request){return guard(request,()=>NextResponse.json({mode:cloudEnabled()?"cloud":"local",ai_enabled:!!process.env.ANTHROPIC_API_KEY?.trim(),search_mode:embeddingsEnabled()?"hybrid":"keyword",storage:cloudEnabled()?"supabase":"sqlite"}));}
