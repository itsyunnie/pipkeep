import { test, expect } from "@playwright/test";

for (const status of [409, 503]) {
  test(`extraction ${status} requires a reload before replacing another tab's saved details`, async ({ page, context, request }) => {
    let releaseProcess!: () => void;
    const processReady = new Promise<void>(resolve => { releaseProcess = resolve; });
    let id = "";
    const other = await context.newPage();
    await page.route("**/api/config", route => route.fulfill({ json: { mode: "local", ai_enabled: true, search_mode: "keyword", storage: "sqlite" } }));
    await page.route("**/api/recommendations/*/process", async route => {
      id = route.request().url().split("/").at(-2)!;
      await processReady;
      await route.fulfill({ status, json: { error: { message: status === 409 ? "This recommendation changed. Reopen it and try again." : "Extraction could not finish." } } });
    });
    try {
      await page.goto("/");
      await page.getByRole("button", { name: "Add recommendation", exact: true }).click();
      await page.getByLabel("Original note", { exact: true }).fill(`Synthetic concurrent extraction ${status}`);
      await page.getByRole("button", { name: "Save original", exact: true }).click();
      await expect(page.getByRole("button", { name: "Reading the original…" })).toBeVisible();

      await other.goto("/");
      await other.locator(".record-card", { hasText: `Synthetic concurrent extraction ${status}` }).click();
      await other.getByLabel("Place or recommendation").fill("Other tab's cafe");
      await other.getByLabel("Recommended by", { exact: true }).fill("Maya");
      await other.getByLabel("Location", { exact: true }).fill("Palo Alto");
      await other.getByLabel("Why keep it?", { exact: true }).fill("Quiet tables");
      await other.getByRole("button", { name: "Save details", exact: true }).click();
      await expect(other.getByText("Saved. The original is unchanged.")).toBeVisible();

      releaseProcess();
      const reload = page.getByRole("button", { name: "Reload latest details (replaces unsaved edits)" });
      await expect(reload).toBeVisible();
      await expect(page.getByLabel("Place or recommendation")).toHaveValue("");
      await page.getByLabel("Place or recommendation").fill("Unsaved first-tab name");
      await expect(page.getByRole("button", { name: "Save details", exact: true })).toBeDisabled();
      await expect(page.getByRole("button", { name: "Extract from original" })).toBeDisabled();
      expect((await (await request.get(`/api/recommendations/${id}`)).json()).record.fields.location).toBe("Palo Alto");

      await reload.click();
      await expect(page.getByLabel("Place or recommendation")).toHaveValue("Other tab's cafe");
      await expect(page.getByLabel("Location", { exact: true })).toHaveValue("Palo Alto");
      await page.getByLabel("Place or recommendation").fill("Confirmed cafe");
      await page.getByRole("button", { name: "Save details", exact: true }).click();
      await expect(page.getByText("Saved. The original is unchanged.")).toBeVisible();
      const saved = (await (await request.get(`/api/recommendations/${id}`)).json()).record;
      expect(saved.fields).toMatchObject({ item: "Confirmed cafe", recommender: "Maya", location: "Palo Alto", reason: "Quiet tables" });
      expect(saved.source.original_note).toBe(`Synthetic concurrent extraction ${status}`);
    } finally {
      releaseProcess();
      await other.close();
      if (id) await request.delete(`/api/recommendations/${id}`);
    }
  });
}

test("a failed extraction refresh keeps drafts blocked until a successful explicit reload", async ({ page, request }) => {
  let id = "";
  let reads = 0;
  await page.route("**/api/config", route => route.fulfill({ json: { mode: "local", ai_enabled: true, search_mode: "keyword", storage: "sqlite" } }));
  await page.route("**/api/recommendations/*/process", async route => {
    id = route.request().url().split("/").at(-2)!;
    await route.fulfill({ status: 503, json: { error: { message: "Extraction could not finish." } } });
  });
  await page.route("**/api/recommendations/*", route => {
    if (route.request().method() === "GET" && ++reads <= 2) return route.fulfill({ status: 503, json: { error: { message: "Could not load the saved details." } } });
    return route.continue();
  });
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Add recommendation", exact: true }).click();
    await page.getByLabel("Original note", { exact: true }).fill("Synthetic refresh failure");
    await page.getByRole("button", { name: "Save original", exact: true }).click();
    const reload = page.getByRole("button", { name: "Reload latest details (replaces unsaved edits)" });
    await expect(reload).toBeVisible();
    await page.getByLabel("Place or recommendation").fill("Draft to keep until reload");
    await reload.click();
    await expect(page.getByText("Could not load the saved details.", { exact: false })).toBeVisible();
    await expect(page.getByLabel("Place or recommendation")).toHaveValue("Draft to keep until reload");
    await expect(page.getByRole("button", { name: "Save details", exact: true })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Extract from original" })).toBeDisabled();
    await reload.click();
    await expect(page.getByText("Loaded the latest saved details.")).toBeVisible();
    await page.getByLabel("Place or recommendation").fill("Recovered manually");
    await page.getByRole("button", { name: "Save details", exact: true }).click();
    await expect(page.getByText("Saved. The original is unchanged.")).toBeVisible();
  } finally {
    if (id) await request.delete(`/api/recommendations/${id}`);
  }
});

test("an ordinary extraction failure still allows manual organization", async ({ page, request }) => {
  let id = "";
  await page.route("**/api/config", route => route.fulfill({ json: { mode: "local", ai_enabled: true, search_mode: "keyword", storage: "sqlite" } }));
  await page.route("**/api/recommendations/*/process", async route => {
    id = route.request().url().split("/").at(-2)!;
    await route.fulfill({ status: 503, json: { error: { message: "Extraction could not finish." } } });
  });
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Add recommendation", exact: true }).click();
    await page.getByLabel("Original note", { exact: true }).fill("Synthetic provider failure");
    await page.getByRole("button", { name: "Save original", exact: true }).click();
    await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Extraction could not finish.");
    await expect(page.getByRole("button", { name: "Extract from original" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Reload latest details (replaces unsaved edits)" })).toHaveCount(0);
    await page.getByLabel("Place or recommendation").fill("Manually organized cafe");
    await page.getByRole("button", { name: "Save details", exact: true }).click();
    await expect(page.getByText("Saved. The original is unchanged.")).toBeVisible();
    expect((await (await request.get(`/api/recommendations/${id}`)).json()).record.source.original_note).toBe("Synthetic provider failure");
  } finally {
    if (id) await request.delete(`/api/recommendations/${id}`);
  }
});
