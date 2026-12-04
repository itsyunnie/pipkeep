import { getRequestStore } from "@/lib/request-store";
import { guard } from "@/lib/http";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request,context:{params:Promise<{id:string}>}){return guard(request,async owner=>{
  const store=await getRequestStore(owner),id=(await context.params).id;
  const source=store.sourceStream?await store.sourceStream(id):await store.source(id);
  const body="body" in source?source.body:new Uint8Array(source.data);
  return new Response(body,{headers:{"Content-Type":source.mimeType,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Disposition":"inline"}});
});}
