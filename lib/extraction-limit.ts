import { cloudEnabled } from "./cloud";
import { createSupabaseServerClient } from "./supabase-server";
import { AppError } from "./validation";

const unavailable = () => new AppError("USAGE_UNAVAILABLE", "AI usage could not be checked. Your source is saved; try again later.", 503, true);

// Reserve before the model call. A failed/uncertain attempt still counts; never retry the RPC automatically.
export async function claimExtraction(): Promise<void> {
  if (!cloudEnabled()) return;
  const configured = process.env.PIPKEEP_DAILY_EXTRACTION_LIMIT?.trim() || "20";
  if (!/^(?:[1-9]\d?|100)$/.test(configured)) throw unavailable();
  let allowed: unknown;
  try {
    const client = await createSupabaseServerClient();
    const { data, error } = await client.rpc("claim_extraction", { daily_limit: Number(configured) }).abortSignal(AbortSignal.timeout(5_000));
    if (error || typeof data !== "boolean") throw unavailable();
    allowed = data;
  } catch { throw unavailable(); }
  if (!allowed) throw new AppError("EXTRACTION_LIMIT", "Today's AI extraction limit is reached. It resets at 00:00 UTC. Your source is saved; add the details manually.", 429);
}
