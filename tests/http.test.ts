import { describe, expect, it } from "vitest";
import { assertLocalRequest, failure } from "../lib/http";
import { AppError } from "../lib/validation";
describe("local request boundary",()=>{
  it("accepts same-origin local requests",()=>{expect(()=>assertLocalRequest(new Request("http://localhost:3000/api/recommendations",{headers:{host:"localhost:3000",origin:"http://localhost:3000"}}))).not.toThrow();});
  it("rejects foreign origins and DNS-rebinding hosts",()=>{expect(()=>assertLocalRequest(new Request("http://localhost:3000/api/recommendations",{headers:{host:"localhost:3000",origin:"https://attacker.example"}}))).toThrow();expect(()=>assertLocalRequest(new Request("http://evil.example/api/recommendations",{headers:{host:"evil.example"}}))).toThrow();});
  it("rejects opaque and cross-site browser requests",()=>{expect(()=>assertLocalRequest(new Request("http://localhost:3000/api/recommendations",{headers:{origin:"null"}}))).toThrow();expect(()=>assertLocalRequest(new Request("http://localhost:3000/api/recommendations",{headers:{"sec-fetch-site":"cross-site"}}))).toThrow();});
  it("returns structured errors without internal secret details",async()=>{expect(await failure(new Error("secret-key-fake")).text()).not.toContain("secret-key");const r=failure(new AppError("STALE","Reload",409,true));expect(r.status).toBe(409);expect(await r.json()).toEqual({error:{code:"STALE",message:"Reload",retryable:true}});});
});
