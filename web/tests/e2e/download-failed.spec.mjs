// Verifies U15-A28 from the catalog entry with owner-provided operation data.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test as base } from "@playwright/test";
import { build } from "esbuild";
import { alternateOperation, operation } from "../fixtures/download-progress.mjs";
import { fixtureId } from "../fixtures/enable-image.mjs";

const observed = {
  title: "Fedora Cloud 43", destination: "forge-1", source: "Fedora Cloud",
  progressLabel: "Verification failed", copied: { bytes: 470 * 1048576, totalBytes: 470 * 1048576 },
  canView: true, canRetry: true,
  operation: {
    ...operation, id: fixtureId(68), state: "failed", progress_pct: 100,
    steps: operation.steps.map(step => ({
      ...step, state: ["done", "done", "failed", "skipped"][step.seq - 1],
    })),
    error: {
      type: "about:blank", title: "Checksum mismatch", status: 500, code: "INTERNAL",
      detail: "Strata discarded the file. Retry with the verified catalog entry or refresh the catalog first.",
      request_id: "req-catalog-digest",
    },
  },
};

const test = base.extend({
  // eslint-disable-next-line no-empty-pattern
  assets: [async ({}, use) => {
    const html = await readFile(new URL("../../out/admin/images/index.html", import.meta.url), "utf8");
    const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
    expect(styles).toBeTruthy();
    const { outputFiles } = await build({
      entryPoints: [fileURLToPath(new URL("../fixtures/download-failed.tsx", import.meta.url))],
      bundle: true, jsx: "automatic", write: false, outdir: "/virtual-a28",
      define: { "process.env.NODE_ENV": '"production"' },
    });
    await use({
      styles: styles.join(""),
      css: outputFiles.find(file => file.path.endsWith(".css")).text,
      script: outputFiles.find(file => file.path.endsWith(".js")).text,
    });
  }, { scope: "worker" }],
  openFixture: async ({ page, assets }, use) => {
    await use(async observation => {
      const views = [], retries = [], requests = [];
      await page.addInitScript(result => { globalThis.initialDownloadFailure = result; }, observation);
      await page.exposeFunction("viewFailedDownload", id => { views.push(id); });
      await page.exposeFunction("reviewDownloadRetry", () => { retries.push("review"); });
      await page.route("**/api/**", route => {
        requests.push(route.request().method());
        return route.abort();
      });
      await page.route("**/test-a28.js", route => route.fulfill({ contentType: "text/javascript", body: assets.script }));
      await page.route("**/test-a28/", route => route.fulfill({ contentType: "text/html", body: `
        <!doctype html><html lang="en"><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Images</title>${assets.styles}<style>${assets.css}
          .a28-fixture-search { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
          @media (max-width: 30rem) { .a28-fixture-search { display: none; } }
        </style>
        <div id="fixture"></div><script defer src="/test-a28.js"></script>` }));
      await page.goto("/test-a28/");
      return { views, retries, requests };
    });
  },
});

test.use({ colorScheme: "light", reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });

async function capture(page, state) {
  const evidence = process.env.A28_EVIDENCE_DIR;
  if (!evidence) return;
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(evidence, `U15-A28-${state}.png`) });
}

const triggerFor = page => page.getByRole("button", { name: "View download failure" });

