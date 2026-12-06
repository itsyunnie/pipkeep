import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secret = process.env.SUPABASE_SECRET_KEY;
const enabled = process.env.PIPKEEP_LIVE_USAGE_TESTS === "1" && !!url && !!publishable && !!secret;

// Explicit opt-in only: this creates and removes two disposable users on the named shared project.
it.skipIf(!enabled)("shares the hosted allowance across concurrent clients and isolates two users", async () => {
  const admin = createClient(url!, secret!, { auth: { persistSession: false, autoRefreshToken: false } });
  const users: string[] = [];
  const as = (token: string) => createClient(url!, publishable!, {
    auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const user = async () => {
    const email = `pipkeep-usage-${randomUUID()}@example.com`, password = randomUUID();
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    expect(created.error).toBeNull(); expect(created.data.user).not.toBeNull();
    users.push(created.data.user!.id);
    const client = createClient(url!, publishable!, { auth: { persistSession: false, autoRefreshToken: false } });
    const signed = await client.auth.signInWithPassword({ email, password });
    expect(signed.error).toBeNull(); expect(signed.data.session).not.toBeNull();
    return { id: created.data.user!.id, token: signed.data.session!.access_token };
  };
  try {
    const a = await user(), b = await user();
    // Every call gets a new client. There is no process-local counter to serialize or remember these claims.
    const replies = await Promise.all(Array.from({ length: 12 }, () => as(a.token).rpc("claim_extraction", { daily_limit: 3 })));
    for (const reply of replies) expect(reply.error).toBeNull();
    expect(replies.filter(reply => reply.data === true)).toHaveLength(3);
    expect(replies.filter(reply => reply.data === false)).toHaveLength(9);
    const later = await as(a.token).rpc("claim_extraction", { daily_limit: 3 });
    expect(later.error).toBeNull(); expect(later.data).toBe(false);
    const own = await as(a.token).from("extraction_usage").select("owner_id,calls");
    expect(own.error).toBeNull(); expect(own.data).toEqual([{ owner_id: a.id, calls: 3 }]);
    const hidden = await as(b.token).from("extraction_usage").select("owner_id,calls");
    expect(hidden.error).toBeNull(); expect(hidden.data).toEqual([]);
    const other = await as(b.token).rpc("claim_extraction", { daily_limit: 1 });
    expect(other.error).toBeNull(); expect(other.data).toBe(true);
    expect((await as(b.token).rpc("claim_extraction", { daily_limit: 1 })).data).toBe(false);
    expect((await as(a.token).from("extraction_usage").update({ calls: 1 }).eq("owner_id", a.id)).error).not.toBeNull();
    expect((await as(a.token).from("extraction_usage").delete().eq("owner_id", a.id)).error).not.toBeNull();
  } finally {
    const cleanup = await Promise.allSettled(users.map(id => admin.auth.admin.deleteUser(id)));
    for (const removed of cleanup) {
      expect(removed.status).toBe("fulfilled");
      if (removed.status === "fulfilled") expect(removed.value.error).toBeNull();
    }
  }
}, 60_000);
