// Exercises T12 from its entry link through both owner-supplied recovery paths.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { chromium, expect } from "@playwright/test";
import { build, transformSync } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const origin = "http://t12.test";
const screenshots = process.env.T12_SCREENSHOTS;
const orbs = {
  projectName: "ml", service: "orbs", listLabel: "Orbs", requestedLabel: "gpu-old", result: "not-found",
  detail: "Private Orb details from a previous read", canSearchProjects: true,
};
const volumes = {
  projectName: "observability", service: "volumes", listLabel: "Volumes",
  requestedLabel: "archive-volume-with-a-long-name-that-must-wrap-on-a-phone", result: "not-found",
  detail: "Restricted volume details", canSearchProjects: false,
};

const fixtureStyles = `
  .t12-fixture { padding: .625rem var(--gutter) 2rem; overflow-wrap: anywhere; }
  .t12-fixture h1 { margin: 0 0 .875rem; font-size: var(--type-page-title); line-height: var(--leading-page-title); }
  .t12-fixture a { color: var(--accent-text); }
  .t12-crumb { margin: 0 0 .5rem; color: var(--text-secondary); font-size: var(--type-helper); line-height: var(--leading-helper); }
  .t12-crumb span { margin-inline: .25rem; color: var(--muted); }
  .not-found-icon .services-menu-icon { inline-size: 3rem; block-size: 3rem; }
`;

