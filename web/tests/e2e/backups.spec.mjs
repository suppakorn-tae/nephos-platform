// Exercises A21 from the administration rail with two owner-supplied fixture states.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

let styles;
let assets;
test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/backups.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-a21",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, path) {
  const requests = [];
  const errors = [];
  await page.route("**/api/**", route => route.abort());
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push([request.method(), request.url()]);
    }
  });
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/a21-fixture/backups.*", route => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    return route.fulfill({ contentType: file.endsWith(".js") ? "text/javascript" : "text/css", body: assets[file] });
  });
  await page.route(url => ["/admin/overview/", "/admin/backups/"].includes(url.pathname), route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">${styles}
      <link rel="stylesheet" href="/a21-fixture/backups.css">
      <style>
        .app-shell-search input { max-width: 30rem; color: var(--header-text); background: var(--header-control); }
        .app-shell-project > span { display: flex; gap: .5rem; align-items: center; }
        .a21-fixture-dialog { position: fixed; z-index: 100; inset: 25% auto auto 50%; translate: -50% 0;
          background: var(--surface); border: 1px solid var(--line); padding: var(--panel-padding); }
        @media (width < 48rem) { .app-shell-search { display: none; } }
      </style></head><body><div id="fixture"></div>
      <script src="/a21-fixture/backups.js"></script></body></html>`,
  }));
  await page.goto(path);
  return { requests, errors };
}

const actions = page => page.evaluate(() => globalThis.a21Actions);
const button = (page, name) => page.getByRole("button", { name, exact: true });

for (const [name, scheme, width] of [["desktop light", "light", 1440], ["desktop dark", "dark", 1440], ["phone", "light", 320]]) {
  test(`A21 renders the reference data at ${name}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    const { requests, errors } = await mount(page, "/admin/backups/");
    const destinations = page.getByRole("table", { name: "Backup destinations" });
    const runs = page.getByRole("table", { name: "Recent runs" });
    const system = page.getByRole("region", { name: "System backup" });

    await expect(page.getByRole("heading", { name: "Backups", exact: true })).toBeFocused();
    await expect(destinations.getByRole("row")).toHaveCount(3);
    await expect(destinations.getByRole("row", { name: /Home NAS/ })).toContainText("2 of 2 TiB");
    await expect(destinations.getByText("Full", { exact: true })).toBeVisible();
    await expect(destinations.getByRole("row", { name: /Recovery drive/ })).toContainText("216 of 512 GiB");
    await expect(destinations.getByText("Available", { exact: true })).toBeVisible();
    await expect(system).toContainText("Weekly on Sunday at 03:00 UTC");
    await expect(system).toContainText("27 Dec 2026, 03:00 UTC");
    await expect(system).toContainText("Last 7 verified backups");
    await expect(system).toContainText("Home lab · Public key");
    await expect(runs.getByRole("row")).toHaveCount(5);
    await expect(runs.getByRole("row", { name: /web-1/ })).toContainText("Failed");
    await expect(runs.getByRole("row", { name: /Nephos database/ })).toContainText("18 MiB");
    await expect(runs.getByText("Done", { exact: true })).toHaveCount(3);
    await expect(page.getByText("4 recent runs")).toBeVisible();
    await expect(page.getByRole("region", { name: "Bandwidth limit" })).toContainText("1 Gbit/s");
    for (const label of ["Add destination", "Test connection for Home NAS", "Edit Home NAS", "Remove Home NAS",
      "Run now", "Edit schedule", "Edit settings", "Copy database now", "Edit bandwidth limit"]) {
      await expect(button(page, label)).toBeEnabled();
    }

    const systemBox = await system.boundingBox();
    const runsBox = await page.getByRole("region", { name: "Recent runs" }).boundingBox();
    if (width === 1440) {
      expect(systemBox.y).toBe(runsBox.y);
      expect(systemBox.x + systemBox.width).toBeLessThan(runsBox.x);
    } else {
      expect(systemBox.y + systemBox.height).toBeLessThan(runsBox.y);
    }
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: testInfo.outputPath("a21.png"), fullPage: true, animations: "disabled" });
    expect(await actions(page)).toEqual([]);
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("opens from the admin rail and hands off scoped actions without issuing requests", async ({ page }) => {
  const { requests, errors } = await mount(page, "/admin/overview/");
  await page.getByRole("link", { name: "Backups", exact: true }).press("Enter");
  await expect(page).toHaveURL(/\/admin\/backups\/$/);
  await expect(page.getByRole("heading", { name: "Backups", exact: true })).toBeFocused();

  for (const [label, title] of [["Add destination", "Add destination"], ["Edit schedule", "Edit schedule"],
    ["Remove Home NAS", "Review destination removal"], ["web-1", "Backup run details"]]) {
    const trigger = button(page, label);
    await trigger.press("Enter");
    const dialog = page.getByRole("dialog", { name: title });
    if (label === "Add destination" || label === "Edit schedule") {
      await expect(dialog.getByRole("heading", { name: title })).toBeFocused();
    } else {
      await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }

  for (const label of ["Test connection for Recovery drive", "Edit Recovery drive", "Run now", "Edit settings",
    "Copy database now", "Edit bandwidth limit"]) {
    await button(page, label).click();
  }

  const policy = { destination_id: "usb", revision: 2, public_recipient: "fixture-public-recipient",
    cron_expr: "0 3 * * 0", keep_last: 7 };
  expect(await actions(page)).toEqual([
    { kind: "addDestination" },
    { kind: "editSchedule", body: policy, ifMatch: '"policy-1"' },
    { kind: "removeDestination", target: { id: "nas", revision: 3 }, ifMatch: '"nas-3"' },
    { kind: "viewRun", runId: "run-1" },
    { kind: "testConnection", target: { id: "usb", revision: 2 }, body: { name: "Recovery drive", kind: "usb",
      source: "USB-02", external: true, executor_id: "forge-1", mount_identity: "usb-mount" } },
    { kind: "editDestination", target: { id: "usb", revision: 2 }, ifMatch: '"usb-2"' },
    { kind: "runSystemBackup" },
    { kind: "editSystemSettings", body: policy, ifMatch: '"policy-1"' },
    { kind: "copyDatabaseNow" },
    { kind: "editBandwidth", body: { backups: { bandwidth_bps: 1e9 } }, ifMatch: '"settings-4"' },
  ]);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Backups", exact: true })).toBeFocused();
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test("renders changed values, missing observations and read-only permissions", async ({ page }) => {
  const { requests, errors } = await mount(page, "/admin/backups/?alternate=1");
  await expect(page.getByRole("row", { name: /Offsite vault/ })).toContainText("Unknown");
  await expect(page.getByText("250 Mbit/s")).toBeVisible();
  await expect(page.getByText("No system backup policy configured.")).toBeVisible();
  await expect(page.getByText("No recent runs.")).toBeVisible();
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
