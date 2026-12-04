import { getRequestStore } from "@/lib/request-store";
import { guard } from "@/lib/http";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request,context:{params:Promise<{id:string}>}){return guard(request,async owner=>{const {data,mimeType}=await (await getRequestStore(owner)).source((await context.params).id);return new Response(new Uint8Array(data),{headers:{"Content-Type":mimeType,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Disposition":"inline"}});});}
