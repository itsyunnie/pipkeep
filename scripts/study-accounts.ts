// Makes and removes the accounts for the five-user study (docs/user-study.md).
//   pnpm study:accounts create   one account per participant slot plus a practice account, each with the fixed library
//   pnpm study:accounts remove   deletes those accounts, their records and any screenshots they uploaded
// Sign-in details are written to .data/study/accounts.json, which is never committed. Nothing secret is printed.
import { randomBytes, randomUUID } from "node:crypto";
import { closeSync, existsSync, fsyncSync, linkSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { z } from "zod";

type LibraryRecord = { id: string; item: string; recommender: string; location: string; category: string; reason: string; note: string };

const SLOTS = ["practice", "p01", "p02", "p03", "p04", "p05"];
const FILE = resolve(process.cwd(), ".data/study/accounts.json");
const LIBRARY = resolve(process.cwd(), "evals/acceptance/study/library.json");
const journalSchema = z.object({
  version: z.literal(1), project: z.string(), run_id: z.uuid(), created_at: z.string(),
  accounts: z.array(z.object({
    slot: z.enum(["practice", "p01", "p02", "p03", "p04", "p05"]),
    email: z.string(), password: z.string().min(1), user_id: z.uuid().nullable(),
    records: z.record(z.string(), z.string()), attempted: z.boolean(), removed: z.boolean(),
  }).strict()).min(1),
}).strict().superRefine((journal, ctx) => {
  const fail = () => ctx.addIssue({ code: "custom", message: "Invalid account journal" });
  if (new Set(journal.accounts.map(a => a.slot)).size !== journal.accounts.length) fail();
  if (new Set(journal.accounts.map(a => a.email)).size !== journal.accounts.length) fail();
  const ids = journal.accounts.flatMap(a => a.user_id ? [a.user_id] : []);
  if (new Set(ids).size !== ids.length) fail();
  for (const a of journal.accounts) if (!new RegExp(`^pipkeep-study-${a.slot}-[a-f0-9]{16}@example\\.com$`).test(a.email)) fail();
});
type Journal = z.infer<typeof journalSchema>;
type Account = Journal["accounts"][number];
type StudyClient = Pick<SupabaseClient, "auth" | "storage" | "from">;
class StudyError extends Error {}
const fail = (step: string, error: unknown) => { if (error) throw new StudyError(`${step} failed. Keep the account journal and retry removal after checking the service.`); };
export const studyErrorMessage = (error: unknown) => error instanceof StudyError ? error.message : "Study account operation failed. Keep .data/study/accounts.json for recovery; no credentials were printed.";

function projectOrigin(url: string): string {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== "/") throw new StudyError("Use the project's HTTPS Supabase URL.");
  return parsed.origin;
}

// Publish a complete 0600 journal atomically; the first write cannot replace another run.
function saveJournal(file: string, journal: Journal, first = false) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    const fd = openSync(temp, "wx", 0o600);
    try { writeFileSync(fd, JSON.stringify(journal, null, 2)); fsyncSync(fd); } finally { closeSync(fd); }
    if (first) linkSync(temp, file); else renameSync(temp, file);
  } finally { rmSync(temp, { force: true }); }
}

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
  if (!url || !secret) throw new StudyError("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local first.");
  projectOrigin(url);
  return { url, admin: createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } }) };
}

export async function createStudyAccounts(admin: StudyClient, url: string, file: string, library: LibraryRecord[]) {
  if (existsSync(file)) throw new StudyError("Study accounts already exist. Run `pnpm study:accounts remove` before making new ones.");
  if (!library.length || new Set(library.map(r => r.item)).size !== library.length || new Set(library.map(r => r.id)).size !== library.length) throw new StudyError("The study library needs unique IDs and names.");
  const journal: Journal = {
    version: 1, project: projectOrigin(url), run_id: randomUUID(), created_at: new Date().toISOString(),
    accounts: SLOTS.map(slot => ({ slot: slot as Account["slot"], email: `pipkeep-study-${slot}-${randomBytes(8).toString("hex")}@example.com`, password: randomBytes(18).toString("base64url"), user_id: null, records: {}, attempted: false, removed: false })),
  };
  const save = () => saveJournal(file, journal);
  // Save every intended email before the first request, including a request whose response is lost.
  saveJournal(file, journal, true);
  for (const account of journal.accounts) {
    account.attempted = true;
    save();
    const made = await admin.auth.admin.createUser({ email: account.email, password: account.password, email_confirm: true, app_metadata: { pipkeep_study_run: journal.run_id, pipkeep_study_slot: account.slot } });
    if (made.data.user?.id) { account.user_id = made.data.user.id; save(); }
    fail(`Create ${account.slot}`, made.error);
    if (!made.data.user || !account.user_id) throw new StudyError("Creation returned no account ID. Keep the journal for removal.");
    verifyUser(made.data.user, account, journal);
    const saved = await admin.from("recommendations").insert(libraryRows(library, account.user_id, Date.now())).select("id, fields");
    fail(`Library for ${account.slot}`, saved.error);
    const byName = new Map((saved.data ?? []).map(row => [(row.fields as { item: string }).item, row.id as string]));
    if (saved.data?.length !== library.length || library.some(record => !byName.get(record.item))) throw new StudyError("Library creation was incomplete. Keep the journal for removal.");
    account.records = Object.fromEntries(library.map(record => [record.id, byName.get(record.item)!]));
    save();
  }
  return journal;
}

