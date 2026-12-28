// Exercises Flow 10 through a fixture owner and the real shared read client.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { chromium, expect } from "@playwright/test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiError, createClient } from "../data/client.ts";

const origin = "http://t10.test";
const project = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const readPath = `/api/v1/projects/${project}/operations?page_size=25`;
const screenshots = process.env.T10_SCREENSHOTS;
const orbs = {
  projectName: "ml", resource: "Orbs", canRetry: true, requestId: "7f3a-91c2",
  description: "Virtual machines in this project. Each Orb runs on one node.",
  reason: "Nephos didn’t answer within 10 seconds. Your Orbs keep running.",
};
const operations = {
  projectName: "Research", resource: "Operations", canRetry: false, requestId: "<unsafe request id>",
  description: "Recent jobs in this project.",
  reason: "The operation history is temporarily unavailable.",
};

function failureBody(requestId) {
  return {
    type: "about:blank", title: "Unavailable", status: 503, request_id: requestId,
    detail: "Internal diagnostic must not be presented.",
  };
}

async function buildFixture() {
  const { outputFiles } = await build({
    stdin: {
      contents: `
        import { useState } from "react";
        import { createRoot } from "react-dom/client";
        import { AppShell } from "../components/app-shell";
        import { NavRail } from "../components/nav-rail";
        import { LoadError } from "../components/feedback/load-error";
        import { Skeleton } from "../components/feedback/read-state";
        import { Button } from "../components/ui/button";
        import { ApiError, createClient } from "../data/client";
        import "../app/dashboard.css";
        import "../app/account/services-menu.css";

        const { projectName, resource, description, reason, canRetry } = globalThis.fixture;
        const api = createClient();
        const project = ${JSON.stringify(project)};
        const glyph = name => <span className="services-menu-icon" data-service={name} />;
        const navItems = ["orbs", "volumes", "vpc"].map((id, index) => ({
          id, label: ["Orbs", "Volumes", "VPC"][index], href: "#"+id,
          current: index === 0 ? "page" : undefined, icon: glyph(id), group: "Project services",
        }));

        function Fixture() {
          const [read, setRead] = useState({ kind: "idle" });
          async function load() {
            setRead({ kind: "loading" });
            try {
              const result = await api.listOperations({ project, page_size: 25 });
              setRead({ kind: "ready", count: result.total_size });
            } catch (error) {
              setRead({ kind: "failed", requestId: error instanceof ApiError ? error.requestId : undefined });
            }
          }
          return <AppShell menuPlacement="rail"
            menu={!matchMedia("(max-width: 47.999rem)").matches &&
              <NavRail items={navItems} label="Project navigation" onActivate={() => {}} />}
            project={<span>{projectName}</span>}>
            <main className="fixture-page">
              <p className="fixture-crumb">{projectName} › {resource}</p>
              <h1>{glyph("orbs")}{resource}</h1>
              <p className="fixture-description" tabIndex={-1}>{description}</p>
              {read.kind === "idle" && <Button onClick={load}>Open {resource}</Button>}
              {read.kind === "loading" && <Skeleton label={"Loading " + resource} />}
              {read.kind === "failed" && <LoadError title={"Couldn’t load " + resource}
                instruction={reason} requestId={read.requestId} onRetryRead={canRetry ? load : undefined} />}
              {read.kind === "ready" && <p role="status">{read.count} items loaded</p>}
            </main>
          </AppShell>;
        }
        createRoot(document.getElementById("fixture")).render(<Fixture />);
      `,
      resolveDir: fileURLToPath(new URL(".", import.meta.url)),
      loader: "tsx",
    },
    bundle: true, jsx: "automatic", external: ["/fonts/*"], write: false, outdir: "/virtual-t10-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const css = outputFiles.find(file => file.path.endsWith(".css")).text;
  const js = outputFiles.find(file => file.path.endsWith(".js")).text;
  return { css, js };
}

async function openFixture(browser, bundle, fixture, width, colorScheme) {
  const page = await browser.newPage({ viewport: { width, height: width < 768 ? 844 : 900 }, colorScheme });
  const requests = [];
  const outcomes = [fixture.requestId, "req-2-warehouse", null];
  await page.route(`${origin}/**`, async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/")) {
      requests.push([request.method(), url.pathname + url.search]);
      const requestId = outcomes.shift();
      if (requestId === null) return route.fulfill({ json: { items: [], total_size: 0 } });
      return route.fulfill({ status: 503, contentType: "application/problem+json", json: failureBody(requestId) });
    }
    if (url.pathname === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: bundle.js });
    if (url.pathname === "/nephos.svg" || url.pathname === "/fonts/inter-variable.woff2") {
      const body = await readFile(new URL(`../public${url.pathname}`, import.meta.url));
      return route.fulfill({ body, contentType: url.pathname.endsWith(".svg") ? "image/svg+xml" : "font/woff2" });
    }
    return route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><html lang="en">
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style>${bundle.css}
        .fixture-page { padding: .5rem var(--gutter) 2rem; }
        .fixture-crumb { margin: .125rem 0 .25rem; color: var(--muted); }
        .fixture-page h1 { display: flex; align-items: center; gap: .75rem; margin: 0; font-size: var(--type-page-title); line-height: var(--leading-page-title); }
        .fixture-description { margin: .5rem 0 .625rem; color: var(--text-secondary); }
      </style>
      <div id="fixture"></div><script>globalThis.fixture = ${JSON.stringify(fixture).replaceAll("<", "\\u003c")}</script>
      <script src="/fixture.js"></script>` });
  });
  await page.goto(origin);
  const open = page.getByRole("button", { name: `Open ${fixture.resource}` });
  await open.click();
  const panel = page.locator(".load-error-panel");
  await expect(panel.getByRole("alert")).toContainText(`Couldn’t load ${fixture.resource}`);
  await expect(panel.getByRole("alert")).toContainText(fixture.reason);
  await expect(panel).not.toContainText("Internal diagnostic");
  assert.deepEqual(requests, [["GET", readPath]]);
  return { page, panel, open, requests };
}

test("T10 renders the caller's failure, support ID and available read controls", async () => {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../components/feedback/load-error.tsx", import.meta.url))],
    bundle: true, platform: "node", format: "esm", jsx: "automatic",
    loader: { ".css": "empty" }, write: false,
  });
  const { LoadError } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);
  async function safeId(fixture) {
    const client = createClient(async (url, options) => {
      assert.equal(url, readPath);
      assert.equal(options.method, "GET");
      return globalThis.Response.json(failureBody(fixture.requestId), {
        status: 503, headers: { "Content-Type": "application/problem+json" },
      });
    });
    const error = await client.listOperations({ project, page_size: 25 }).catch(error => error);
    assert.ok(error instanceof ApiError);
    return error.requestId;
  }
  const markup = renderToStaticMarkup(createElement(LoadError, {
    title: "Couldn’t load Orbs", instruction: orbs.reason, requestId: await safeId(orbs),
    onRetryRead: () => assert.fail("Rendering must not retry"),
  }));
  assert.match(markup, /aria-label="Refresh"[\s\S]*role="alert"[\s\S]*Couldn’t load Orbs/);
  assert.match(markup, /Try again[\s\S]*Request ID <code>7f3a-91c2<\/code>/);
  const restricted = renderToStaticMarkup(createElement(LoadError, {
    title: "Couldn’t load Operations", instruction: operations.reason, requestId: await safeId(operations),
  }));
  assert.match(restricted, /Couldn’t load Operations[\s\S]*The operation history is temporarily unavailable/);
  assert.doesNotMatch(restricted, /<button|Request ID/);
});

test("T10 shows the failed read, gates retry and recovers without a write", { timeout: 30000 }, async t => {
  const bundle = await buildFixture();
  const browser = await chromium.launch().catch(error => {
    if (!error.message.includes("Executable doesn't exist") || screenshots) throw error;
    t.skip("Playwright Chromium is not installed");
  });
  if (!browser) return;
  t.after(() => browser.close());
  if (screenshots) await mkdir(screenshots, { recursive: true });

  const colors = [];
  for (const [name, width, theme] of [["light", 1440, "light"], ["dark", 1440, "dark"], ["narrow", 320, "light"]]) {
    const { page, panel, open, requests } = await openFixture(browser, bundle, orbs, width, theme);
    const refresh = panel.getByRole("button", { name: "Refresh" });
    const retry = panel.getByRole("button", { name: "Try again" });
    await expect(panel.getByText(orbs.requestId)).toBeVisible();
    await expect(refresh).toBeInViewport({ ratio: 1 });
    await expect(retry).toBeInViewport({ ratio: 1 });
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth
      && globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth));
    assert.ok(await retry.evaluate(el => el.getBoundingClientRect().height >= 44));
    // T10's desktop reference has a roughly 416px panel, a centered retry, and a corner refresh.
    if (width === 1440) {
      const [frame, primary, corner] = await Promise.all([panel.boundingBox(), retry.boundingBox(), refresh.boundingBox()]);
      assert.ok(Math.abs(frame.height - 416) <= 4);
      assert.ok(Math.abs(primary.x + primary.width / 2 - frame.x - frame.width / 2) <= 2);
      assert.ok(corner.x > frame.x + frame.width * .9 && corner.y < frame.y + 24);
    }
    colors.push(await panel.evaluate(el => globalThis.getComputedStyle(el).backgroundColor));
    if (screenshots) {
      await page.evaluate(() => globalThis.document.fonts.ready);
      await page.screenshot({ path: join(screenshots, `T10-${name}.png`) });
    }

    // Move from the page chrome into the error controls in visual order.
    await page.getByText(orbs.description, { exact: true }).focus();
    await page.keyboard.press("Tab");
    await expect(refresh).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(retry).toBeFocused();
    assert.equal(await retry.evaluate(el => globalThis.getComputedStyle(el).outlineStyle), "solid");
    await page.keyboard.press("Enter");
    await expect(panel.getByText("req-2-warehouse")).toBeVisible();
    assert.deepEqual(requests, [["GET", readPath], ["GET", readPath]]);
    await refresh.click();
    await expect(page.getByRole("status")).toHaveText("0 items loaded");
    await expect(panel).toBeHidden();
    await page.reload();
    await expect(open).toBeVisible();
    await expect(panel).toBeHidden();
    assert.deepEqual(requests, [["GET", readPath], ["GET", readPath], ["GET", readPath]]);
    await page.close();
  }
  assert.notEqual(colors[0], colors[1]);

  const restricted = await openFixture(browser, bundle, operations, 390, "dark");
  await expect(restricted.panel.getByRole("button")).toHaveCount(0);
  await expect(restricted.panel.getByText("Request ID")).toHaveCount(0);
  await expect(restricted.page.getByText(operations.projectName, { exact: true })).toBeVisible();
  await restricted.page.reload();
  await expect(restricted.open).toBeVisible();
  assert.deepEqual(restricted.requests, [["GET", readPath]]);
  await restricted.page.close();
});
