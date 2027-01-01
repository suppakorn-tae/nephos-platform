// Exercises A70 over the A21 Backups fixture with observed operation responses.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL, URLSearchParams } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const runningId = "0193e0a4-4fae-76ec-8b57-1e895523b0a4";
const failedId = "0193e0a4-4fae-76ec-8b57-1e895523b0a5";
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/backups.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-a70",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, state = "running", canViewOperation = true) {
  const requests = [];
  const errors = [];
  await page.route("**/api/**", route => route.abort());
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/a70-fixture/backups.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.route(url => url.pathname === "/admin/backups/", route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">${styles}
      <link rel="stylesheet" href="/a70-fixture/backups.css">
      <style>
        .app-shell-search input { max-width: 30rem; color: var(--header-text); background: var(--header-control); }
        .app-shell-project > span { display: flex; gap: .5rem; align-items: center; }
        @media (width < 48rem) { .app-shell-search { display: none; } }
      </style></head><body><div id="fixture"></div>
      <script src="/a70-fixture/backups.js"></script></body></html>`,
  }));
  const query = new URLSearchParams({ "database-copy": state });
  if (!canViewOperation) query.set("no-operation-access", "1");
  await page.goto(`/admin/backups/?${query}`);
  return { requests, errors,
    trigger: page.getByRole("button", { name: "Copy database now", exact: true }),
    drawer: page.getByRole("dialog", { name: "Database copy", exact: true }),
  };
}

for (const [name, scheme, width] of [
  ["desktop light", "light", 1444], ["desktop dark", "dark", 1444], ["phone", "light", 320],
]) {
  test(`A70 renders the running copy on ${name}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    const { drawer, trigger, requests, errors } = await mount(page);
    await expect(drawer).toHaveCount(0);
    await trigger.press("Enter");
    await expect(drawer.getByRole("heading", { name: "Database copy" })).toBeFocused();
    await expect(drawer).toHaveAccessibleDescription("Operation summary");
    await expect(drawer.locator("dl")).toContainText("TargetCopy the Nephos database");
    await expect(drawer.locator("dl")).toContainText("StatusRunning");
    await expect(drawer.locator("dl")).toContainText("Steps completed1 of 4");
    await expect(drawer.locator("code")).toHaveText(runningId);

    const steps = drawer.getByRole("region", { name: "Operation steps" }).getByRole("listitem");
    await expect(steps).toHaveText([
      "1Check destinationDone", "2Create a consistent database copyRunning",
      "3Write the backup fileWaiting", "4Record the runWaiting",
    ]);
    await expect(steps.nth(1)).toHaveAttribute("aria-current", "step");
    await expect(drawer.getByRole("status")).toContainText("You can close this panel");
    await expect(drawer.getByRole("status")).toContainText("This copy contains Nephos state. It does not include VM disks.");

    const box = await drawer.boundingBox();
    expect(box.x + box.width).toBe(width);
    expect(box.y + box.height).toBe(904);
    expect(box.y).toBe(width === 320 ? 0 : 48);
    expect(await drawer.evaluate(node => node.scrollWidth)).toBeLessThanOrEqual(box.width);
    await page.screenshot({ path: testInfo.outputPath("a70.png"), animations: "disabled" });
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("dismisses through both Close controls or Escape and hands off the accepted ID", async ({ page }) => {
  const { drawer, trigger, requests, errors } = await mount(page);
  for (const label of ["Close", "Close database copy", null]) {
    await trigger.press("Enter");
    await expect(drawer).toBeVisible();
    if (label) await drawer.getByRole("button", { name: label, exact: true }).click();
    else await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
  expect(await page.evaluate(() => globalThis.a70ViewedOperations)).toEqual([]);

  await trigger.press("Enter");
  await drawer.getByRole("button", { name: "View operation" }).press("Enter");
  await expect(drawer).toHaveCount(0);
  expect(await page.evaluate(() => globalThis.a70ViewedOperations)).toEqual([runningId]);
  await page.reload();
  await expect(trigger).toBeVisible();
  await expect(drawer).toHaveCount(0);
  expect(await page.evaluate(() => globalThis.a21Actions)).toEqual([]);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test("renders a different accepted operation with a failed step and its reason", async ({ page }) => {
  const { drawer, trigger, requests, errors } = await mount(page, "failed");
  await trigger.click();
  await expect(drawer.locator("dl")).toContainText("StatusFailed");
  await expect(drawer.locator("dl")).toContainText("Steps completed0 of 1");
  await expect(drawer.locator("dl code")).toHaveText(failedId);
  await expect(drawer.getByRole("listitem")).toHaveText("1Check Recovery driveFailed");
  await expect(drawer.getByRole("alert")).toContainText("Recovery drive is unavailable.");
  await expect(drawer.getByRole("alert")).toContainText("fixture-copy-request");
  await drawer.getByRole("button", { name: "View operation" }).click();
  expect(await page.evaluate(() => globalThis.a70ViewedOperations)).toEqual([failedId]);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

for (const [state, access] of [["pending", true], ["running", false]]) {
  test(`keeps View operation disabled for ${state === "pending" ? "a pending copy" : "a viewer without access"}`, async ({ page }) => {
    const { drawer, trigger, requests, errors } = await mount(page, state, access);
    await trigger.press("Enter");
    if (state === "pending") {
      await expect(drawer.locator("dl")).toContainText("Operation IDPending");
      await expect(drawer.getByText("Waiting for operation progress…")).toBeVisible();
    } else {
      await expect(drawer.locator("dl code")).toHaveText(runningId);
    }
    const view = drawer.getByRole("button", { name: "View operation" });
    await expect(view).toBeDisabled();
    await view.press("Enter");
    expect(await page.evaluate(() => globalThis.a70ViewedOperations)).toEqual([]);
    await drawer.getByRole("button", { name: "Close", exact: true }).click();
    await expect(trigger).toBeFocused();
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}
