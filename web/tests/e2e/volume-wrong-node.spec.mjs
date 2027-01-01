import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const path = "/test-s17/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles, "the dashboard export links its compiled styles").toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/volume-wrong-node.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/virtual-s17",
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
  };
});

async function mount(page, search = "") {
  const requests = [];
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
      <title>S17 Wrong node</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"><script defer src="${path}fixture.js"></script>
      </head><body><div id="fixture"></div></body></html>`,
  }));
  await page.goto(path + search);
  return requests;
}

const button = (scope, name) => scope.getByRole("button", { name, exact: true });
const drawer = page => page.getByRole("dialog", { name: "Wrong node" });
const choices = page => page.evaluate(() => globalThis.s17Choices);

for (const [theme, width] of [["light", 1440], ["dark", 1440], ["light", 320]]) {
  test(`S17 shows the blocked attach in ${theme} at ${width}px and supports keyboard dismissal`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    const requests = await mount(page);
    const entry = button(page, "Attach scratch-old");
    await entry.press("Enter");
    const dialog = drawer(page);
    const close = button(dialog, "Close");
    const choose = button(dialog, "Choose another Orb");
    const warning = dialog.getByRole("alert");
    const comparison = dialog.getByRole("region", { name: "Different nodes" });
    await expect(close).toBeFocused();
    await expect(dialog.getByText("Attach volume", { exact: true })).toBeVisible();
    await expect(dialog.getByText("scratch-old · hestia", { exact: true })).toBeVisible();
    await expect(dialog.getByText("dev-1 · forge-1", { exact: true })).toBeVisible();
    await expect(warning).toContainText("Node mismatch");
    await expect(warning).toContainText("The volume and Orb must be on the same node. Pick an Orb on hestia.");
    await expect(comparison).toContainText("Volume · scratch-old");
    await expect(comparison).toContainText("Orb · dev-1");
    await expect(comparison).toContainText("≠");
    await expect(button(dialog, "Attach")).toHaveCount(0);
    await expect(dialog).toHaveCSS("background-color", theme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");
    expect(await dialog.boundingBox()).toEqual(width === 320
      ? { x: 0, y: 0, width: 320, height: 900 }
      : { x: 920, y: 48, width: 520, height: 852 });
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBe(width);
    await expect(choose).toBeInViewport();

    await page.keyboard.press("Tab");
    await expect(choose).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(entry).toBeFocused();

    const filter = page.getByRole("searchbox", { name: "Filter by name or Orb" });
    await filter.fill("scratch");
    await entry.press("Enter");
    await close.press("Enter");
    await expect(entry).toBeFocused();
    await expect(filter).toHaveValue("scratch");
    await entry.press("Enter");
    await button(dialog, "Close wrong node drawer").press("Enter");
    await expect(entry).toBeFocused();
    expect(await choices(page)).toEqual([]);

    await entry.press("Enter");
    await expect(dialog).toBeVisible();
    await page.reload();
    await expect(entry).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect(await choices(page)).toEqual([]);
    expect(requests).toEqual([]);
  });
}

test("S17 hands the selected volume and required node back to the Orb picker", async ({ page }) => {
  const requests = await mount(page, "?alternate");
  const entry = button(page, "Attach archive-data");
  await entry.press("Enter");
  const dialog = drawer(page);
  await expect(dialog.getByText("archive-data · recovery-node", { exact: true })).toBeVisible();
  await expect(dialog.getByText("builder · build-node", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("alert")).toContainText("Pick an Orb on recovery-node.");
  await button(dialog, "Choose another Orb").press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Choose an Orb on recovery-node", { exact: true })).toBeVisible();
  expect(await choices(page)).toEqual([{
    projectId: "project-rescue", volumeId: "volume-archive-data", nodeId: "node-recovery-node",
  }]);
  expect(requests).toEqual([]);
});

test("S17 requires distinct node IDs and respects attach permission", async ({ page }) => {
  const requests = await mount(page, "?alternate&same-node");
  const entry = button(page, "Attach archive-data");
  await entry.press("Enter");
  // The node IDs agree even though the display names differ.
  await expect(drawer(page)).toHaveCount(0);

  await page.goto(path + "?alternate&viewer");
  await expect(page.getByRole("rowheader", { name: "archive-data" })).toBeVisible();
  await expect(entry).toBeHidden();
  await expect(drawer(page)).toHaveCount(0);

  await page.goto(path + "?alternate");
  await entry.press("Enter");
  await expect(button(drawer(page), "Choose another Orb")).toBeVisible();
  await page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event("revoke-volume-attach")));
  await expect(button(drawer(page), "Choose another Orb")).toHaveCount(0);
  await button(drawer(page), "Close").press("Enter");
  await expect(drawer(page)).toHaveCount(0);
  await expect(entry).toBeHidden();
  expect(await choices(page)).toEqual([]);
  expect(requests).toEqual([]);
});
