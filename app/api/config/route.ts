import { NextResponse } from "next/server";
import { guard } from "@/lib/http";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request){return guard(request,()=>NextResponse.json({mode:"local",ai_enabled:!!process.env.ANTHROPIC_API_KEY?.trim(),search_mode:"keyword",storage:"sqlite"}));}
