import { NextResponse } from "next/server";
import { getRequestStore } from "@/lib/request-store";
import { guard } from "@/lib/http";
import { patchSchema } from "@/lib/validation";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,context:Context){return guard(request,async owner=>NextResponse.json({record:await (await getRequestStore(owner)).get((await context.params).id)}));}
export async function PATCH(request:Request,context:Context){return guard(request,async owner=>{const body=patchSchema.parse(await request.json());return NextResponse.json({record:await (await getRequestStore(owner)).update((await context.params).id,body.revision,body.fields,body.candidate_index)});});}
export async function DELETE(request:Request,context:Context){return guard(request,async owner=>{await (await getRequestStore(owner)).delete((await context.params).id);return new Response(null,{status:204});});}
