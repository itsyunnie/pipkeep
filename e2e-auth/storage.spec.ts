import { test, expect, type Page } from "@playwright/test";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import sharp from "sharp";

async function account(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Create an account", exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill(`${randomUUID()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("test-password-only");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your little book of good places." })).toBeVisible();
}

test("large cloud screenshot goes direct, stays private and is removed (HTTP fixture)", async ({ page, browser }) => {
  await account(page);
  const image = await sharp(randomBytes(2000 * 1000 * 3), { raw: { width: 2000, height: 1000, channels: 3 } }).png().toBuffer();
  expect(image.length).toBeGreaterThan(4.5 * 1024 * 1024);
  await page.getByRole("button", { name: "Add recommendation", exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: "synthetic-noise.png", mimeType: "image/png", buffer: image });
  const directPut = page.waitForResponse(response => response.request().method() === "PUT" && response.url().includes(":3201/storage/"));
  const finalized = page.waitForResponse(response => response.request().method() === "POST" && response.url().endsWith("/api/recommendations"));
  await page.getByRole("button", { name: "Save original", exact: true }).click();
  const uploadResponse = await directPut, uploadRequest = uploadResponse.request();
  expect(uploadResponse.status()).toBe(200);
  expect((await uploadResponse.json()).receivedBytes).toBe(image.length);
  const result = await finalized;
  expect(result.status()).toBe(201);
  expect(result.request().postDataBuffer()!.length).toBeLessThan(2048);
  const { record } = await result.json();
  expect(record.source.image_url).toBe(`/api/recommendations/${record.id}/source`);
  expect(JSON.stringify(record)).not.toContain("token=");
  await expect(page.getByAltText("Original recommendation screenshot")).toBeVisible();
  const source = await page.request.get(record.source.image_url);
  expect(source.status()).toBe(200); expect(source.headers()["cache-control"]).toContain("no-store");
  const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
  expect(hash(await source.body())).toBe(hash(image));
  const other = await browser.newContext({ baseURL: "http://127.0.0.1:3200" });
  try {
    await account(await other.newPage());
    expect((await other.request.get(record.source.image_url)).status()).toBe(404);
  } finally { await other.close(); }
  await page.getByRole("button", { name: "Delete recommendation", exact: true }).click();
  await page.getByRole("button", { name: "Delete permanently", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await page.request.get(record.source.image_url)).status()).toBe(404);
  expect((await page.request.get(`/api/recommendations/${record.id}`)).status()).toBe(404);
  // The fixture's original upload capability can only succeed again if deletion removed the object.
  const recreate = await page.request.put(uploadRequest.url(), { data: image, headers: { "Content-Type": "image/png", "x-upsert": "false" } });
  expect(recreate.status()).toBe(200);
});
