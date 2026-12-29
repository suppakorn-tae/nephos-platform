// Exercises A27 with exported dashboard styles and a test-only Images owner.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test as base } from "@playwright/test";
import { build } from "esbuild";
import { alternateOperation, operation } from "../fixtures/download-progress.mjs";

const evidence = process.env.A27_EVIDENCE_DIR;
const test = base.extend({
  // eslint-disable-next-line no-empty-pattern
  assets: [async ({}, use) => {
    const html = await readFile(new URL("../../out/admin/images/index.html", import.meta.url), "utf8");
    const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
    expect(styles).toBeTruthy();
    const { outputFiles } = await build({
      entryPoints: [fileURLToPath(new URL("../fixtures/download-progress.tsx", import.meta.url))],
      bundle: true, jsx: "automatic", write: false, outdir: "/virtual-a27",
      define: { "process.env.NODE_ENV": '"production"' },
    });
    await use({
      styles: styles.join(""),
      css: outputFiles.find(file => file.path.endsWith(".css")).text,
      script: outputFiles.find(file => file.path.endsWith(".js")).text,
    });
  }, { scope: "worker" }],
  openFixture: async ({ page, assets }, use) => {
    await use(async () => {
      const starts = [], views = [], requests = [];
      await page.exposeFunction("startDownloadFixture", () => { starts.push("enable"); });
      await page.exposeFunction("viewDownloadFixture", id => { views.push(id); });
      await page.route("**/api/**", route => {
        requests.push(route.request().method());
        return route.abort();
      });
      await page.route("**/test-a27.js", route => route.fulfill({ contentType: "text/javascript", body: assets.script }));
      await page.route("**/test-a27/", route => route.fulfill({ contentType: "text/html", body: `
        <!doctype html><html lang="en"><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Images</title>${assets.styles}<style>${assets.css}
          .a27-fixture-search { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
          @media (max-width: 30rem) { .a27-fixture-search { display: none; } }
        </style>
        <div id="fixture"></div><script defer src="/test-a27.js"></script>` }));
      await page.goto("/test-a27/");
      await expect(page.getByRole("heading", { name: "Images", exact: true, level: 1 })).toBeVisible();
      return { starts, views, requests };
    });
  },
});

test.use({ colorScheme: "light", reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });

async function capture(page, state) {
  if (!evidence) return;
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(evidence, `A27-${state}.png`) });
}

const running = {
  title: "Fedora Cloud 43", destination: "forge-1", source: "Fedora Cloud", canView: true,
  state: { kind: "observed", operation, copied: { bytes: 291 * 1048576, totalBytes: 470 * 1048576 } },
};

const observe = (page, observation) => page.evaluate(value => globalThis.observeDownloadFixture(value), observation);

test("A27 enters from Enable, follows observations, and reopens without redispatch", async ({ page, openFixture }) => {
  const { starts, views, requests } = await openFixture();
  await page.getByRole("button", { name: "Enable", exact: true }).press("Enter");
  const drawer = page.getByRole("dialog", { name: "Fedora Cloud 43" });
  const close = drawer.getByRole("button", { name: "Close", exact: true });
  const view = drawer.getByRole("button", { name: "View operation" });
  await expect(close).toBeFocused();
  await expect(drawer.getByRole("button", { name: "Dismiss download progress" })).toBeVisible();
  await expect(drawer.getByRole("progressbar")).not.toHaveAttribute("value");
  await expect(view).toHaveCount(0);
  await capture(page, "pending");

  await observe(page, running);
  await expect(drawer.getByRole("progressbar")).toHaveAttribute("value", "62");
  await expect(drawer.getByRole("listitem")).toHaveText([
    "1Reserve spaceDone", "2Download imageRunning", "3Verify SHA-256Waiting", "4Enable for new OrbsWaiting",
  ]);
  await expect(drawer.getByText(operation.id)).toBeVisible();
  await expect(drawer.getByText("291 of 470 MiB")).toBeVisible();
  await expect(close).toBeFocused();
  await capture(page, "observed-steps");
  await capture(page, "light-1440");

  await page.evaluate(() => globalThis.document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  for (const [selector, family] of [[".download-progress dt", "Inter"], [".download-progress-id code", "IBM Plex Mono"]]) {
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
  }
  await cdp.detach();

  await expect(drawer).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(drawer).toHaveCSS("background-color", "rgb(28, 30, 33)");
  await capture(page, "dark-1440");
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(view).toBeInViewport();
    expect(await drawer.evaluate(el => el.scrollWidth === el.clientWidth &&
      el.getBoundingClientRect().right <= globalThis.innerWidth)).toBe(true);
  }
  await capture(page, "dark-320");
  await page.setViewportSize({ width: 320, height: 568 });
  const id = drawer.getByText(operation.id);
  await id.scrollIntoViewIfNeeded();
  await expect(id).toBeInViewport();

  await page.keyboard.press("Tab");
  await expect(view).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => views).toEqual([operation.id]);
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  const reopen = page.getByRole("button", { name: "View progress" });
  await expect(reopen).toBeFocused();

  await page.reload();
  await expect(reopen).toBeVisible();
  await expect(drawer).toHaveCount(0);
  await reopen.press("Enter");
  await expect(drawer.getByText(operation.id)).toBeVisible();
  await close.press("Enter");
  await expect(reopen).toBeFocused();
  expect(starts).toEqual(["enable"]);
  expect(requests).toEqual([]);
});

test("A27 renders a changed operation, shows its failed step and respects permissions", async ({ page, openFixture }) => {
  const { starts, views, requests } = await openFixture();
  const failure = {
    title: "Alpine Linux 3.25", destination: "Shared image library", source: "Alpine mirror",
    canView: true, state: { kind: "observed", operation: alternateOperation },
  };
  await observe(page, failure);
  await page.getByRole("button", { name: "View progress" }).press("Enter");
  const drawer = page.getByRole("dialog", { name: failure.title });
  const view = drawer.getByRole("button", { name: "View operation" });
  await expect(drawer.getByText(failure.destination)).toBeVisible();
  await expect(drawer.getByText(failure.source)).toBeVisible();
  await expect(drawer.getByText(alternateOperation.id)).toBeVisible();
  await expect(drawer.getByRole("alert")).toContainText(alternateOperation.error.detail);
  await expect(drawer.getByRole("alert")).toContainText("Request ID req-image-length");
  await expect(drawer.getByRole("listitem").last()).toHaveText("2Check image lengthFailed");
  await expect(view).toBeEnabled();
  await capture(page, "failure-request-id");

  await view.focus();
  await observe(page, { ...failure, canView: false });
  await expect(view).toBeDisabled();
  await expect(view).toBeFocused();
  await page.keyboard.press("Enter");
  await capture(page, "permission-denied");

  await observe(page, { ...failure, state: { kind: "unavailable", message: "You no longer have access to this download." } });
  await expect(drawer.getByRole("alert")).toContainText("You no longer have access");
  await expect(drawer.getByText(alternateOperation.id)).toHaveCount(0);
  await expect(view).toHaveCount(0);
  await expect(drawer.getByRole("button", { name: "Close", exact: true })).toBeFocused();
  expect(starts).toEqual([]);
  expect(views).toEqual([]);
  expect(requests).toEqual([]);
});
