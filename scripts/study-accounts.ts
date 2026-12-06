// Makes and removes the accounts for the five-user study (docs/user-study.md).
//   pnpm study:accounts create   one account per participant slot plus a practice account, each with the fixed library
//   pnpm study:accounts remove   deletes those accounts, their records and any screenshots they uploaded
// Sign-in details are written to .data/study/accounts.json, which is never committed. Nothing secret is printed.
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

type LibraryRecord = { id: string; item: string; recommender: string; location: string; category: string; reason: string; note: string };
type Account = { slot: string; email: string; password: string; user_id: string; records: Record<string, string> };

const SLOTS = ["practice", "p01", "p02", "p03", "p04", "p05"];
const FILE = resolve(process.cwd(), ".data/study/accounts.json");
const LIBRARY = resolve(process.cwd(), "evals/acceptance/study/library.json");

// The rows one account's library is made of. Inserted oldest first, so the library lists s16 at the top for everyone.
export function libraryRows(library: LibraryRecord[], owner: string, startedAt: number) {
  return library.map((record, i) => ({
    owner_id: owner, capture_id: randomUUID(), revision: 1, status: "ready", index_status: "ready",
    fields: { item: record.item, recommender: record.recommender, location: record.location, category: record.category, reason: record.reason },
    source_kind: "note", original_note: record.note, method: "manual", candidates: [], is_sample: true,
    created_at: new Date(startedAt + i).toISOString(), updated_at: new Date(startedAt + i).toISOString(),
  }));
}

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim(), secret = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !secret) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local first.");
  return createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}
const fail = (step: string, error: { message: string } | null) => { if (error) throw new Error(`${step}: ${error.message}`); };

async function create() {
  if (existsSync(FILE)) throw new Error("Study accounts already exist. Run `pnpm study:accounts remove` before making new ones.");
  const admin = adminClient();
  const library = (JSON.parse(readFileSync(LIBRARY, "utf8")) as { records: LibraryRecord[] }).records;
  const accounts: Account[] = [];
  // Written after every step, so a failure halfway can still be cleaned up with `remove`.
  const save = () => { mkdirSync(dirname(FILE), { recursive: true, mode: 0o700 }); writeFileSync(FILE, JSON.stringify({ created_at: new Date().toISOString(), accounts }, null, 2), { mode: 0o600 }); };
  for (const slot of SLOTS) {
    const email = `pipkeep-study-${slot}-${randomBytes(4).toString("hex")}@example.com`, password = randomBytes(18).toString("base64url");
    const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    fail(`create ${slot}`, made.error);
    const account: Account = { slot, email, password, user_id: made.data.user!.id, records: {} };
    accounts.push(account);
    save();
    const saved = await admin.from("recommendations").insert(libraryRows(library, account.user_id, Date.now())).select("id, fields");
    fail(`library for ${slot}`, saved.error);
    const byName = new Map((saved.data ?? []).map(row => [(row.fields as { item: string }).item, row.id as string]));
    account.records = Object.fromEntries(library.map(record => [record.id, byName.get(record.item)!]));
    save();
  }
  console.log(`Made ${accounts.length} accounts, each with ${library.length} records. Sign-in details are in .data/study/accounts.json.`);
}

async function remove() {
  if (!existsSync(FILE)) { console.log("No study accounts are recorded on this machine."); return; }
  const admin = adminClient();
  const { accounts } = JSON.parse(readFileSync(FILE, "utf8")) as { accounts: Account[] };
  for (const account of accounts) {
    // Screenshots are stored as owner/capture/file. They are not removed with the user, so they go first.
    const captures = await admin.storage.from("sources").list(account.user_id, { limit: 1000 });
    fail(`list files for ${account.slot}`, captures.error);
    for (const capture of captures.data ?? []) {
      const files = await admin.storage.from("sources").list(`${account.user_id}/${capture.name}`, { limit: 1000 });
      fail(`list files for ${account.slot}`, files.error);
      const paths = (files.data ?? []).map(file => `${account.user_id}/${capture.name}/${file.name}`);
      if (paths.length) fail(`remove files for ${account.slot}`, (await admin.storage.from("sources").remove(paths)).error);
    }
    const gone = await admin.auth.admin.deleteUser(account.user_id);
    if (gone.error && gone.error.status !== 404) fail(`delete ${account.slot}`, gone.error);
  }
  rmSync(FILE);
  console.log(`Removed ${accounts.length} study accounts with their records and screenshots.`);
}

if (process.argv[1]?.endsWith("study-accounts.ts")) {
  const command = process.argv[2];
  (command === "create" ? create() : command === "remove" ? remove() : Promise.reject(new Error("Use `create` or `remove`.")))
    .catch(error => { console.error(error instanceof Error ? error.message : "Failed."); process.exitCode = 1; });
}
