// Exercises G1 sign-in and T13 session recovery through the static export.
import assert from "node:assert/strict";
import { glob } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { expect, test } from "@playwright/test";
import { fileURLToPath, URL, URLSearchParams } from "node:url";
import { dashboardReturnPaths } from "../../app/sign-in/return-destination.ts";
import { authConfigFixture as config, listProjectsFixture, loginFixture, oidcCallbackFixture } from "../contract.ts";

function controls(page) {
  return {
    username: page.getByRole("textbox", { name: "Username" }),
    password: page.getByLabel("Password", { exact: true }),
    signIn: page.getByRole("button", { name: "Sign in", exact: true }),
    sso: page.getByRole("button", { name: config.sso.button_label }),
  };
}

async function projectsFixtures(page, kind) {
  const output = loginFixture.output;
  await page.route("**/api/v1/auth/session", route => route.fulfill({
    json: { ...output, account: { ...output.account, kind }, is_admin: kind === "sso" },
  }));
  await page.route(/\/api\/v1\/projects\?/, route => route.fulfill({ json: listProjectsFixture.output }));
}

async function expectUnselectedProjects(page) {
  await expect(page).toHaveURL(/\/projects\/$/);
  await expect(page.getByRole("heading", { name: "Projects", level: 1 })).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await expect(page.locator('li[aria-current="true"]')).toHaveCount(0);
}

test("G1 renders the sign-in controls and current auth config", async ({ page }) => {
  await page.route(url => url.pathname === "/", route => route.fulfill({
    status: 303, headers: { location: "/sign-in/" },
  }));
  await page.route("**/api/v1/auth/config", route => route.fulfill({ json: config }));
  await page.goto("/");

  await expect(page).toHaveURL(/\/sign-in\/$/);
  const { username, password, signIn, sso } = controls(page);
  await expect(page.getByRole("heading", { name: "Sign in to Nephos" })).toBeVisible();
  await expect(page.getByText("cluster North Lab")).toBeVisible();
  await expect(username).toHaveValue("");
  await expect(password).toHaveAttribute("type", "password");
  await expect(signIn).toBeVisible();
  await expect(sso).toBeVisible();

  const reveal = page.getByRole("button", { name: "Show password" });
  await expect(page.getByText("Forgot your password? Ask an admin to reset it.")).toBeVisible();
  for (const target of [username, password, reveal, signIn, sso]) {
    await page.keyboard.press("Tab");
    await expect(target).toBeFocused();
    await expect(target).toHaveCSS("outline-style", "solid");
  }
  await reveal.focus();
  await page.keyboard.press("Space");
  await expect(password).toHaveAttribute("type", "text");
  await page.keyboard.press("Space");
  await expect(password).toHaveAttribute("type", "password");
  await signIn.click();
  await expect(username).toBeFocused();
  await expect(username).toHaveAccessibleDescription("Enter a username.");
  await expect(password).toHaveAccessibleDescription("Enter a password.");
});

