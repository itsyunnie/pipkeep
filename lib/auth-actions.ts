import { NextResponse } from "next/server";
import { z } from "zod";
import { cloudEnabled } from "./cloud";
import { createSupabaseServerClient } from "./supabase-server";
import { assertRequest, failure, privateResponse } from "./http";
import { AppError } from "./validation";

const credentials = z.object({ email: z.email().max(254), password: z.string().min(8, "Use at least 8 characters.").max(128) }).strict();
export async function authAction(request: Request, action: "signin" | "signup" | "signout") {
  try {
    assertRequest(request);
    if (!cloudEnabled()) throw new AppError("AUTH_UNAVAILABLE", "Sign-in is available in the cloud library.", 404);
    const client = await createSupabaseServerClient();
    if (action === "signout") {
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) throw new AppError("AUTH_UNAVAILABLE", "Sign-out could not finish. Please try again.", 503, true);
      return privateResponse(NextResponse.json({ signed_out: true }));
    }
    const body = credentials.parse(await request.json());
    const { data, error } = action === "signup" ? await client.auth.signUp(body) : await client.auth.signInWithPassword(body);
    if (error) {
      if (error.status === 429) throw new AppError("AUTH_RATE_LIMIT", "Too many attempts. Please wait a little and try again.", 429, true);
      if (!error.status || error.status >= 500) throw new AppError("AUTH_UNAVAILABLE", "Sign-in is temporarily unavailable. Please try again.", 503, true);
      throw new AppError("AUTH_FAILED", action === "signup" ? "An account could not be created. Check your details or try signing in." : "Email or password did not match. Please try again.", 400);
    }
    return privateResponse(NextResponse.json({ confirmation_required: !data.session }, { status: data.session ? 200 : 202 }));
  } catch (error) { return privateResponse(failure(error)); }
}
