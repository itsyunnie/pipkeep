import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError } from "./validation";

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
export async function guard(request:Request,action:()=>Promise<Response>|Response):Promise<Response>{try{assertLocalRequest(request);return await action();}catch(error){return failure(error);}}