function verifyUser(user: User, account: Account, journal: Journal) {
  if (user.id !== account.user_id || user.email !== account.email || user.app_metadata.pipkeep_study_run !== journal.run_id || user.app_metadata.pipkeep_study_slot !== account.slot) throw new StudyError("Account provenance does not match this study run. Nothing belonging to that account was removed.");
}

async function userById(admin: StudyClient, id: string) {
  const found = await admin.auth.admin.getUserById(id);
  if (found.error?.status === 404) return null;
  fail("Account lookup", found.error);
  if (!found.data.user) throw new StudyError("Account lookup was incomplete. Keep the journal.");
  return found.data.user;
}

// Recover a create request that reached Supabase but returned no ID to this machine.
async function userByEmail(admin: StudyClient, email: string) {
  let match: User | null = null;
  const seen = new Set<string>();
  for (let page = 1; ; page++) {
    const found = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    fail("Account recovery lookup", found.error);
    for (const user of found.data.users) {
      if (seen.has(user.id)) throw new StudyError("Account recovery listing changed or repeated. Keep the journal and retry.");
      seen.add(user.id);
      if (user.email === email) {
        if (match) throw new StudyError("Account recovery was ambiguous. Keep the journal.");
        match = user;
      }
    }
    if (found.data.users.length < 1000) return match;
  }
}

async function sourcePaths(admin: StudyClient, prefix: string, depth = 0): Promise<string[]> {
  if (depth > 2) throw new StudyError("Unexpected storage layout. Keep the journal for inspection.");
  const paths: string[] = [], names = new Set<string>();
  for (let offset = 0; ; offset += 1000) {
    const found = await admin.storage.from("sources").list(prefix, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
    fail("List study screenshots", found.error);
    if (!found.data) throw new StudyError("Storage listing was incomplete. Keep the journal.");
    for (const entry of found.data) {
      if (!entry.name || entry.name === "." || entry.name === ".." || entry.name.includes("/") || names.has(entry.name)) throw new StudyError("Unexpected storage entry. Keep the journal.");
      names.add(entry.name);
      const path = `${prefix}/${entry.name}`;
      if (entry.id === null) paths.push(...await sourcePaths(admin, path, depth + 1)); else paths.push(path);
    }
    if (found.data.length < 1000) return paths;
  }
}

async function verifyRecordsRemoved(admin: StudyClient, id: string) {
  const found = await admin.from("recommendations").select("id").eq("owner_id", id).limit(1);
  fail("Verify study record cleanup", found.error);
  if (!found.data || found.data.length) throw new StudyError("Study records still exist. Keep the journal for inspection.");
}

export async function removeStudyAccounts(admin: StudyClient, url: string, file: string) {
  const parsed = journalSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
  if (!parsed.success) throw new StudyError("This journal has no valid project/run provenance. Keep it for manual inspection; no accounts were removed.");
  const journal = parsed.data;
  if (journal.project !== projectOrigin(url)) throw new StudyError("The journal belongs to another Supabase project. No accounts were removed.");
  const save = () => saveJournal(file, journal);
  // Check every recorded identity before any destructive request.
  const users = new Map<string, User | null>();
  for (const account of journal.accounts.filter(a => !a.removed)) {
    const user = account.user_id ? await userById(admin, account.user_id) : account.attempted ? await userByEmail(admin, account.email) : null;
    if (!user && !account.user_id && account.attempted) throw new StudyError("A create request has no confirmed outcome yet. Keep the journal and retry recovery later; do not start another run.");
    if (user) {
      if (!account.user_id) { account.user_id = user.id; save(); }
      verifyUser(user, account, journal);
    }
    users.set(account.slot, user);
  }
  for (const account of journal.accounts.filter(a => !a.removed)) {
    if (account.user_id) {
      const paths = await sourcePaths(admin, account.user_id);
      // A missing user can be an interrupted deletion, but cannot establish ownership of remaining files.
      if (!users.get(account.slot) && paths.length) throw new StudyError("A missing account still has files. Keep the journal for inspection.");
      for (let i = 0; i < paths.length; i += 100) fail("Remove study screenshots", (await admin.storage.from("sources").remove(paths.slice(i, i + 100))).error);
      if ((await sourcePaths(admin, account.user_id)).length) throw new StudyError("Some study screenshots remain. Keep the journal and retry removal.");
      if (users.get(account.slot)) {
        const gone = await admin.auth.admin.deleteUser(account.user_id);
        if (gone.error?.status !== 404) fail(`Delete ${account.slot}`, gone.error);
        if (await userById(admin, account.user_id)) throw new StudyError("The study account still exists. Keep the journal and retry removal.");
      }
      await verifyRecordsRemoved(admin, account.user_id);
    }
    account.removed = true;
    save();
  }
  rmSync(file);
  return journal.accounts.length;
}

async function main() {
  const command = process.argv[2];
  if (command !== "create" && command !== "remove") throw new StudyError("Use `create` or `remove`.");
  if (command === "remove" && !existsSync(FILE)) { console.log("No study accounts are recorded on this machine."); return; }
  const { admin, url } = adminClient();
  if (command === "create") {
    const library = (JSON.parse(readFileSync(LIBRARY, "utf8")) as { records: LibraryRecord[] }).records;
    const journal = await createStudyAccounts(admin, url, FILE, library);
    console.log(`Made ${journal.accounts.length} accounts, each with ${library.length} records. Sign-in details are in .data/study/accounts.json.`);
  } else console.log(`Removed ${await removeStudyAccounts(admin, url, FILE)} study accounts with their records and screenshots.`);
}

if (process.argv[1]?.endsWith("study-accounts.ts")) {
  main().catch(error => { console.error(studyErrorMessage(error)); process.exitCode = 1; });
}
