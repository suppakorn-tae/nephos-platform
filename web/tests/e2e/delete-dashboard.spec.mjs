// Exercises O19 with the shared dashboard shell and a test-only delete owner.
import { expect, test } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { build } from "esbuild";
import { fileURLToPath, URL } from "node:url";

const path = "/test-o19/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles, "the dashboard export links its compiled styles").toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/delete-dashboard.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-o19",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

async function mount(page, { search = "", remove = () => 204 } = {}) {
  const writes = [];
  const requests = [];
  await page.exposeFunction("observeDeleteDashboard", intent => { writes.push(intent); return remove(writes.length); });
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });
  await page.route("**/api/**", route => route.abort());
  await page.route(`**${path}fixture.js`, route => route.fulfill({ contentType: "text/javascript", body: assets.js }));
  await page.route(`**${path}fixture.css`, route => route.fulfill({ contentType: "text/css", body: assets.css }));
  await page.route(url => url.pathname === path, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>O19 Delete dashboard</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"><script defer src="${path}fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>`,
  }));
  await page.goto(path + search);
  return { writes, requests };
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const dialog = page => page.getByRole("alertdialog");
const cancel = page => button(dialog(page), "Cancel");
const confirm = page => button(dialog(page), "Delete");
const entry = (page, name) => button(page, `Delete ${name}`);
const impact = "The dashboard and its saved chart queries will be removed from ml. Recorded metrics and alert policies stay available.";

async function capture(page, name) {
  if (env.U38_O19_SCREENSHOTS) {
    await mkdir(env.U38_O19_SCREENSHOTS, { recursive: true });
    await page.screenshot({ path: join(env.U38_O19_SCREENSHOTS, name), animations: "disabled" });
  }
}

for (const [captureName, theme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
  test(`O19 ${captureName} renders the design confirmation and drives the deleteDashboard intent`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const { writes, requests } = await mount(page);
    // Reloading the entry page must not mutate anything before the dialog opens.
    await page.reload();
    expect(writes).toEqual([]);
    expect(requests).toEqual([]);
    await entry(page, "Training overview").press("Enter");
    await expect(cancel(page)).toBeFocused();
    await expect(dialog(page)).toHaveAccessibleName("Delete Training overview?");
    await expect(dialog(page).getByText(impact)).toBeVisible();
    await expect(confirm(page)).toBeEnabled();
    await expect(dialog(page)).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    await capture(page, `O19-${captureName}.png`);

    await confirm(page).press("Enter");
    await expect(dialog(page)).toHaveCount(0);
    expect(writes).toHaveLength(1);
    expect(writes[0].projectId).toBe("project-ml");
    expect(writes[0].dashboardId).toBe("dashboard-training");
    expect(writes[0].ifMatch).toBe('"dash-training-v1"');
    expect(requests).toEqual([]);
    // The deleted dashboard leaves the list without a reload.
    await expect(entry(page, "Training overview")).toHaveCount(0);
    await expect(entry(page, "Capacity")).toBeVisible();
  });
}

test("O19 returns focus to the entry action on Escape and Cancel without submitting", async ({ page }) => {
  const { writes, requests } = await mount(page);
  await entry(page, "Training overview").press("Enter");
  await expect(cancel(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(entry(page, "Training overview")).toBeFocused();
  await entry(page, "Capacity").press("Enter");
  await cancel(page).press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  await expect(entry(page, "Capacity")).toBeFocused();
  expect(writes).toEqual([]);
  expect(requests).toEqual([]);
});

test("O19 surfaces 412, keeps the dialog open and retries with the refreshed etag", async ({ page }) => {
  const { writes, requests } = await mount(page, { remove: count => count === 1 ? 412 : 204 });
  await entry(page, "Training overview").press("Enter");
  await confirm(page).press("Enter");
  const alert = dialog(page).getByRole("alert");
  await expect(alert).toContainText("PRECONDITION_FAILED");
  await expect(alert).toContainText("precondition-412");
  await expect(dialog(page)).toBeVisible();
  await expect(confirm(page)).toBeEnabled();
  await confirm(page).press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  expect(writes).toHaveLength(2);
  expect(writes[0].ifMatch).toBe('"dash-training-v1"');
  expect(writes[1].ifMatch).toBe('"dash-training-v2"');
  expect(requests).toEqual([]);
});

test("O19 omits If-Match for a dashboard without an etag", async ({ page }) => {
  const { writes, requests } = await mount(page);
  await entry(page, "Capacity").press("Enter");
  await expect(dialog(page)).toHaveAccessibleName("Delete Capacity?");
  await confirm(page).press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(writes[0].dashboardId).toBe("dashboard-capacity");
  expect("ifMatch" in writes[0]).toBe(false);
  expect(requests).toEqual([]);
});

test("O19 keeps Delete closed for viewers while getDashboard data renders", async ({ page }) => {
  const { writes, requests } = await mount(page, { search: "?viewer" });
  await entry(page, "Training overview").press("Enter");
  await expect(dialog(page)).toHaveAccessibleName("Delete Training overview?");
  await expect(dialog(page).getByText(impact)).toBeVisible();
  await expect(dialog(page).getByText("You need permission to delete dashboards.")).toBeVisible();
  await expect(confirm(page)).toBeDisabled();
  await confirm(page).click({ force: true });
  await expect(dialog(page)).toHaveCount(1);
  expect(writes).toEqual([]);
  expect(requests).toEqual([]);
});
