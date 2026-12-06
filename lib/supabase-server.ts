import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { supabaseConfig } from "./cloud";

export async function createSupabaseServerClient() {
  const { url, key } = supabaseConfig();
  const jar = await cookies();
  const incoming = await headers();
  return createServerClient(url, key, {
    cookieOptions: { httpOnly: true, sameSite: "lax", secure: !!process.env.VERCEL || incoming.get("x-forwarded-proto") === "https", path: "/" },
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        // Server Components cannot set cookies. The proxy refreshes them before rendering.
        try { values.forEach(({ name, value, options }) => jar.set(name, value, options)); } catch { /* Read-only render. */ }
      },
    },
  });
}