test("opens the observed failure, preserves keyboard exit, and emits only explicit actions", async ({ page, openFixture }) => {
  const { views, retries, requests } = await openFixture(observed);
  const trigger = triggerFor(page);
  await expect(trigger).toBeVisible();
  await capture(page, "catalog-1440");
  await trigger.press("Enter");

  const drawer = page.getByRole("dialog", { name: observed.title });
  const cancel = drawer.getByRole("button", { name: "Cancel" });
  const dismiss = drawer.getByRole("button", { name: "Dismiss download failure" });
  const view = drawer.getByRole("button", { name: "View operation" });
  const retry = drawer.getByRole("button", { name: "Retry download" });
  await expect(cancel).toBeFocused();
  await expect(dismiss).toBeVisible();
  await expect(drawer.getByText("Download failed", { exact: true })).toBeVisible();
  await expect(drawer.getByText(observed.destination)).toBeVisible();
  await expect(drawer.getByText(observed.source, { exact: true })).toBeVisible();
  await expect(drawer.getByRole("progressbar", { name: "Verification failed" })).toHaveAttribute("value", "100");
  await expect(drawer.getByText("470 of 470 MiB")).toBeVisible();
  await expect(drawer.getByRole("listitem")).toHaveText([
    "1Reserve spaceDone", "2Download imageDone", "3Verify SHA-256Failed", "4Enable for new OrbsSkipped",
  ]);
  for (const message of [observed.operation.error.title, observed.operation.error.detail,
    observed.operation.error.request_id]) {
    await expect(drawer.getByRole("alert")).toContainText(message);
  }
  await expect(drawer.getByText(observed.operation.id)).toBeVisible();

  await page.evaluate(() => globalThis.document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  for (const [selector, family] of [[".download-progress dt", "Inter"],
    [".download-progress-id code", "IBM Plex Mono"]]) {
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
  }
  await cdp.detach();

  const light = await drawer.evaluate(element => globalThis.getComputedStyle(element).backgroundColor);
  await capture(page, "light-1440");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(drawer).not.toHaveCSS("background-color", light);
  await capture(page, "dark-1440");
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(retry).toBeInViewport();
    expect(await drawer.evaluate(el => el.scrollWidth === el.clientWidth &&
      el.getBoundingClientRect().right <= globalThis.innerWidth)).toBe(true);
  }
  await capture(page, "dark-320");
  await page.setViewportSize({ width: 320, height: 568 });

  await page.keyboard.press("Shift+Tab");
  await expect(view).toBeFocused();
  await expect(view).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect.poll(() => views).toEqual([observed.operation.id]);
  await page.keyboard.press("Tab");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(retry).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => retries).toEqual(["review"]);
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.press("Enter");
  await dismiss.click();
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await page.reload();
  await expect(drawer).toHaveCount(0);
  await trigger.press("Enter");
  await expect(drawer.getByText(observed.operation.id)).toBeVisible();
  await cancel.press("Enter");
  await expect(trigger).toBeFocused();
  expect(retries).toEqual(["review"]);
  expect(requests).toEqual([]);
});

test("renders a changed failure and suppresses callbacks when the owner revokes permission", async ({ page, openFixture }) => {
  const { request_id, ...error } = alternateOperation.error;
  const alternative = {
    title: "Alpine Linux 3.25", source: "Alpine mirror", destination: "Shared image library",
    canView: true, canRetry: true, operation: { ...alternateOperation, error },
  };
  const { views, retries, requests } = await openFixture(alternative);
  await triggerFor(page).press("Enter");
  const drawer = page.getByRole("dialog", { name: alternative.title });
  await expect(drawer.getByText(alternative.destination)).toBeVisible();
  await expect(drawer.getByText(alternative.source)).toBeVisible();
  await expect(drawer.getByText(alternative.operation.id)).toBeVisible();
  await expect(drawer.getByRole("listitem").last()).toHaveText("2Check image lengthFailed");
  await expect(drawer.getByRole("alert")).toContainText(error.detail);
  await expect(drawer.getByRole("alert")).not.toContainText("Request ID");
  await expect(drawer.getByText(request_id)).toHaveCount(0);
  await expect(drawer.getByRole("progressbar")).toHaveCount(0);

  const retry = drawer.getByRole("button", { name: "Retry download" });
  const view = drawer.getByRole("button", { name: "View operation" });
  await retry.focus();
  await page.evaluate(result => globalThis.observeDownloadFailure(result),
    { ...alternative, canView: false, canRetry: false });
  await expect(retry).toBeFocused();
  await expect(retry).toBeDisabled();
  await expect(view).toBeDisabled();
  await page.keyboard.press("Enter");
  await view.focus();
  await page.keyboard.press("Space");
  await capture(page, "permissions-1440");
  await drawer.getByRole("button", { name: "Cancel" }).press("Enter");
  await expect(triggerFor(page)).toBeFocused();
  expect(views).toEqual([]);
  expect(retries).toEqual([]);
  expect(requests).toEqual([]);
});
