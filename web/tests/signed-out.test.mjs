// Verifies T13 markup and exercises recovery through the exported project chrome.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { chromium, expect } from "@playwright/test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { authConfigFixture, listProjectsFixture, loginFixture } from "./contract.ts";

const evidence = process.env.T13_EVIDENCE_DIR;
const origin = "http://t13.test";
const out = new URL("../out/", import.meta.url);
const sessionPath = "/api/v1/auth/session";
const logoutPath = "/api/v1/auth/logout";

test("T13 describes the recovery and renders two explicit controls without invoking the owner", async () => {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../components/feedback/signed-out.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", platform: "node", format: "cjs", write: false,
    loader: { ".css": "empty" }, packages: "external",
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
  const markup = renderToStaticMarkup(createElement(module.exports.SignedOut, {
    onSignIn: () => assert.fail("Rendering cannot sign in or navigate"),
  }));
  assert.match(markup, /<dialog[^>]*aria-labelledby="([^"]+)" aria-describedby="([^"]+)".*<h2 id="\1">You’ve been signed out<\/h2>.*<p id="\2">Your session ended/);
  assert.match(markup, /aria-label="Close"/);
  assert.match(markup, /data-variant="primary".*Sign in again/);
  assert.equal(markup.match(/<button /g)?.length, 2);
});

async function openOverview(browser, { theme, width, member = false }) {
  const account = {
    ...loginFixture.output.account,
    display_name: member ? "Ari Tan" : "Rowan Vale",
    username: member ? "ari" : "rowan",
    kind: member ? "sso" : "local",
  };
  const isAdmin = !member;
  const project = {
    ...listProjectsFixture.output.items[0],
    name: member ? "archive" : "observatory",
    my_role: member ? "viewer" : "owner",
  };
  const url = `${origin}/project/overview/?project=${project.id}`;
  const state = { sessionStatus: 200, logoutStatus: 204, sessionAccount: account };
  const requests = [];
  const page = await browser.newPage({ viewport: { width, height: width === 320 ? 640 : 900 },
    colorScheme: theme, hasTouch: width === 320, reducedMotion: "reduce" });
  await page.route("**/*", async route => {
    const { pathname: path, origin: requestOrigin } = new URL(route.request().url());
    if (requestOrigin !== origin) return route.abort();
    if (!path.startsWith("/api/")) {
      const file = new URL(path.endsWith("/") ? `.${path}index.html` : `.${path}`, out);
      return route.fulfill({ path: fileURLToPath(file) }).catch(() => route.fulfill({ status: 404 }));
    }

    requests.push({ path, method: route.request().method(), csrf: route.request().headers()["x-csrf-token"] });
    switch (path) {
    case sessionPath:
      return state.sessionStatus === 200 ? route.fulfill({ json: {
        ...loginFixture.output, account: state.sessionAccount, is_admin: isAdmin, csrf_token: "fixture-csrf",
      } }) : route.fulfill({ status: state.sessionStatus });
    case logoutPath:
      return route.fulfill({ status: state.logoutStatus });
    case "/api/v1/me":
      return route.fulfill({ json: {
        account: { ...account, is_admin: isAdmin, created_at: project.created_at },
        project_limit: { created_projects: 1, over_limit: false }, can_create_projects: isAdmin,
      } });
    case "/api/v1/projects":
      return route.fulfill({ json: { items: [project], total_size: 1 } });
    case `/api/v1/projects/${project.id}/summary`:
      return route.fulfill({ json: { project, counts: { orbs: { total: member ? 1 : 4 } },
        quotas: { project_id: project.id, lines: [] }, recent_activity: [] } });
    case "/api/v1/cluster/status":
      return route.fulfill({ json: { status: "healthy", quorum: "holds", nodes_up: 3, nodes: 3, voters_up: 3, voters: 3 } });
    case "/api/v1/notifications":
      return route.fulfill({ json: { items: [], total_size: 0 } });
    case "/api/v1/events":
      return route.fulfill({ contentType: "text/event-stream", body: `data: ${JSON.stringify({
        type: "hello", at: project.created_at, data: {},
      })}\n\n` });
    case "/api/v1/auth/config":
      return route.fulfill({ json: authConfigFixture });
    default:
      return route.fulfill({ status: 404 });
    }
  });

  const trigger = page.getByRole("button", { name: `Account, ${account.display_name}` });
  const menu = page.getByRole("group", { name: "Account menu" });
  const dialog = page.getByRole("dialog", { name: "You’ve been signed out" });
  const writes = () => requests.filter(request => request.method !== "GET");
  await page.goto(url);
  await expect(trigger).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: project.name, exact: true })).toBeVisible();
  const orbCount = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Orbs", exact: true }) });
  await expect(orbCount.getByText(member ? "1" : "4", { exact: true })).toBeVisible();
  const create = page.getByRole("button", { name: "Create Orb" });
  if (member) await expect(create).toBeDisabled();
  else await expect(create).toBeEnabled();
  return { page, state, requests, trigger, menu, dialog, writes, url };
}

async function capture(page, suffix) {
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(evidence, `T13-${suffix}.png`) });
}

