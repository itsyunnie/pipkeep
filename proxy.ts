import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { cloudEnabled, supabaseConfig } from "./lib/cloud";

export async function proxy(request: NextRequest) {
  const saved: { name: string; value: string; options: CookieOptions }[] = [];
  const extraHeaders: Record<string, string> = {};
  const finish = (response: NextResponse) => {
    saved.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
    Object.entries(extraHeaders).forEach(([key, value]) => response.headers.set(key, value));
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
    response.headers.set("Pragma", "no-cache");
    response.headers.set("Expires", "0");
    return response;
  };
  try {
    if (!cloudEnabled()) return NextResponse.next();
    const { url, key } = supabaseConfig();
    const client = createServerClient(url, key, {
      cookieOptions: { httpOnly: true, sameSite: "lax", secure: !!process.env.VERCEL || request.nextUrl.protocol === "https:", path: "/" },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(values, cacheHeaders) {
          values.forEach(({ name, value, options }) => { request.cookies.set(name, value); saved.push({ name, value, options }); });
          Object.assign(extraHeaders, cacheHeaders);
        },
      },
    });
    // Refresh before rendering, and forward the new cookies to the route as well as the browser.
    const { data, error } = await client.auth.getUser();
    if (error && (!error.status || error.status === 429 || error.status >= 500)) return finish(NextResponse.json({ error: { code: "AUTH_UNAVAILABLE", message: "Sign-in could not be checked. Please try again.", retryable: true } }, { status: 503 }));
    if (!data.user && request.nextUrl.pathname === "/") return finish(NextResponse.redirect(new URL("/login", request.url)));
    return finish(NextResponse.next({ request: { headers: request.headers } }));
  } catch {
    return finish(NextResponse.json({ error: { code: "CLOUD_UNAVAILABLE", message: "The cloud library is temporarily unavailable.", retryable: true } }, { status: 503 }));
  }
}
export const config = { matcher: ["/", "/login", "/api/:path*"] };
