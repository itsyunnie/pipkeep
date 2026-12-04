import { NextResponse } from "next/server";
import { getRequestStore } from "@/lib/request-store";
import { rankRecords } from "@/lib/search";
import { searchSchema } from "@/lib/validation";
import { guard } from "@/lib/http";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:Request){return guard(request,async owner=>{const {query,category}=searchSchema.parse(await request.json());return NextResponse.json(rankRecords(await (await getRequestStore(owner)).list(),query,category));});}
