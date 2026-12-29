// Exercises the G1 entry and sign-in paths through the static export.
import { expect, test } from "@playwright/test";
import { URL, URLSearchParams } from "node:url";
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

test("G1 falls back to Projects for unsafe local and SSO return destinations", async ({ page }) => {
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

  await page.goto(`/sign-in/?${new URLSearchParams({ return_to: "//elsewhere.invalid/" })}`);
  const { username, password, signIn, sso } = controls(page);
  await username.fill(loginFixture.input.username);
  await password.fill(loginFixture.input.password);
  await signIn.click();
  await expectUnselectedProjects(page);
  expect(writes).toBe(1);

  await page.goto(`/sign-in/?${new URLSearchParams({ return_to: "/api/v1/auth/logout" })}`);
  await sso.click();
  await expect(page).toHaveURL(/\/api\/v1\/auth\/oidc\/authorize\?return_to=%2Fprojects%2F$/);
  expect(writes).toBe(1);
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