test("only one local request is sent while pending and rejection keeps the username", async ({ page }, testInfo) => {
  const { promise, resolve } = Promise.withResolvers();
  let attempts = 0;
  const secondDraft = { username: "operator-two", password: "second-fixture-secret" };
  await projectsFixtures(page, "local");
  await page.route("**/api/v1/auth/config", route => route.fulfill({ json: config }));
  await page.route("**/api/v1/auth/login", async route => {
    expect(route.request().method()).toBe("POST");
    if (++attempts === 1) {
      expect(route.request().postDataJSON()).toEqual(loginFixture.input);
      await promise;
      await route.fulfill({ status: 401, json: { detail: loginFixture.input.password } });
    } else {
      expect(route.request().postDataJSON()).toEqual(secondDraft);
      await route.fulfill({ json: loginFixture.output });
    }
  });

  await page.goto("/sign-in/");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const { username, password, signIn, sso } = controls(page);
  await expect(sso).toBeVisible();
  await username.fill(loginFixture.input.username);
  await password.fill(loginFixture.input.password);
  await page.screenshot({ path: testInfo.outputPath("g1-editing.png"), fullPage: true });
  try {
    await signIn.dblclick();
    const busy = page.getByRole("button", { name: "Signing in…" });
    await expect(busy).toHaveAttribute("aria-busy", "true");
    await expect(busy).toBeFocused();
    await page.screenshot({ path: testInfo.outputPath("g1-pending.png"), fullPage: true });
    await busy.press("Enter");
    await password.press("Enter");
    // Include direct submit events that bypass the disabled button.
    await page.locator("form").dispatchEvent("submit");
    await expect.poll(() => attempts).toBe(1);
  } finally {
    resolve();
  }
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Wrong username or password.");
  await expect(page.getByText(loginFixture.input.password, { exact: false })).toHaveCount(0);
  await expect(signIn).toBeEnabled();
  await expect(username).toHaveValue(loginFixture.input.username);
  await expect(password).toHaveValue("");
  await page.screenshot({ path: testInfo.outputPath("g1-rejected.png"), fullPage: true });
  expect(attempts).toBe(1);
  await page.reload();
  await expect(sso).toBeVisible();
  expect(attempts).toBe(1);
  await expect(password).toHaveValue("");
  await username.fill(secondDraft.username);
  await password.fill(secondDraft.password);
  await password.press("Enter");
  await expectUnselectedProjects(page);
  expect(attempts).toBe(2);
});

test("SSO follows current config and the provider callback opens unselected Projects once", async ({ page }) => {
  let authConfig = config;
  let starts = 0;
  let callbacks = 0;
  const providerPath = "/?test-provider";
  await projectsFixtures(page, "sso");
  await page.route("**/api/v1/auth/config", route => route.fulfill({ json: authConfig }));
  await page.route(/\/api\/v1\/auth\/oidc\/authorize\?/, route => {
    starts++;
    expect(route.request().method()).toBe("GET");
    expect(new URL(route.request().url()).searchParams.get("return_to")).toBe("/projects/");
    return route.fulfill({ status: 302, headers: { location: providerPath } });
  });
  await page.route(/\/api\/v1\/auth\/oidc\/callback\?/, route => {
    callbacks++;
    expect(route.request().method()).toBe("GET");
    expect(Object.fromEntries(new URL(route.request().url()).searchParams)).toEqual(oidcCallbackFixture);
    return route.fulfill({ status: 302, headers: { location: "/projects/" } });
  });

  await page.goto("/sign-in/");
  const { sso } = controls(page);
  await expect(sso).toBeVisible();
  authConfig = { ...config, cluster_name: "South Lab", sso: { ...config.sso, enabled: false } };
  await page.reload();
  await expect(page.getByText("cluster South Lab")).toBeVisible();
  await expect(sso).toBeHidden();
  expect([starts, callbacks]).toEqual([0, 0]);

  authConfig = { ...authConfig, sso: { enabled: true, button_label: "Continue with South Lab" } };
  await page.reload();
  const changedSso = page.getByRole("button", { name: "Continue with South Lab" });
  await expect(changedSso).toBeVisible();
  await expect(sso).toBeHidden();
  expect([starts, callbacks]).toEqual([0, 0]);
  await changedSso.click();
  await expect(page).toHaveURL(/\/\?test-provider$/);
  expect([starts, callbacks]).toEqual([1, 0]);

  // The provider, rather than G1, returns the browser to the API callback.
  await page.goto("/api/v1/auth/oidc/callback?" + new URLSearchParams(oidcCallbackFixture));
  await expectUnselectedProjects(page);
  await page.reload();
  await expectUnselectedProjects(page);
  expect([starts, callbacks]).toEqual([1, 1]);
});

