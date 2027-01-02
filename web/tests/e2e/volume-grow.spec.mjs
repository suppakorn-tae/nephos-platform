// Exercises U31-S5 through S3 with synthetic owner responses and records both themes.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const reference = {
  projectName: "ml", draft: "150", role: "member",
  volume: {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07", project_id: "project-ml",
    name: "dev-1-data", size_gib: 100, kind: "data", state: "ready", attachment: "in_use",
    attached_to: { id: "orb-dev-1", name: "dev-1" }, device_name: "vdb",
    node: { id: "node-forge-1", name: "forge-1" }, pool: { id: "pool-nvme", name: "nvme-thin" },
    created_at: "2026-11-28T12:00:00Z", etag: '"v1"',
  },
};
const alternate = {
  projectName: "Archive", draft: "84", role: "member",
  volume: {
    ...reference.volume, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", project_id: "project-archive",
    name: "archive-cache", size_gib: 64, attachment: "detached", attached_to: null, device_name: null, etag: '"v4"',
  },
};
const path = "/test-volume-grow/";
let styles;
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/volume-grow.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s5-fixture",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = Object.fromEntries(outputFiles.map(file => [file.path.split("/").at(-1), file.text]));
});

async function mount(page, data = reference) {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname === "/api" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>S5 Grow volume</title>
      ${styles}<link rel="stylesheet" href="${path}volume-grow.css"></head><body>
      <div id="fixture"></div><script>globalThis.s5Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script src="${path}volume-grow.js"></script></body></html>` });
    const filename = pathname.startsWith(path) && pathname.slice(path.length);
    if (Object.hasOwn(assets, filename)) return route.fulfill({
      contentType: filename.endsWith(".js") ? "text/javascript" : "text/css", body: assets[filename],
    });
    if (pathname.startsWith("/_next/static/") || pathname.startsWith("/fonts/") || pathname === "/nephos.svg") {
      return route.fulfill({ path: fileURLToPath(new URL(`../../out${pathname}`, import.meta.url)) });
    }
    return route.abort();
  });
  await page.goto(path);
  return requests;
}

const events = page => page.evaluate(() => globalThis.s5Events);
const entry = page => page.getByRole("button", { name: "Grow", exact: true });

for (const [theme, width] of [["light", 1444], ["dark", 1444], ["light", 320]]) {
  test(`S5 renders the ${theme} layout at ${width}px and restores keyboard focus`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 904 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const requests = await mount(page);
    await entry(page).press("Enter");
    const dialog = page.getByRole("dialog", { name: "Grow dev-1-data" });
    const field = dialog.getByRole("textbox", { name: "New size" });
    const decrease = dialog.getByRole("button", { name: "Decrease size by 1 GiB" });
    const increase = dialog.getByRole("button", { name: "Increase size by 1 GiB" });
    const cancel = dialog.getByRole("button", { name: "Cancel", exact: true });
    const submit = dialog.getByRole("button", { name: "Grow to 150 GiB" });
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("150");
    await expect(dialog.getByText("Now 100 GiB. Volumes never shrink.")).toBeVisible();
    await expect(dialog.getByText("100 GiB current")).toBeVisible();
    await expect(dialog.getByText("+50 GiB", { exact: false })).toBeVisible();
    await expect(dialog.getByText("dev-1 sees the new size at once. Grow the file system inside it with resize2fs.", { exact: true })).toBeVisible();

    const box = await dialog.boundingBox();
    const bar = await dialog.locator(".volume-grow-bar").boundingBox();
    const currentSegment = await dialog.locator(".volume-grow-bar span").first().boundingBox();
    expect(Math.abs(currentSegment.width / bar.width - 2 / 3)).toBeLessThan(.01);
    expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(2);
    expect(Math.abs(box.y + box.height / 2 - 452)).toBeLessThan(2);
    expect(bar.y).toBeGreaterThan((await field.boundingBox()).y);
    expect((await submit.boundingBox()).y).toBeGreaterThan(bar.y);
    if (width === 320) {
      expect(box.width).toBeLessThan(width);
      expect(await dialog.evaluate(element => element.scrollWidth)).toBe(await dialog.evaluate(element => element.clientWidth));
      for (const control of [field, decrease, increase, cancel, submit]) {
        expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
      expect((await submit.boundingBox()).y).toBeGreaterThan((await cancel.boundingBox()).y);
    } else {
      expect(box.width).toBeCloseTo(480, 0);
      expect((await submit.boundingBox()).y).toBe((await cancel.boundingBox()).y);
    }

    await page.evaluate(() => globalThis.document.fonts.ready);
    if (theme === "light" && width === 1444) {
      const session = await page.context().newCDPSession(page);
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".volume-grow-header h2" });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(/Inter/)]));
      await session.detach();
    }
    const name = `s5-grow-volume-${theme}-${width}.png`;
    await testInfo.attach(name, { body: await page.screenshot(), contentType: "image/png" });
    if (process.env.S5_EVIDENCE) {
      await mkdir(process.env.S5_EVIDENCE, { recursive: true });
      await page.screenshot({ path: join(process.env.S5_EVIDENCE, name) });
    }
    await page.keyboard.press("Shift+Tab");
    await expect(dialog.getByRole("button", { name: "Close grow volume" })).toBeFocused();
    for (const control of [field, decrease, increase, cancel, submit]) {
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(entry(page)).toBeFocused();
    await entry(page).press("Enter");
    await cancel.click();
    await expect(entry(page)).toBeFocused();
    await page.reload();
    await expect(entry(page)).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect(await events(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("S5 preserves the draft on 412 and requires review before another explicit submission", async ({ page }) => {
  const requests = await mount(page, { ...alternate, response: "stale" });
  await entry(page).click();
  const dialog = page.getByRole("dialog", { name: "Grow archive-cache" });
  const field = dialog.getByRole("textbox", { name: "New size" });
  await expect(dialog.getByText("64 GiB current")).toBeVisible();
  await expect(dialog.getByText("+20 GiB", { exact: false })).toBeVisible();
  await expect(dialog.getByText(/After attaching/)).toBeVisible();
  await field.fill("63");
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await field.press("Enter");
  await field.fill("64");
  await field.press("Enter");
  await field.fill("90.5");
  await field.press("Enter");
  expect(await events(page)).toEqual([]);
  await field.fill("90");
  await dialog.getByRole("button", { name: "Increase size by 1 GiB" }).press("Enter");
  await expect(field).toHaveValue("91");
  await dialog.getByRole("button", { name: "Decrease size by 1 GiB" }).press("Enter");
  const submit = dialog.getByRole("button", { name: "Grow to 90 GiB" });
  await submit.click();
  const scope = { project: alternate.volume.project_id, volume: alternate.volume.id };
  const grow = { kind: "growVolume", ...scope, body: { size_gib: 90 } };
  await expect(dialog.getByRole("alert")).toContainText("grow-412");
  await expect(field).toHaveValue("90");
  const refresh = dialog.getByRole("button", { name: "Refresh and review" });
  await expect(refresh).toBeFocused();
  await expect(submit).toBeDisabled();
  await field.press("Enter");
  expect(await events(page)).toEqual([{ ...grow, ifMatch: '"v4"' }]);
  await refresh.press("Enter");
  await expect(field).toBeFocused();
  await expect(dialog.getByText("74 GiB current")).toBeVisible();
  await expect(dialog.getByText("+16 GiB", { exact: false })).toBeVisible();
  await expect(field).toHaveValue("90");
  const reviewed = [{ ...grow, ifMatch: '"v4"' }, { kind: "getVolume", ...scope }];
  expect(await events(page)).toEqual(reviewed);
  await submit.click();
  await expect(dialog).toHaveCount(0);
  expect(await events(page)).toEqual([...reviewed, { ...grow, ifMatch: '"refreshed"' }]);
  await page.reload();
  await expect(entry(page)).toBeVisible();
  expect(await events(page)).toEqual([]);
  expect(requests).toEqual([]);
});

test("S5 follows permissions at entry and while a rejected draft remains open", async ({ page }) => {
  const requests = await mount(page, { ...alternate, response: "rejected" });
  await entry(page).click();
  const dialog = page.getByRole("dialog", { name: "Grow archive-cache" });
  const submit = dialog.getByRole("button", { name: "Grow to 84 GiB" });
  await submit.click();
  await expect(dialog.getByRole("alert")).toContainText("grow-422");
  await expect(dialog.getByText("You need permission to grow this volume.")).toBeVisible();
  const field = dialog.getByRole("textbox", { name: "New size" });
  await expect(field).toHaveValue("84");
  await expect(field).toHaveAttribute("readonly", "");
  await expect(submit).toBeDisabled();
  await field.press("Enter");
  expect(await events(page)).toHaveLength(1);
  await dialog.getByRole("button", { name: "Close grow volume" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(entry(page)).toBeFocused();
  await expect(entry(page)).toBeDisabled();
  await entry(page).press("Enter");
  await expect(dialog).toHaveCount(0);
  expect(await events(page)).toHaveLength(1);
  expect(requests).toEqual([]);
});
