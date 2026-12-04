import { LOCAL_OWNER } from "./types";
import { AppError } from "./validation";
import { cloudEnabled } from "./cloud";
import { createSupabaseServerClient } from "./supabase-server";

export async function signedInUser() {
  const client = await createSupabaseServerClient();
  const { data, error } = await client.auth.getUser();
  if (error && (!error.status || error.status === 429 || error.status >= 500)) throw new AppError("AUTH_UNAVAILABLE", "Sign-in could not be checked. Please try again.", 503, true);
  return error ? null : data.user;
}

// The server verifies the session. IDs supplied in request headers or bodies are never identities.
export async function currentOwner(request: Request): Promise<string> {
  void request;
  if (!cloudEnabled()) return LOCAL_OWNER;
  const user = await signedInUser();
  if (!user) throw new AppError("UNAUTHENTICATED", "Please sign in to open your library.", 401);
  return user.id;
}