test("G1 falls back to Projects for unsafe or unknown return destinations", async ({ page }) => {
  let writes = 0;
  await projectsFixtures(page, "local");
  await page.route("**/api/v1/auth/config", route => route.fulfill({ json: config }));
  await page.route("**/api/v1/auth/login", route => {
    writes++;
    expect(route.request().postDataJSON()).toEqual(loginFixture.input);
    return route.fulfill({ json: loginFixture.output });
  });
  await page.route(/\/api\/v1\/auth\/oidc\/authorize\?/, route => {
    expect(new URL(route.request().url()).searchParams.get("return_to")).toBe("/projects/");
    return route.fulfill({ body: "Provider fixture" });
  });

  const { username, password, signIn, sso } = controls(page);
  const localDestinations = ["//elsewhere.invalid/", "/project/nonexistent/"];
  for (const return_to of localDestinations) {
    await page.goto(`/sign-in/?${new URLSearchParams({ return_to })}`);
    await username.fill(loginFixture.input.username);
    await password.fill(loginFixture.input.password);
    await signIn.click();
    await expectUnselectedProjects(page);
  }

  await page.goto(`/sign-in/?${new URLSearchParams({ return_to: "/api/v1/auth/logout" })}`);
  await sso.click();
  await expect(page).toHaveURL(/\/api\/v1\/auth\/oidc\/authorize\?return_to=%2Fprojects%2F$/);
  expect(writes).toBe(localDestinations.length);
});

test("local sign-in remains available during an auth config failure and retry", async ({ page }) => {
  let reads = 0;
  await page.route("**/api/v1/auth/config", route => ++reads === 1
    ? route.fulfill({ status: 503 })
    : route.fulfill({ json: { ...config, sso: { enabled: true, button_label: null } } }));
  await page.goto("/sign-in/");
  const { signIn, sso } = controls(page);
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("Couldn’t load sign-in options.");
  await expect(signIn).toBeEnabled();
  await expect(sso).toBeHidden();
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("button", { name: "Sign in with SSO" })).toBeVisible();
  await expect(alert).toHaveCount(0);
  expect(reads).toBe(2);
});

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`G1 fits at ${width}px in both themes`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 700 });
    await page.route("**/api/v1/auth/config", route => route.fulfill({ json: config }));
    await page.goto("/sign-in/");
    const { sso } = controls(page);
    await expect(sso).toBeVisible();
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await expect(page.locator("body")).toHaveCSS("background-color",
        theme === "dark" ? "rgb(19, 20, 22)" : "rgb(244, 245, 247)");
      await expect(page.getByRole("img", { name: "Nephos" })).toHaveAttribute("src",
        theme === "dark" ? "/nephos.svg" : "/nephos-light.svg");
      expect(await page.locator("html").evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(width);
      for (const target of await page.locator("button:visible, input:visible").all()) {
        expect((await target.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
      if (width === 1440 || width === 320) {
        await page.screenshot({ path: testInfo.outputPath(`g1-${theme}.png`), fullPage: true });
      }
    }
    await page.keyboard.press("Tab");
    await expect(controls(page).username).toBeFocused();
    if (width === 320) {
      const cluster = "ExtendedClusterName".repeat(4);
      const buttonLabel = "Continue with the regional operations identity provider";
      await page.route("**/api/v1/auth/config", route => route.fulfill({
        json: { ...config, cluster_name: cluster, sso: { enabled: true, button_label: buttonLabel } },
      }));
      await page.reload();
      await expect(page.getByText(`cluster ${cluster}`)).toBeVisible();
      await expect(page.getByRole("button", { name: buttonLabel })).toBeVisible();
      await page.addStyleTag({ content: "html { font-size: 200%; }" });
      expect(await page.locator("html").evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(width);
    }
    if (width === 1440) {
      await page.evaluate(() => globalThis.document.fonts.ready);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: "label" });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts).toEqual([expect.objectContaining({ familyName: expect.stringMatching(/^Inter\b/), isCustomFont: true })]);
    }
  });
}

test("G1 recognizes every served dashboard return path", async () => {
  const out = fileURLToPath(new URL("../../out/", import.meta.url));
  const paths = [];
  for await (const file of glob(["projects/index.html", "{account,admin,project}/*/index.html"], { cwd: out })) {
    paths.push(`/${file.replaceAll("\\", "/").replace(/index\.html$/, "")}`);
  }
  expect([...dashboardReturnPaths].sort()).toEqual(paths.sort());
});

