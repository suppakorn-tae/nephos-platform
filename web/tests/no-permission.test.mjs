// Exercises T11 in the shared shell with fixture data and caller-controlled access changes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { chromium, expect } from "@playwright/test";
import { build, transformSync } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const origin = "http://t11.test";
const screenshots = process.env.T11_SCREENSHOTS;
const viewer = {
  project: "ml", result: "viewer", exitLabel: "Back to projects",
  instruction: "Ask a project owner to restore your access.",
  rows: [
    ["dev-1", "Running", "Ubuntu 24.04", "n1.medium · 2 vCPU · 4 GiB", "10.0.1.21", "10.10.40.121", "forge-1", "2 Dec 2026"],
    ["train-3", "Running", "Ubuntu 24.04", "n1.large · 4 vCPU · 8 GiB", "10.0.1.30", "10.10.40.130", "forge-1", "28 Nov 2026"],
    ["db-1", "Unknown", "Debian 13", "n1.large · 4 vCPU · 8 GiB", "10.0.1.12", "—", "forge-2", "20 Nov 2026"],
    ["web-1", "Running", "Rocky Linux 10", "n1.small · 1 vCPU · 1 GiB", "10.0.1.13", "10.10.40.113", "hestia", "18 Nov 2026"],
    ["scratch-2", "Stopped", "Alpine 3.22", "n1.small · 1 vCPU · 1 GiB", "10.0.1.40", "—", "hestia", "14 Nov 2026"],
    ["ci-runner", "Failed", "Ubuntu 24.04", "custom · 6 vCPU · 12 GiB", "—", "—", "—", "10 Nov 2026"],
  ],
};
const member = {
  project: "research-observability", result: "member", exitLabel: "Return to project directory",
  instruction: "Ask the research project owner for access.",
  rows: [["collector-new", "Stopped", "Debian 13", "4 vCPU · 8 GiB", "10.2.9.8", "—", "delta", "3 Jan 2027"]],
};

// The list is fixture scaffolding. The access state, controls and shell use production components.
const fixtureStyles = `
  .t11-fixture { padding: .625rem var(--gutter) 2rem; min-inline-size: 0; }
  .t11-fixture h1 { display: flex; align-items: center; gap: .625rem; margin: 0;
    font-size: var(--type-page-title); line-height: var(--leading-page-title); }
  .t11-fixture h1 small { font-size: var(--type-body); color: var(--muted); font-weight: 400; }
  .t11-crumb { margin: 0 0 .25rem; color: var(--muted); font-size: var(--type-helper); }
  .t11-list { border: 1px solid var(--line); border-radius: var(--panel-radius); background: var(--surface); }
  .t11-actions, .t11-filters, .t11-footer { display: flex; flex-wrap: wrap; gap: .5rem; align-items: start;
    padding: .625rem var(--panel-padding); }
  .t11-actions { justify-content: flex-end; padding-block-end: 0; }
  .t11-filters input { flex: 1 1 16rem; max-inline-size: 26rem; }
  .t11-list table { width: 100%; border-collapse: collapse; text-align: start; }
  .t11-list thead { background: var(--surface-muted); }
  .t11-list th, .t11-list td { text-align: start; padding: .625rem var(--panel-padding); border-block-start: 1px solid var(--line); }
  .t11-list a { color: var(--accent-text); }
  .t11-footer { align-items: center; justify-content: space-between; border-block-start: 1px solid var(--line); }
  @media (min-width: 48rem) and (pointer: fine) {
    .t11-list .dashboard-button, .t11-list .form-field-control { min-height: var(--control-height); padding-block: .25rem; }
  }
  @media (max-width: 59.999rem) {
    .t11-list :is(table, tbody, tr) { display: block; }
    .t11-list thead { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; }
    .t11-list tr { padding: .5rem var(--panel-padding); border-block-start: 1px solid var(--line); }
    .t11-list :is(td, tbody th) { display: grid; grid-template-columns: 1fr 1fr; gap: .375rem; padding: .25rem 0;
      border: 0; overflow-wrap: anywhere; justify-items: start; }
    .t11-list :is(td, tbody th)::before { content: attr(data-label); color: var(--muted); }
  }
  @media (max-width: 47.999rem) {
    .t11-actions { flex-direction: column; align-items: stretch; }
    .t11-filters input { flex-basis: 100%; }
  }
`;