async function openFixture(browser, bundle, fixture, width, colorScheme) {
  const page = await browser.newPage({ viewport: { width, height: width < 768 ? 844 : 900 }, colorScheme,
    hasTouch: width < 768, reducedMotion: "reduce" });
  const unexpectedRequests = [];
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin && request.method() === "GET") {
      if (url.pathname === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: bundle.js });
      if (url.pathname === "/nephos.svg" || url.pathname === "/fonts/inter-variable.woff2") {
        return route.fulfill({ body: await readFile(new URL(`../public${url.pathname}`, import.meta.url)),
          contentType: url.pathname.endsWith(".svg") ? "image/svg+xml" : "font/woff2" });
      }
      if (url.pathname === "/") {
        return route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><html lang="en">
          <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
          <link rel="icon" href="data:,">
          <style>${bundle.css}${fixtureStyles}</style><div id="fixture"></div>
          <script>globalThis.fixture = ${JSON.stringify(fixture).replaceAll("<", "\\u003c")}</script>
          <script src="/fixture.js"></script>` });
      }
    }
    unexpectedRequests.push([request.method(), request.url()]);
    return route.abort();
  });
  await page.goto(origin);
  return { page, unexpectedRequests };
}

async function capture(page, state) {
  if (!screenshots) return;
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(screenshots, `T12-${state}.png`), fullPage: true });
}

test("T12 renders only the recovery actions and label supplied by the owner", async () => {
  const jsx = registerHooks({
    load(url, context, nextLoad) {
      if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
      if (!url.endsWith(".tsx")) return nextLoad(url, context);
      const { code } = transformSync(readFileSync(new URL(url), "utf8"), { loader: "tsx", jsx: "automatic" });
      return { format: "module", source: code, shortCircuit: true };
    },
  });
  const { NotFound } = await import("../components/feedback/not-found.tsx").finally(() => jsx.deregister());
  const inactive = () => assert.fail("Rendering must not invoke recovery");
  const markup = renderToStaticMarkup(createElement(NotFound, {
    listLabel: "Orbs", requestedLabel: "gpu <old>", onBackToList: inactive, onSearchProjects: inactive,
  }));
  assert.match(markup, /<h2[^>]*>We can’t find gpu &lt;old&gt;<\/h2>/);
  assert.match(markup, /Search all projects.*Back to Orbs/);
  const restricted = renderToStaticMarkup(createElement(NotFound, { listLabel: "Volumes", onBackToList: inactive }));
  assert.match(restricted, /We can’t find this resource.*Back to Volumes/);
  assert.equal(restricted.match(/<button/g)?.length, 1);
});

test("T12 follows the owner’s result and permissions, and recovery is explicit", { timeout: 60_000 }, async t => {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("./fixtures/not-found.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", external: ["/fonts/*"], write: false, outdir: "/virtual-t12-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const bundle = {
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
  const browser = await chromium.launch().catch(error => {
    if (!error.message.includes("Executable doesn't exist") || screenshots) throw error;
    t.skip("Playwright Chromium is not installed");
  });
  if (!browser) return;
  t.after(() => browser.close());

  // Blink pointer flags use coarse=2 and fine=4. A hybrid exposes both, with fine as primary.
  const hybridBrowser = await chromium.launch({
    args: ["--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=6"],
  });
  t.after(() => hybridBrowser.close());

  const colors = [];
  for (const [width, theme, data, state, inputBrowser = browser] of [
    [1440, "light", orbs, "light"], [1440, "dark", orbs, "dark"],
    [1440, "light", orbs, "hybrid-touch", hybridBrowser],
    [320, "light", orbs, "narrow"], [320, "dark", volumes, "narrow-search-unavailable"],
  ]) {
    const { page, unexpectedRequests } = await openFixture(inputBrowser, bundle, data, width, theme);
    const panel = page.locator(".not-found-panel");
    const heading = panel.getByRole("heading", { name: `We can’t find ${data.requestedLabel}` });
    const back = panel.getByRole("button", { name: `Back to ${data.listLabel}` });
    const search = panel.getByRole("button", { name: "Search all projects" });
    const resource = page.getByRole("link", { name: data.requestedLabel });

    await expect(panel).toHaveCount(0);
    await resource.press("Enter");
    await expect(page).toHaveURL(`${origin}/#details`);
    await expect(heading).toBeFocused();
    await expect(heading).toHaveAccessibleDescription("It was deleted, or it’s in a project you’re not a member of.");
    await expect(back).toBeEnabled();
    await expect(back).toBeInViewport({ ratio: 1 });
    await expect(page.getByText(data.detail)).toHaveCount(0);
    await expect(panel.getByRole("button")).toHaveCount(data.canSearchProjects ? 2 : 1);
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth
      && globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth));
    if (data.canSearchProjects) {
      await expect(search).toBeEnabled();
      await expect(search).toBeInViewport({ ratio: 1 });
    }
    if (width === 1440) {
      const [frame, title, secondary, primary] = await Promise.all([
        panel.boundingBox(), heading.boundingBox(), search.boundingBox(), back.boundingBox(),
      ]);
      // T12’s reference uses a 24px gutter, a 420px panel and one centered recovery row.
      assert.equal(frame.x, 80);
      assert.ok(Math.abs(frame.y - 128) <= 4 && Math.abs(frame.height - 420) <= 4);
      assert.ok(Math.abs(title.x + title.width / 2 - frame.x - frame.width / 2) <= 2);
      assert.equal(primary.y, secondary.y);
      assert.equal(primary.x - secondary.x - secondary.width, 8);
      const hybrid = inputBrowser === hybridBrowser;
      assert.ok(await page.evaluate(() => globalThis.matchMedia("(pointer: fine)").matches));
      assert.equal(await page.evaluate(() => globalThis.matchMedia("(any-pointer: coarse)").matches), hybrid);
      for (const { height } of [primary, secondary]) {
        if (hybrid) assert.ok(height >= 44, `Hybrid recovery target is ${height}px tall`);
        else assert.equal(height, 32);
      }
      colors.push(await panel.evaluate(el => globalThis.getComputedStyle(el).backgroundColor));
    } else {
      const primary = await back.boundingBox();
      assert.ok(primary.height >= 44);
      if (data.canSearchProjects) {
        const secondary = await search.boundingBox();
        assert.ok(secondary.height >= 44 && secondary.y + secondary.height < primary.y);
      }
    }
    await capture(page, state);

    // Reload the missing URL itself and verify it performs no recovery callback or request.
    await page.reload();
    await expect(heading).toBeFocused();
    assert.deepEqual(await page.evaluate(() => globalThis.actions), []);
    assert.deepEqual(unexpectedRequests, []);

    await page.keyboard.press("Tab");
    if (data.canSearchProjects) {
      await expect(search).toBeFocused();
      await page.keyboard.press("Tab");
    }
    await expect(back).toBeFocused();
    assert.equal(await back.evaluate(el => globalThis.getComputedStyle(el).outlineStyle), "solid");
    if (state === "light") await capture(page, "keyboard-focus");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 1, name: data.listLabel })).toBeFocused();
    await expect(panel).toHaveCount(0);
    await expect(resource).toBeVisible();
    assert.deepEqual(await page.evaluate(() => globalThis.actions), ["back"]);
    if (state === "light") {
      await capture(page, "back-to-list");
      await resource.press("Enter");
      await expect(heading).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(search).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { name: "Project search" })).toBeFocused();
      await expect(page.getByRole("status")).toHaveText("No matches in your accessible projects.");
      await expect(panel).toHaveCount(0);
      assert.deepEqual(await page.evaluate(() => globalThis.actions), ["back", "search"]);
      await capture(page, "search-no-matches");
    }
    assert.deepEqual(unexpectedRequests, []);
    await page.close();
  }
  assert.notEqual(colors[0], colors[1]);

  const { page, unexpectedRequests } = await openFixture(browser, bundle, {
    ...volumes, requestedLabel: undefined, result: "available", detail: "Visible archive volume details",
  }, 320, "dark");
  const resource = page.getByRole("link", { name: "Resource details" });
  await resource.press("Enter");
  await expect(page.getByText("Visible archive volume details")).toBeVisible();
  await expect(page.locator(".not-found-panel")).toHaveCount(0);
  await page.evaluate(() => { globalThis.fixture.result = "not-found"; });
  await page.getByRole("main").getByRole("link", { name: "Volumes" }).press("Enter");
  await resource.press("Enter");
  await expect(page.getByRole("heading", { name: "We can’t find this resource" })).toBeFocused();
  await expect(page.getByText("Visible archive volume details")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Search all projects" })).toHaveCount(0);
  assert.deepEqual(unexpectedRequests, []);
});
