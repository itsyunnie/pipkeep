import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { guard } from "@/lib/http";
import { patchSchema } from "@/lib/validation";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,context:Context){return guard(request,async()=>NextResponse.json({record:getStore().get((await context.params).id)}));}
export async function PATCH(request:Request,context:Context){return guard(request,async()=>{const body=patchSchema.parse(await request.json());return NextResponse.json({record:getStore().update((await context.params).id,body.revision,body.fields)});});}
export async function DELETE(request:Request,context:Context){return guard(request,async()=>{getStore().delete((await context.params).id);return new Response(null,{status:204});});}