async function bundleFixture() {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("./fixtures/no-permission.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", external: ["/fonts/*"], write: false, outdir: "/virtual-t11-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  return {
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    js: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
}

async function openFixture(browser, bundle, data, width, colorScheme) {
  const page = await browser.newPage({ viewport: { width, height: width < 768 ? 844 : 900 }, colorScheme,
    hasTouch: width < 768, reducedMotion: "reduce" });
  const apiRequests = [];
  await page.route(`${origin}/**`, async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname.startsWith("/api/")) {
      apiRequests.push([route.request().method(), pathname]);
      return route.abort();
    }
    if (pathname === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: bundle.js });
    if (pathname === "/nephos.svg" || pathname === "/fonts/inter-variable.woff2") {
      return route.fulfill({ body: await readFile(new URL(`../public${pathname}`, import.meta.url)),
        contentType: pathname.endsWith(".svg") ? "image/svg+xml" : "font/woff2" });
    }
    return route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><html lang="en">
      <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
      <style>${bundle.css}${fixtureStyles}</style><div id="fixture"></div>
      <script>globalThis.fixture = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script><script src="/fixture.js"></script>` });
  });
  await page.goto(origin);
  await page.getByRole("button", { name: "Open Orbs" }).press("Enter");
  return { page, apiRequests };
}

async function capture(page, name) {
  if (!screenshots) return;
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(screenshots, `T11-${name}.png`) });
}

test("T11 removes private content and renders only caller-supplied recovery on denial", async () => {
  const jsx = registerHooks({
    load(url, context, nextLoad) {
      if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
      if (!url.endsWith(".tsx")) return nextLoad(url, context);
      const { code } = transformSync(readFileSync(new URL(url), "utf8"), { loader: "tsx", jsx: "automatic" });
      return { format: "module", source: code, shortCircuit: true };
    },
  });
  const { NoPermission, PermissionAction } = await import("../components/feedback/no-permission.tsx")
    .finally(() => jsx.deregister());
  const inactive = () => assert.fail("Rendering must not invoke a callback");
  const children = createElement("p", null, member.rows[0][0]);
  const render = access => renderToStaticMarkup(createElement(NoPermission, { access }, children));
  assert.match(render({ kind: "read-only", notice: "Viewer in research" }), /Viewer in research.*collector-new/);
  const denied = render({ kind: "denied", instruction: member.instruction,
    exit: { label: member.exitLabel, onExit: inactive } });
  assert.match(denied, /role="alert".*Ask the research project owner.*Return to project directory/);
  assert.doesNotMatch(denied, /collector-new|Refresh|Retry|Request ID/);
  const button = permission => renderToStaticMarkup(createElement(PermissionAction, { permission }, "Create Orb"));
  const blocked = button({ allowed: false, reason: "Ask a project owner." });
  assert.match(blocked, /<button[^>]*aria-disabled="true"/);
  assert.match(blocked, /aria-describedby="([^"]+)".*id="\1"[^>]*role="tooltip">Ask a project owner\./);
  assert.doesNotMatch(button({ allowed: true, onAction: inactive }), /aria-disabled|aria-describedby|tooltip/);
});

test("T11 explains blocked writes, retains authorized reads and recovers when read access is denied", { timeout: 60_000 }, async t => {
  const bundle = await bundleFixture();
  const browser = await chromium.launch().catch(error => {
    if (screenshots) throw error;
    const msg = String(error.message || error || "");
    if (!msg.includes("Executable") && !msg.includes("Chromium") && !msg.includes("browser")
        && !msg.includes("not installed")) throw error;
    t.skip("Playwright Chromium is not available");
  });
  if (!browser) return;
  t.after(() => browser.close());
  if (screenshots) await mkdir(screenshots, { recursive: true });

  const backgrounds = [];
  for (const [width, theme, name] of [[1440, "light", "light"], [1440, "dark", "dark"], [390, "light", "narrow"],
    [320, "dark"], [768, "light"], [1024, "dark"]]) {
    const { page, apiRequests } = await openFixture(browser, bundle, viewer, width, theme);
    const list = page.getByRole("region", { name: "Orb list" });
    const notice = page.getByText(`You’re a viewer in ${viewer.project}. You can see everything but change nothing.`);
    const refresh = list.getByRole("button", { name: "Refresh Orbs" });
    const actions = list.getByRole("button", { name: "Actions" });
    const create = list.getByRole("button", { name: "Create Orb" });
    const filter = list.getByRole("searchbox", { name: "Filter by name, IP or label" });
    const reason = list.getByText(`Only owners and members can create Orbs. Ask an owner of ${viewer.project}.`);
    await expect(notice).toBeVisible();
    await expect(refresh).toBeEnabled();
    await expect(actions).toBeDisabled();
    await expect(create).toBeDisabled();
    await expect(list.getByRole("combobox", { name: "Status" })).toBeVisible();
    await expect(list.getByRole("combobox", { name: "Node" })).toBeVisible();
    await expect(list.getByRole("link", { name: "dev-1" })).toBeVisible();
    await expect(create).toHaveAccessibleDescription(await reason.textContent());

    if (width >= 768) {
      await expect(reason).toBeHidden();
      await create.hover();
      await expect(reason).toBeVisible();
      await reason.hover();
      await expect(reason).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(reason).toBeHidden();
      await page.mouse.move(0, 0);
    }
    await refresh.focus();
    await page.keyboard.press("Tab");
    await expect(actions).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(create).toBeFocused();
    await expect(reason).toBeInViewport({ ratio: 1 });
    assert.equal(await create.evaluate(el => globalThis.getComputedStyle(el).outlineStyle), "solid");
    assert.ok(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth));
    if (width < 768) assert.ok((await create.boundingBox()).height >= 44);
    if (width === 1440) {
      assert.equal((await notice.boundingBox()).x, 80);
      assert.ok((await create.boundingBox()).x > 1200);
      backgrounds.push(await list.evaluate(el => globalThis.getComputedStyle(el).backgroundColor));
    }
    if (name) await capture(page, name);

    await page.keyboard.press("Enter");
    await page.keyboard.press("Space");
    await create.dispatchEvent("click");
    await page.keyboard.press("Tab");
    await expect(filter).toBeFocused();
    await filter.fill("db-1");
    await expect(list.getByRole("link", { name: "dev-1" })).toHaveCount(0);
    await expect(list.getByRole("link", { name: "db-1" })).toBeVisible();
    assert.deepEqual(await page.evaluate(() => globalThis.commands), []);
    await page.reload();
    await expect(page.getByRole("button", { name: "Open Orbs" })).toBeVisible();
    assert.deepEqual(apiRequests, []);
    await page.close();
  }
  assert.notEqual(backgrounds[0], backgrounds[1]);

  const { page, apiRequests } = await openFixture(browser, bundle, member, 390, "dark");
  const create = page.getByRole("button", { name: "Create Orb" });
  const actions = page.getByRole("button", { name: "Actions" });
  const refresh = page.getByRole("button", { name: "Refresh Orbs" });
  await expect(page.getByRole("link", { name: "collector-new" })).toBeVisible();
  await expect(page.getByText("Only owners can run these actions in research-observability.")).toBeVisible();
  await expect(create).toBeEnabled();
  await expect(actions).toBeDisabled();
  await create.press("Enter");
  assert.deepEqual(await page.evaluate(() => globalThis.commands), ["open-create"]);

  await page.evaluate(() => { globalThis.fixture.result = "viewer"; });
  await refresh.press("Enter");
  await expect(create).toBeDisabled();
  await expect(create).toHaveAccessibleDescription(`Only owners and members can create Orbs. Ask an owner of ${member.project}.`);
  await expect(page.getByRole("link", { name: "collector-new" })).toBeVisible();

  await page.evaluate(() => { globalThis.fixture.result = "denied"; });
  await refresh.press("Enter");
  const exit = page.getByRole("button", { name: member.exitLabel });
  await expect(page.getByRole("alert")).toContainText(member.instruction);
  await expect(page.getByRole("alert")).toContainText("t11-fixture-request");
  await expect(page.getByRole("region", { name: "Orb list" })).toHaveCount(0);
  await expect(page.getByText("collector-new")).toHaveCount(0);
  await expect(create).toHaveCount(0);
  await expect(exit).toBeFocused();
  await capture(page, "access-denied");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Projects" })).toBeFocused();
  await expect(page.getByRole("alert")).toHaveCount(0);
  assert.deepEqual(await page.evaluate(() => globalThis.commands), ["open-create"]);
  await page.reload();
  await expect(page.getByRole("button", { name: "Open Orbs" })).toBeVisible();
  assert.deepEqual(await page.evaluate(() => globalThis.commands), []);
  assert.deepEqual(apiRequests, []);
});
// U11-T11 CI re-run