const t13Evidence = process.env.T13_EVIDENCE_DIR;
const sessionPath = "/api/v1/auth/session";
const logoutPath = "/api/v1/auth/logout";
const loginPath = "/api/v1/auth/login";
const oidcStartPath = "/api/v1/auth/oidc/authorize";
const oidcCallbackPath = "/api/v1/auth/oidc/callback";

async function openOverview(page, baseURL, { theme, width, member = false, summaryStatus = 200 }) {
  const account = {
    ...loginFixture.output.account,
    display_name: member ? "Ari Tan" : "Rowan Vale",
    username: member ? "ari" : "rowan",
    kind: member ? "sso" : "local",
  };
  const isAdmin = !member;
  const project = {
    ...listProjectsFixture.output.items[0],
    id: member ? "89abcdef-0123-7456-89ab-cdef01234567" : listProjectsFixture.output.items[0].id,
    name: member ? "archive" : "observatory",
    my_role: member ? "viewer" : "owner",
  };
  const dashboardPath = `/project/overview/?project=${project.id}&tab=activity&filter=has%2Flabel`;
  const url = baseURL + dashboardPath;
  const summaryPath = `/api/v1/projects/${project.id}/summary`;
  const state = { sessionStatus: 200, summaryStatus, logoutStatus: 204, sessionAccount: account };
  const callback = `${oidcCallbackPath}?${new URLSearchParams(oidcCallbackFixture)}`;
  const requests = [];
  let oidcDestination;
  await page.setViewportSize({ width, height: width === 320 ? 640 : 900 });
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  await page.route("**/api/**", route => {
    const { pathname: path, searchParams } = new URL(route.request().url());
    requests.push({ path, method: route.request().method(), csrf: route.request().headers()["x-csrf-token"] });
    switch (path) {
    case sessionPath:
      return state.sessionStatus === 200 ? route.fulfill({ json: {
        ...loginFixture.output, account: state.sessionAccount, is_admin: isAdmin, csrf_token: "fixture-csrf",
      } }) : route.fulfill({ status: state.sessionStatus });
    case logoutPath:
      return route.fulfill({ status: state.logoutStatus });
    case loginPath:
      assert.deepEqual(route.request().postDataJSON(), loginFixture.input);
      state.sessionStatus = 200;
      return route.fulfill({ json: { ...loginFixture.output, account } });
    case oidcStartPath:
      oidcDestination = searchParams.get("return_to");
      return route.fulfill({ contentType: "text/html", body: `<a href="${callback.replaceAll("&", "&amp;")}">Continue at provider</a>` });
    case oidcCallbackPath:
      assert.deepEqual(Object.fromEntries(searchParams), oidcCallbackFixture);
      assert.equal(oidcDestination, dashboardPath);
      state.sessionStatus = 200;
      return route.fulfill({ status: 302, headers: { location: oidcDestination } });
    case "/api/v1/me":
      return route.fulfill({ json: {
        account: { ...account, is_admin: isAdmin, created_at: project.created_at },
        project_limit: { created_projects: 1, over_limit: false }, can_create_projects: isAdmin,
      } });
    case "/api/v1/projects":
      return route.fulfill({ json: { items: [project], total_size: 1 } });
    case summaryPath:
      if (state.summaryStatus !== 200) return route.fulfill({ status: state.summaryStatus });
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
      return route.fulfill({ json: config });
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
  const checkDashboard = async () => {
    await expect(page.getByRole("main").getByRole("link", { name: project.name, exact: true })).toBeVisible();
    const orbCount = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Orbs", exact: true }) });
    await expect(orbCount.getByText(member ? "1" : "4", { exact: true })).toBeVisible();
    const create = page.getByRole("button", { name: "Create Orb" });
    if (member) await expect(create).toBeDisabled();
    else await expect(create).toBeEnabled();
  };
  if (summaryStatus === 200) await checkDashboard();
  return { state, requests, trigger, menu, dialog, writes, url, dashboardPath, summaryPath, checkDashboard };
}

async function capture(page, suffix) {
  if (!t13Evidence) return;
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(t13Evidence, `T13-${suffix}.png`) });
}

for (const [theme, width, member, exit] of [
  ["light", 1440, false, "primary"], ["dark", 1440, true, "close"], ["dark", 320, true, "escape"],
]) {
  test(`T13 keyboard recovery in ${theme} at ${width}px`, async ({ page, baseURL }) => {
    const { state, requests, trigger, menu, dialog, writes, url, dashboardPath, checkDashboard } =
      await openOverview(page, baseURL, { theme, width, member });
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
      await page.evaluate(() => globalThis.document.fonts.ready);
      await capture(page, "keyboard-focus");
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".signed-out h2" });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      const renderedFonts = fonts.filter(font => font.glyphCount > 0);
      assert.deepEqual(renderedFonts.map(font => font.familyName), ["Inter Variable"]);
      assert.ok(renderedFonts.every(font => font.isCustomFont));
    }

    if (exit === "close") await close.click();
    else await page.keyboard.press(exit === "escape" ? "Escape" : "Enter");
    const returnQuery = new URLSearchParams({ return_to: dashboardPath });
    const signInUrl = `${baseURL}/sign-in/?${returnQuery}`;
    await expect(page).toHaveURL(signInUrl);
    const { sso } = controls(page);
    await expect(sso).toBeVisible();
    if (exit === "primary") await capture(page, "sign-in");
    await page.reload();
    await expect(page).toHaveURL(signInUrl);
    await expect(sso).toBeVisible();
    assert.deepEqual(writes(), []);
    assert.ok(!requests.some(request => request.path === oidcStartPath));
    if (exit === "primary") {
      await page.getByRole("textbox", { name: "Username" }).fill(loginFixture.input.username);
      await page.getByLabel("Password", { exact: true }).fill(loginFixture.input.password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page).toHaveURL(url);
      await checkDashboard();
      await capture(page, "local-return");
      await page.reload();
      await checkDashboard();
      assert.deepEqual(writes().map(({ path, method }) => ({ path, method })), [{ path: loginPath, method: "POST" }]);
    }
    if (exit === "close") {
      await sso.click();
      await expect(page).toHaveURL(`${baseURL}${oidcStartPath}?${returnQuery}`);
      await page.getByRole("link", { name: "Continue at provider" }).click();
      await expect(page).toHaveURL(url);
      await checkDashboard();
      await capture(page, "sso-return");
      await page.reload();
      await checkDashboard();
      assert.deepEqual(writes(), []);
      assert.deepEqual(requests.filter(({ path }) => [oidcStartPath, oidcCallbackPath].includes(path))
        .map(({ path, method }) => ({ path, method })), [
        { path: oidcStartPath, method: "GET" }, { path: oidcCallbackPath, method: "GET" },
      ]);
    }
  });
}

