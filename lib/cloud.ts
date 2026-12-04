import { AppError } from "./validation";

const unavailable = () => new AppError("CLOUD_UNAVAILABLE", "The cloud library is not configured. Please try again later.", 503);

export function cloudEnabled(): boolean {
  const mode = process.env.PIPKEEP_STORAGE?.trim();
  if (mode && mode !== "local" && mode !== "supabase") throw unavailable();
  if (process.env.VERCEL && mode === "local") throw unavailable();
  return mode === "supabase" || !!process.env.VERCEL;
}

export function supabaseConfig(): { url: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key || key.startsWith("sb_secret_")) throw unavailable();
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname))) throw unavailable();
    if (parsed.username || parsed.password) throw unavailable();
    if (key.split(".").length === 3 && JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString()).role !== "anon") throw unavailable();
  } catch { throw unavailable(); }
  return { url, key };
}
