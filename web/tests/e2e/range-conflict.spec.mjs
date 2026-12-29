// Exercises A65 from the A19 conflict entry point and renders its typed states.
/* global document, getComputedStyle, innerWidth */
import { readFile } from "node:fs/promises";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { alternateConflict, conflictSession, referenceConflict, referenceProjects } from "../fixtures/range-conflict";

const now = "2026-12-28T12:00:00Z";
const nodeIds = ["forge-1", "forge-2", "hestia", "atlas"].map((name, index) =>
  ({ id: `0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b${String(index + 20).padStart(2, "0")}`, name }));
const status = {
  status: "degraded", voters: 3, voters_up: 3, nodes: 4, nodes_up: 3, quorum: "holds",
  leader: nodeIds[0], down: [{ node: nodeIds[1], since: now }],
};

const entryFor = cidr => page => page.getByRole("button", { name: new RegExp(`Review ${cidr.replace(/\./g, "\\.")}`) });
const drawer = page => page.getByRole("dialog", { name: "Range conflict", exact: true });

async function mount(page, ranges = [referenceConflict]) {
  const state = { admin: true, ranges, detailFails: false, reads: 0, writes: [] };
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET") {
      state.writes.push({ method: request.method(), pathname });
      return route.fulfill({ status: 405 });
    }
    if (pathname === "/api/v1/auth/session") return route.fulfill({ json: conflictSession(state.admin) });
    if (pathname === "/api/v1/me") return route.fulfill({ json: {
      account: { ...conflictSession(state.admin).account, is_admin: state.admin },
      project_limit: { created_projects: 0, over_limit: false }, can_create_projects: state.admin,
    } });
    if (pathname === "/api/v1/cluster/status") return route.fulfill({ json: status });
    if (pathname === "/api/v1/admin/cluster") return route.fulfill({ json: { status, capacity: {} } });
    if (pathname === "/api/v1/admin/reserved-ranges")
      return route.fulfill({ json: { items: state.ranges, total_size: state.ranges.length } });
    if (pathname.startsWith("/api/v1/admin/reserved-ranges/")) {
      state.reads++;
      if (state.detailFails) {
        return route.fulfill({ status: 503, json: {}, headers: { "x-request-id": "a65-read-failure" } });
      }
      const row = state.ranges.find(item => pathname.endsWith(`/${item.id}`));
      return route.fulfill({ json: row });
    }
    if (pathname === "/api/v1/admin/ip-pools") return route.fulfill({ json: { items: [] } });
    return route.fulfill({ status: 404 });
  });
  await page.goto("/admin/network/");
  return state;
}

async function shot(page, name) {
  if (!env.A65_SCREENSHOTS) return;
  await mkdir(env.A65_SCREENSHOTS, { recursive: true });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({ path: join(env.A65_SCREENSHOTS, name + ".png"), animations: "disabled" });
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
});

test("A65 opens by keyboard from the conflict entry, shows observed fields and exits without writing", async ({ page }) => {
  const state = await mount(page);
  const entry = entryFor(referenceConflict.cidr)(page);
  await expect(entry).toBeVisible();
  await entry.focus();
  await page.keyboard.press("Enter");
  const dialog = drawer(page);
  const heading = dialog.getByRole("heading", { name: "Range conflict", exact: true });
  await expect(heading).toBeFocused();
  await expect(dialog.getByText(referenceConflict.cidr, { exact: true })).toBeVisible();
  await expect(dialog.getByText(referenceConflict.label, { exact: true })).toBeVisible();
  await expect(dialog.getByText("lab-legacy", { exact: true })).toBeVisible();
  // The MVP 1 ReservedRange contract carries VPC refs without projects, so the
  // owner has no authorized source for the project row and it stays unavailable.
  await expect(dialog.getByText("Unavailable", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Next step" })).toBeVisible();
  await shot(page, "light-1444");

  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Close range conflict" })).toBeFocused();
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();

  const background = () => dialog.evaluate(element => getComputedStyle(element).backgroundColor);
  const light = await background();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(background).not.toBe(light);
  await shot(page, "dark-1444");
  await page.emulateMedia({ colorScheme: "light" });

  await page.setViewportSize({ width: 320, height: 900 });
  expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 900 });
  expect(await dialog.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await expect(close).toBeInViewport();
  await shot(page, "narrow-320");
  await page.setViewportSize({ width: 1444, height: 904 });

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(entry).toBeFocused();
  await entry.click();
  await expect(heading).toBeFocused();
  await close.click();
  await expect(dialog).toBeHidden();
  await expect(entry).toBeFocused();

  await page.reload();
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry).toBeVisible();
  expect(state.writes).toEqual([]);
});

