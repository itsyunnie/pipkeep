import { cloudEnabled } from "./cloud";
import { getStore, type Store } from "./store";
import { SupabaseStore } from "./supabase-store";
import { createSupabaseServerClient } from "./supabase-server";

// Called after guard verifies the owner. A new user-session client is made for each request.
export async function getRequestStore(owner: string): Promise<Store> {
  if (!cloudEnabled()) return getStore(owner);
  return new SupabaseStore(await createSupabaseServerClient(), owner);
}
