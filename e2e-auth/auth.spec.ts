import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

// All requests here use tests/fixtures/supabase-http.mjs, never a real Supabase account.
const password = "test-password-only";
async function createAccount(page: Page, email: string) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Create an account", exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your little book of good places." })).toBeVisible();
}
for (const width of [1440, 390]) test(`sign up, persist, sign out and sign in at ${width}px (HTTP fixture)`, async ({ page, context }) => {
  await page.setViewportSize({ width, height: 900 });
  const email = `${randomUUID()}@example.com`;
  await page.goto("/"); await expect(page).toHaveURL(/\/login$/);
  await createAccount(page, email);
  const cookies = await context.cookies();
  expect(cookies.filter(cookie => /auth-token(?:\.\d+)?$/.test(cookie.name)).every(cookie => cookie.httpOnly && cookie.sameSite === "Lax")).toBe(true);
  expect(cookies.some(cookie => /auth-token(?:\.\d+)?$/.test(cookie.name))).toBe(true);
  expect(await page.evaluate(() => document.cookie)).not.toContain("auth-token");
  const note = "Synthetic private note " + randomUUID();
  const captured = await page.request.post("/api/recommendations", { data: { capture_id: randomUUID(), note } }); expect(captured.status()).toBe(201);
  await page.reload(); await expect(page.locator(".record-note").filter({ hasText: note })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Sign out", exact: true }).click(); await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get("/api/recommendations")).status()).toBe(401);
  expect((await context.cookies()).some(cookie => /auth-token(?:\.\d+)?$/.test(cookie.name))).toBe(false);
  await page.getByLabel("Email", { exact: true }).fill(email); await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator(".record-note").filter({ hasText: note })).toBeVisible();
});

test("real SDK verifies cookies, ignores claimed owners and refreshes sessions (HTTP fixture)", async ({ page, browser, context }) => {
  await createAccount(page, `${randomUUID()}@example.com`);
  const created = await page.request.post("/api/recommendations", { data: { capture_id: randomUUID(), note: "Ana private source", fields: { item: "Ana Cafe", recommender: null, location: null, category: null, reason: null } } });
  const { record } = await created.json();
  const second = await browser.newContext({ baseURL: "http://127.0.0.1:3200" });
  try {
    await createAccount(await second.newPage(), `${randomUUID()}@example.com`);
    expect((await (await second.request.get("/api/recommendations", { headers: { "x-test-user": record.id } })).json()).items).toEqual([]);
    expect((await second.request.get(`/api/recommendations/${record.id}`)).status()).toBe(404);
    expect((await second.request.patch(`/api/recommendations/${record.id}`, { data: { revision: 1, fields: record.fields } })).status()).toBe(404);
    expect((await second.request.get(`/api/recommendations/${record.id}/source`)).status()).toBe(404);
    expect((await (await second.request.post("/api/search", { data: { query: "Ana" } })).json()).results).toEqual([]);
    await second.request.delete(`/api/recommendations/${record.id}`);
    expect((await page.request.get(`/api/recommendations/${record.id}`)).status()).toBe(200);
    expect((await page.request.post("/api/auth/signout", { headers: { Origin: "https://foreign.example" } })).status()).toBe(403);
    const cookie = (await context.cookies()).find(cookie => /auth-token(?:\.\d+)?$/.test(cookie.name))!;
    const session = JSON.parse(Buffer.from(cookie.value.replace(/^base64-/, ""), "base64url").toString());
    const oldToken = session.access_token; session.expires_at = 1;
    await context.addCookies([{ ...cookie, value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url") }]);
    const refreshed = await page.request.get("/api/recommendations"); expect(refreshed.status()).toBe(200); expect(refreshed.headers()["cache-control"]).toContain("no-store");
    const freshCookie = (await context.cookies()).find(item => /auth-token(?:\.\d+)?$/.test(item.name))!;
    expect(freshCookie.value).not.toContain(oldToken);
    const fresh = JSON.parse(Buffer.from(freshCookie.value.replace(/^base64-/, ""), "base64url").toString()); expect(fresh.access_token).not.toBe(oldToken);
    fresh.access_token = oldToken + "forged"; fresh.expires_at = Math.floor(Date.now() / 1000) + 3600;
    await context.addCookies([{ ...freshCookie, value: "base64-" + Buffer.from(JSON.stringify(fresh)).toString("base64url") }]);
    expect((await page.request.get("/api/recommendations")).status()).toBe(401);
    await page.goto("/"); await expect(page).toHaveURL(/\/login$/);
  } finally { await second.close(); }
});

test("confirmation and invalid credentials remain on the form (HTTP fixture)", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("missing@example.com"); await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click(); await expect(page.locator(".auth-card [role=alert]")).toContainText("Email or password did not match");
  await page.getByRole("button", { name: "Create an account", exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill(`confirm-${randomUUID()}@example.com`);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Check your email"); await expect(page).toHaveURL(/\/login$/);
});