test("T13 keeps logout failure explicit and recovers when the session ends", async ({ page, baseURL }) => {
  const { state, trigger, menu, dialog, writes } = await openOverview(page, baseURL, { theme: "light", width: 1440 });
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

test("T13 opens when retrying the project summary observes a 401 in the active tab", async ({ page, baseURL }) => {
  const { state, requests, dialog, writes, url, summaryPath } = await openOverview(page, baseURL, {
    theme: "light", width: 1440, summaryStatus: 503,
  });
  const summary = page.getByRole("region", { name: "Project counts" });
  await expect(summary.getByText("The project summary is unavailable.")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  const sessionReads = requests.filter(({ path }) => path === sessionPath).length;
  state.summaryStatus = 401;
  await summary.getByRole("button", { name: "Retry" }).click();
  await expect(dialog.getByRole("button", { name: "Sign in again" })).toBeFocused();
  await expect(page).toHaveURL(url);
  assert.equal(requests.filter(({ path }) => path === summaryPath).length, 2);
  assert.equal(requests.filter(({ path }) => path === sessionPath).length, sessionReads);
  assert.deepEqual(writes(), []);
  await capture(page, "active-tab-expiry");
  await page.reload();
  await expect(dialog).toBeVisible();
  assert.deepEqual(writes(), []);
});
