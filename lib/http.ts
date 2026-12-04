import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError } from "./validation";
import { currentOwner } from "./auth";
import { cloudEnabled, supabaseConfig } from "./cloud";

export function assertLocalRequest(request:Request){
  const target=new URL(request.url), host=request.headers.get("host")||target.host;
  if(!/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host))throw new AppError("LOCAL_ONLY","This Alpha is available on this computer only.",403);
  const origin=request.headers.get("origin");
  if(origin){let source:URL;try{source=new URL(origin);}catch{throw new AppError("FORBIDDEN_ORIGIN","This request origin is not allowed.",403);}if(source.host!==host||source.protocol!==target.protocol)throw new AppError("FORBIDDEN_ORIGIN","This request origin is not allowed.",403);}
  if(request.headers.get("sec-fetch-site")==="cross-site")throw new AppError("FORBIDDEN_ORIGIN","This request origin is not allowed.",403);
}
export function failure(error:unknown):NextResponse {
  if(error instanceof AppError)return NextResponse.json({error:{code:error.code,message:error.message,retryable:error.retryable}},{status:error.status});
  if(error instanceof ZodError)return NextResponse.json({error:{code:"INVALID_INPUT",message:error.issues.map(i=>`${i.path.join(".")||"Input"}: ${i.message}`).join("; "),retryable:false}},{status:400});
  if(error instanceof SyntaxError)return NextResponse.json({error:{code:"INVALID_JSON",message:"The request could not be read. Try again.",retryable:false}},{status:400});
  return NextResponse.json({error:{code:"INTERNAL_ERROR",message:"Something could not be saved. Please try again.",retryable:true}},{status:500});
}
export function assertRequest(request: Request) {
  if (!cloudEnabled()) return assertLocalRequest(request);
  supabaseConfig();
  const target = new URL(request.url), origin = request.headers.get("origin");
  const publicOrigin = `${target.protocol}//${request.headers.get("host") || target.host}`;
  if ((origin && origin !== publicOrigin) || request.headers.get("sec-fetch-site") === "cross-site") throw new AppError("FORBIDDEN_ORIGIN", "This request origin is not allowed.", 403);
}
export function privateResponse<T extends Response>(response: T): T {
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Pragma", "no-cache"); response.headers.set("Expires", "0");
  return response;
}
// Every route verifies the owner before opening a store.
export async function guard(request:Request,action:(owner:string)=>Promise<Response>|Response):Promise<Response>{try{assertRequest(request);return privateResponse(await action(await currentOwner(request)));}catch(error){return privateResponse(failure(error));}}
