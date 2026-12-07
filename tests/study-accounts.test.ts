import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import library from "../evals/acceptance/study/library.json";
import { createStudyAccounts, removeStudyAccounts, studyErrorMessage } from "../scripts/study-accounts";

const project = "https://study-fixture.supabase.co";
type Journal = Awaited<ReturnType<typeof createStudyAccounts>>;
const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });
function setup() {
  const dir = mkdtempSync(join(tmpdir(), "pipkeep-accounts-")); dirs.push(dir);
  const file = join(dir, "accounts.json");
  const users = new Map<string, User>(), records = new Map<string, { id: string; fields: { item: string } }[]>(), objects = new Set<string>();
  const controls = {
    beforeCreate: () => {}, afterCreate: () => {}, beforeInsert: () => {},
    deleteFailsAt: 0, deleteLosesResponse: false, deleteNoop: false, storageNoop: false, keepRecords: false,
  };
  const createUser = vi.fn(async (input: { email: string; password: string; app_metadata: Record<string, string> }) => {
    controls.beforeCreate();
    const user = { id: randomUUID(), email: input.email, app_metadata: input.app_metadata } as User;
    users.set(user.id, user);
    controls.afterCreate();
    return { data: { user }, error: null };
  });
  const getUserById = vi.fn(async (id: string) => ({ data: { user: users.get(id) ?? null }, error: users.has(id) ? null : { status: 404 } }));
  const listUsers = vi.fn(async ({ page, perPage }: { page: number; perPage: number }) => ({ data: { users: [...users.values()].slice((page - 1) * perPage, page * perPage) }, error: null }));
  const deleteUser = vi.fn(async (id: string) => {
    if (controls.deleteFailsAt === deleteUser.mock.calls.length) return { error: { message: "test-only private payload", status: 503 } };
    if (!controls.deleteNoop) { users.delete(id); if (!controls.keepRecords) records.delete(id); }
    if (controls.deleteLosesResponse) { controls.deleteLosesResponse = false; throw new Error("response lost"); }
    return { error: null };
  });
  const list = vi.fn(async (prefix: string, { offset, limit }: { offset: number; limit: number }) => {
    const entries = new Map<string, { name: string; id: string | null }>();
    for (const path of objects) if (path.startsWith(`${prefix}/`)) {
      const tail = path.slice(prefix.length + 1), name = tail.split("/")[0];
      entries.set(name, { name, id: tail.includes("/") ? null : path });
    }
    return { data: [...entries.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(offset, offset + limit), error: null };
  });
  const remove = vi.fn(async (paths: string[]) => { if (!controls.storageNoop) for (const path of paths) objects.delete(path); return { data: [], error: null }; });
  const from = vi.fn(() => ({
    insert: (rows: { owner_id: string; fields: { item: string } }[]) => ({ select: async () => {
      controls.beforeInsert();
      const saved = rows.map(row => ({ id: randomUUID(), fields: row.fields }));
      records.set(rows[0].owner_id, saved);
      return { data: saved, error: null };
    } }),
    select: () => ({ eq: (_column: string, owner: string) => ({ limit: async (limit: number) => ({ data: (records.get(owner) ?? []).slice(0, limit), error: null }) }) }),
  }));
  const client = { auth: { admin: { createUser, getUserById, listUsers, deleteUser } }, storage: { from: () => ({ list, remove }) }, from } as unknown as SupabaseClient;
  const journal = (): Journal => JSON.parse(readFileSync(file, "utf8"));
  const create = () => createStudyAccounts(client, project, file, library.records);
  const cleanup = (url = project) => removeStudyAccounts(client, url, file);
  return { file, users, records, objects, controls, createUser, getUserById, listUsers, deleteUser, list, remove, from, journal, create, cleanup };
}

describe("study account lifecycle (offline admin fixture)", () => {
  it("persists every creation intent first and the returned ID before seeding, with private file permissions", async () => {
    const f = setup();
    f.controls.beforeCreate = () => {
      const saved = f.journal(), current = saved.accounts[f.createUser.mock.calls.length - 1];
      expect(saved.accounts).toHaveLength(6);
      expect(current).toMatchObject({ attempted: true, user_id: null, removed: false });
    };
    f.controls.beforeInsert = () => expect(f.journal().accounts[f.createUser.mock.calls.length - 1].user_id).toBe([...f.users.keys()].at(-1));
    const saved = await f.create();
    expect(statSync(f.file).mode & 0o777).toBe(0o600);
    expect(saved.accounts.every(a => Object.keys(a.records).length === 16)).toBe(true);
    expect([...f.users.values()].every(u => u.app_metadata.pipkeep_study_run === saved.run_id)).toBe(true);
    await expect(f.create()).rejects.toThrow("already exist");
    expect(f.createUser).toHaveBeenCalledTimes(6);
  });

  it("recovers a created account when the response was lost before its ID reached the journal", async () => {
    const f = setup();
    f.controls.afterCreate = () => { throw new Error("connection closed"); };
    await expect(f.create()).rejects.toThrow("connection closed");
    expect(f.journal().accounts[0]).toMatchObject({ attempted: true, user_id: null });
    const id = [...f.users.keys()][0];
    f.objects.add(`${id}/capture/source.png`);
    await f.cleanup();
    expect(f.listUsers).toHaveBeenCalled();
    expect(f.users.size).toBe(0);
    expect(f.objects.size).toBe(0);
    expect(existsSync(f.file)).toBe(false);
  });

  it("retains unresolved creation intent instead of declaring an uncertain request cleaned up", async () => {
    const f = setup();
    f.controls.beforeCreate = () => { throw new Error("test-only private provider payload"); };
    const error = await f.create().catch(error => error);
    expect(studyErrorMessage(error)).not.toContain("private provider payload");
    await expect(f.cleanup()).rejects.toThrow("no confirmed outcome");
    expect(existsSync(f.file)).toBe(true);
    expect(f.deleteUser).not.toHaveBeenCalled();
    expect(f.remove).not.toHaveBeenCalled();
  });

  it("rejects another project before contacting any account or storage API", async () => {
    const f = setup(); await f.create();
    await expect(f.cleanup("https://other-project.supabase.co")).rejects.toThrow("another Supabase project");
    expect(f.getUserById).not.toHaveBeenCalled();
    expect(f.deleteUser).not.toHaveBeenCalled();
    expect(f.remove).not.toHaveBeenCalled();
  });

  it.each(["email", "run", "real-user"])("refuses mismatched %s provenance before deleting any account", async mismatch => {
    const f = setup(); const saved = await f.create();
    const account = saved.accounts[1], user = f.users.get(account.user_id!)!;
    if (mismatch === "email") user.email = "someone-else@example.com";
    if (mismatch === "run") user.app_metadata.pipkeep_study_run = randomUUID();
    if (mismatch === "real-user") user.app_metadata = {};
    await expect(f.cleanup()).rejects.toThrow("provenance");
    expect(f.deleteUser).not.toHaveBeenCalled();
    expect(f.remove).not.toHaveBeenCalled();
    expect(f.users.size).toBe(6);
    expect(existsSync(f.file)).toBe(true);
  });

  it("retains completed steps and resumes after a partial deletion failure", async () => {
    const f = setup(); const saved = await f.create();
    f.controls.deleteFailsAt = 2;
    const error = await f.cleanup().catch(error => error);
    expect(studyErrorMessage(error)).not.toContain("private payload");
    expect(f.journal().accounts.map(a => a.removed)).toEqual([true, false, false, false, false, false]);
    f.controls.deleteFailsAt = 0;
    await f.cleanup();
    expect(f.deleteUser.mock.calls.filter(([id]) => id === saved.accounts[0].user_id)).toHaveLength(1);
    expect(f.users.size).toBe(0);
    expect(f.records.size).toBe(0);
    expect(existsSync(f.file)).toBe(false);
  });

  it("verifies storage deletion instead of accepting a successful no-op", async () => {
    const f = setup(); const saved = await f.create();
    f.objects.add(`${saved.accounts[0].user_id}/capture/source.png`);
    f.controls.storageNoop = true;
    await expect(f.cleanup()).rejects.toThrow("screenshots remain");
    expect(f.deleteUser).not.toHaveBeenCalled();
    expect(existsSync(f.file)).toBe(true);
    f.controls.storageNoop = false;
    await f.cleanup();
    expect(f.objects.size).toBe(0);
  });

  it("cleans all storage pages and leaves another owner's objects alone", async () => {
    const f = setup(); const saved = await f.create(), owner = saved.accounts[0].user_id!;
    for (let i = 0; i < 1001; i++) f.objects.add(`${owner}/capture/file-${String(i).padStart(4, "0")}.png`);
    f.objects.add("someone-else/capture/source.png");
    await f.cleanup();
    expect(f.list.mock.calls.some(([prefix, options]) => prefix === `${owner}/capture` && options.offset === 1000)).toBe(true);
    expect([...f.objects]).toEqual(["someone-else/capture/source.png"]);
    expect(f.remove.mock.calls.flatMap(([paths]) => paths)).toHaveLength(1001);
  });

  it("verifies auth deletion and keeps the journal when a user remains", async () => {
    const f = setup(); await f.create(); f.controls.deleteNoop = true;
    await expect(f.cleanup()).rejects.toThrow("account still exists");
    expect(existsSync(f.file)).toBe(true);
  });

  it("resumes when deletion completed but its response was lost", async () => {
    const f = setup(); await f.create(); f.controls.deleteLosesResponse = true;
    await expect(f.cleanup()).rejects.toThrow("response lost");
    expect(f.journal().accounts[0].removed).toBe(false);
    await f.cleanup();
    expect(f.users.size).toBe(0);
    expect(existsSync(f.file)).toBe(false);
  });

  it("does not discard the journal if record cleanup is incomplete", async () => {
    const f = setup(); await f.create(); f.controls.keepRecords = true;
    await expect(f.cleanup()).rejects.toThrow("records still exist");
    expect(existsSync(f.file)).toBe(true);
  });

  it("refuses legacy or malformed journals without making remote requests", async () => {
    const f = setup(); writeFileSync(f.file, JSON.stringify({ accounts: [{ user_id: randomUUID() }] }));
    await expect(f.cleanup()).rejects.toThrow("valid project/run provenance");
    expect(f.getUserById).not.toHaveBeenCalled();
    expect(f.deleteUser).not.toHaveBeenCalled();
    expect(f.remove).not.toHaveBeenCalled();
  });
});
