import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { searchLibrary } from "@/lib/hybrid-search";
import { searchSchema } from "@/lib/validation";
import { guard } from "@/lib/http";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:Request){return guard(request,async owner=>{const {query,category}=searchSchema.parse(await request.json());return NextResponse.json(await searchLibrary(getStore(owner),query,category));});}