test("A65 follows changed fixture values and recovers from a failed read without resubmitting", async ({ page }) => {
  const state = await mount(page, [alternateConflict]);
  const entry = entryFor(alternateConflict.cidr)(page);
  await entry.click();
  const dialog = drawer(page);
  await expect(dialog.getByText(alternateConflict.cidr, { exact: true })).toBeVisible();
  await expect(dialog.getByText(alternateConflict.label, { exact: true })).toBeVisible();
  await expect(dialog.getByText("gpu-farm", { exact: true })).toBeVisible();
  await expect(dialog.getByText("edge-cache", { exact: true })).toBeVisible();
  await shot(page, "conflict-alternate");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();

  state.detailFails = true;
  await entry.click();
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText("Could not load the range conflict.");
  await expect(alert).toContainText("a65-read-failure");
  await shot(page, "failure");
  state.detailFails = false;
  await dialog.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "Range conflict", exact: true })).toBeFocused();
  await expect(dialog.getByText("gpu-farm", { exact: true })).toBeVisible();
  expect(state.writes).toEqual([]);
});

test("A65 renders the reference and permission states from typed props", async ({ page }) => {
  // The drawer styles ship in the network route chunk, not the root shell.
  const html = await readFile(new URL("../../out/admin/network/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g).join("");
  const bundle = kind => build({
    stdin: {
      loader: "tsx",
      resolveDir: fileURLToPath(new URL("../../", import.meta.url)),
      contents: `
        import { createRoot } from "react-dom/client";
        import { RangeConflict } from "./app/admin/network/range-conflict";
        import { referenceConflict, referenceProjects } from "./tests/fixtures/range-conflict";
        function Fixture() {
          const state = ${JSON.stringify({ kind, range: kind === "ready" ? referenceConflict : undefined,
            projects: kind === "ready" ? referenceProjects : undefined })};
          return <RangeConflict state={state} onClose={() => {}} onRetry={() => {}} />;
        }
        createRoot(document.getElementById("fixture")).render(<Fixture />);
      `,
    },
    bundle: true, jsx: "automatic", write: false, loader: { ".css": "empty" },
  });
  const ready = await bundle("ready");
  const denied = await bundle("denied");
  await page.route("**/test-a65.js", route => route.fulfill({
    contentType: "text/javascript", body: ready.outputFiles[0].text,
  }));
  await page.route("**/test-a65-denied.js", route => route.fulfill({
    contentType: "text/javascript", body: denied.outputFiles[0].text,
  }));
  const serve = async (path, script) => {
    await page.route(`${path}`, route => route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>A65 fixture</title>${styles}
        <script defer src="${script}"></script></head><body><div id="fixture"></div></body></html>`,
    }));
    await page.goto(path);
  };

  await serve("/test-a65/", "/test-a65.js");
  const dialog = drawer(page);
  await expect(dialog.getByRole("heading", { name: "Range conflict", exact: true })).toBeFocused();
  await expect(dialog.getByText("ml", { exact: true })).toBeVisible();
  await shot(page, "reference-1444");
  await page.setViewportSize({ width: 320, height: 900 });
  expect(await dialog.boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 900 });
  await shot(page, "reference-narrow-320");
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "dark" });
  await shot(page, "reference-dark");

  await serve("/test-a65-denied/", "/test-a65-denied.js");
  await expect(drawer(page).getByText("Range conflict access unavailable.")).toBeVisible();
  await shot(page, "permission");
});