// The default unit suite runs before Next export and Chromium installation.
test("exported T13 opens on an observed session end and keeps recovery explicit", {
  skip: !evidence && "Set T13_EVIDENCE_DIR after building the export and installing Chromium.",
  timeout: 60_000,
}, async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());

  for (const [theme, width, member, exit] of [
    ["light", 1440, false, "primary"], ["dark", 1440, true, "close"], ["dark", 320, true, "escape"],
  ]) {
    const { page, state, requests, trigger, menu, dialog, writes, url } =
      await openOverview(browser, { theme, width, member });
    await expect(dialog).toHaveCount(0);
    assert.deepEqual(writes(), []);
    state.sessionStatus = 401;

    await trigger.press("Enter");
    await expect(menu.getByRole("heading", { name: member ? "Ari Tan" : "Rowan Vale" })).toBeVisible();
    await expect(menu.getByText(member ? "ari · SSO account" : "rowan · local account · admin")).toBeVisible();
    await expect(menu.getByRole("button", { name: "Administration" })).toHaveCount(member ? 0 : 1);

    await menu.getByRole("button", { name: "Sign out", exact: true }).press("Enter");
    const primary = dialog.getByRole("button", { name: "Sign in again" });
    const close = dialog.getByRole("button", { name: "Close" });
    await expect(dialog).toHaveAccessibleDescription("Your session ended. Sign in again to keep working. Running Orbs aren’t affected.");
    await expect(menu).toBeHidden();
    await expect(primary).toBeFocused();
    await expect(close).toBeInViewport({ ratio: 1 });
    await expect(primary).toBeInViewport({ ratio: 1 });
    await expect(page).toHaveURL(url);
    assert.ok(requests.some(request => request.path === sessionPath && request.method === "GET"));
    assert.deepEqual(writes(), []);

    const bounds = await dialog.boundingBox();
    assert.ok(Math.abs(bounds.x + bounds.width / 2 - width / 2) <= 1);
    assert.ok(Math.abs(bounds.y + bounds.height / 2 - (width === 320 ? 320 : 450)) <= 1);
    if (width === 1440) {
      // The reference card is 460 × 197 px, centered on the viewport.
      assert.equal(bounds.width, 460);
      assert.ok(Math.abs(bounds.height - 197) <= 8, `Dialog height is ${bounds.height}`);
    } else {
      assert.ok(bounds.x >= 16);
      assert.ok((await primary.boundingBox()).height >= 44);
      assert.ok((await close.boundingBox()).height >= 44);
      assert.ok(await dialog.evaluate(element => element.scrollWidth === element.clientWidth));
    }
    await expect(dialog).toHaveCSS("background-color", theme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
    await capture(page, `${theme}-${width}`);

    await page.keyboard.press("Shift+Tab");
    await expect(close).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(primary).toBeFocused();
    await expect(primary).toHaveCSS("outline-style", "solid");
    if (theme === "light") {
      await capture(page, "keyboard-focus");
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".signed-out h2" });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      const renderedFonts = fonts.filter(font => font.glyphCount > 0);
      t.diagnostic(`T13 heading rendered fonts: ${JSON.stringify(renderedFonts)}`);
      assert.deepEqual(renderedFonts.map(font => font.familyName), ["Inter Variable"]);
      assert.ok(renderedFonts.every(font => font.isCustomFont));
    }

    if (exit === "close") await close.click();
    else await page.keyboard.press(exit === "escape" ? "Escape" : "Enter");
    await expect(page).toHaveURL(`${origin}/sign-in/`);
    const signIn = page.getByRole("heading", { name: "Sign in" });
    await expect(signIn).toBeVisible();
    if (exit === "primary") await capture(page, "sign-in");
    await page.reload();
    await expect(signIn).toBeVisible();
    assert.deepEqual(writes(), []);
    await page.close();
  }

  const { page, state, trigger, menu, dialog, writes } = await openOverview(browser, { theme: "light", width: 1440 });
  // A rejected write must stay in the account menu and require an explicit retry.
  state.logoutStatus = 503;
  await trigger.click();
  await menu.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(menu.getByRole("alert")).toHaveText("Couldn't sign out. Try again.");
  await expect(dialog).toHaveCount(0);
  const logout = { path: logoutPath, method: "POST", csrf: "fixture-csrf" };
  assert.deepEqual(writes(), [logout]);
  await capture(page, "logout-failed");
  await page.reload();
  await expect(trigger).toBeVisible();
  await expect(menu).toBeHidden();
  assert.deepEqual(writes(), [logout]);

  // A session can end between the read and the explicit logout.
  state.logoutStatus = 401;
  await trigger.click();
  await menu.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(dialog).toBeVisible();
  assert.deepEqual(writes(), [logout, logout]);
  await page.reload();
  await expect(trigger).toBeVisible();
  assert.deepEqual(writes(), [logout, logout]);

  // Returning to a stale tab reads the session without replaying logout.
  state.sessionAccount = { ...state.sessionAccount, id: "89abcdef-0123-7456-89ab-cdef01234568" };
  await page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event("focus")));
  await expect(dialog).toBeVisible();
  assert.deepEqual(writes(), [logout, logout]);
});
