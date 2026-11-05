// Capture the docs/evidence screenshots from a running local Alpha.
// Usage: PIPKEEP_URL=http://127.0.0.1:3000 node scripts/evidence-screenshots.mjs docs/evidence
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const base = process.env.PIPKEEP_URL ?? "http://127.0.0.1:3000";
const out = process.argv[2] ?? "docs/evidence";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });

// Desktop
const desktop = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
const page = await desktop.newPage();
await page.goto(base);
await page.getByRole("heading", { name: "Juniper Noodles" }).first().waitFor();
await page.screenshot({ path: `${out}/desktop-library.png` });

await page.getByRole("textbox", { name: "Search recommendations" }).fill("noodles Palo Alto");
await page.getByRole("button", { name: "Search", exact: true }).click();
await page.getByText("Results for").waitFor();
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/search-results.png` });

await page.getByRole("button", { name: /Open Juniper Noodles/ }).first().click();
await page.getByRole("dialog").waitFor();
await page.getByRole("dialog").locator("img").first().waitFor({ state: "visible" }).catch(() => {});
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/source-and-details.png` });
await desktop.close();

// Mobile
const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
const m = await mobile.newPage();
await m.goto(base);
await m.getByRole("heading", { name: "Juniper Noodles" }).first().waitFor();
await m.screenshot({ path: `${out}/mobile-library.png` });
await m.getByRole("button", { name: "Add recommendation" }).first().click();
await m.getByRole("dialog").waitFor();
await m.waitForTimeout(400);
await m.screenshot({ path: `${out}/mobile-capture.png` });
await mobile.close();

await browser.close();
console.log("done");
