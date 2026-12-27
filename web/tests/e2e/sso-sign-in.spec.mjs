// Exercises the A13 admin sign-in configuration screen against synthetic fixtures.
import { expect, test } from "@playwright/test";
import { ssoConfigFixture } from "../contract.ts";

const reviewText = "The sign-in settings changed since you loaded this page.";

function ssoRoutes(page, state) {
  return page.route("**/api/v1/admin/sign-in", route => {
    const request = route.request();
    if (request.method() === "PUT") {
      state.writes.push({ headers: request.headers(), body: request.postDataJSON() });
      if (state.conflict) {
        state.conflict = false;
        state.config = { ...state.config, issuer: "https://new.example/oauth2", etag: '"sso-9"' };
        return route.fulfill({ status: 412, json: { detail: "changed elsewhere" } });
      }
      if (state.putMode === "violation") {
        return route.fulfill({
          status: 422, headers: { "Content-Type": "application/problem+json" },
          body: JSON.stringify({
            violations: [{ code: "INVALID_ARGUMENT", field: "/issuer", message: "Issuer must be HTTPS." }],
            request_id: "req-a13",
          }),
        });
      }
      if (state.putMode === "forbidden") return route.fulfill({ status: 403, json: {} });
      if (state.putMode === "server") return route.fulfill({ status: 500 });
      return route.fulfill({ json: state.config });
    }
    return route.fulfill({ json: state.config });
  });
}

function freshState(overrides = {}) {
  return { config: { ...ssoConfigFixture, ...overrides }, writes: [], conflict: false, putMode: "ok" };
}

function controls(page) {
  return {
    save: page.getByRole("button", { name: "Save" }),
    toggle: page.getByRole("switch", { name: "Enable single sign-on" }),
    issuer: page.getByRole("textbox", { name: "Issuer URL" }),
    clientId: page.getByRole("textbox", { name: "Client ID" }),
    secret: page.getByLabel("Client secret"),
    label: page.getByRole("textbox", { name: "Button label" }),
  };
}

test("A13 renders the current SSO configuration with keyboard-focusable controls", async ({ page }) => {
  const state = freshState();
  await ssoRoutes(page, state);
  await page.goto("/admin/sign-in/");

  await expect(page.getByRole("heading", { name: "Sign-in", level: 1 })).toBeVisible();
  await expect(page.getByText("Local accounts always work. SSO adds another way to sign in.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Local accounts", level: 2 })).toBeVisible();
  await expect(page.getByText("Always on: the way in when SSO is down")).toBeVisible();
  await expect(page.getByRole("switch", { name: "Local accounts" })).toBeChecked();
  await expect(page.getByRole("heading", { name: "Single sign-on (OIDC)", level: 2 })).toBeVisible();
  await expect(page.getByText("Any OpenID Connect provider")).toBeVisible();
  await expect(page.getByText("Roles stay in Nephos.")).toBeVisible();
  await expect(page.getByText("Nephos doesn’t read groups from the provider.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Preview", level: 2 })).toBeVisible();
  await expect(page.getByText("What users see")).toBeVisible();
  await expect(page.getByText(ssoConfigFixture.button_label, { exact: true })).toBeVisible();

  const { save, toggle, issuer, clientId, secret, label } = controls(page);
  await expect(toggle).toBeChecked();
  await expect(issuer).toHaveValue(ssoConfigFixture.issuer);
  await expect(clientId).toHaveValue(ssoConfigFixture.client_id);
  await expect(secret).toHaveAttribute("type", "password");
  await expect(secret).toHaveValue("");
  await expect(page.getByText("Stored encrypted. Leave as is to keep it.")).toBeVisible();
  await expect(label).toHaveValue(ssoConfigFixture.button_label);

  // The shared bar precedes the form, so anchor the walk on the form's own first control.
  await save.focus();
  await expect(save).toBeFocused();
  for (const target of [toggle, issuer, clientId, secret, label]) {
    await page.keyboard.press("Tab");
    await expect(target).toBeFocused();
    await expect(target).toHaveCSS("outline-style", "solid");
  }
  expect(state.writes).toEqual([]);
});

test("A13 follows configuration values, edits and the SSO toggle", async ({ page }) => {
  const state = freshState();
  await ssoRoutes(page, state);
  await page.goto("/admin/sign-in/");
  const { toggle, label, issuer } = controls(page);

  await label.fill("Continue with Lab ID");
  await expect(page.getByText("Continue with Lab ID", { exact: true })).toBeVisible();
  await toggle.uncheck();
  await expect(page.getByText(ssoConfigFixture.button_label, { exact: true })).toBeHidden();
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await expect(page.getByText("Continue with Lab ID", { exact: true })).toBeVisible();

  state.config = { ...state.config, issuer: "https://other.example/oauth2", enabled: false };
  await page.reload();
  await expect(issuer).toHaveValue("https://other.example/oauth2");
  await expect(toggle).not.toBeChecked();
  expect(state.writes).toEqual([]);
});

test("A13 validates enabling SSO without credentials and focuses the first gap", async ({ page }) => {
  const state = freshState({ enabled: false, issuer: null, client_id: null, client_secret_set: false, etag: '"sso-3"' });
  await ssoRoutes(page, state);
  await page.goto("/admin/sign-in/");
  const { save, toggle, issuer, clientId, secret } = controls(page);
  await expect(toggle).not.toBeChecked();

  await toggle.check();
  await save.click();
  await expect(issuer).toBeFocused();
  await expect(issuer).toHaveAccessibleDescription("Enter the HTTPS issuer URL.");
  expect(state.writes).toEqual([]);

  await issuer.fill("http://plain.example/oauth2");
  await save.click();
  await expect(issuer).toHaveAccessibleDescription("Issuer URL must use HTTPS.");

  await issuer.fill("https://idm.example/oauth2");
  await save.click();
  await expect(clientId).toBeFocused();
  await expect(clientId).toHaveAccessibleDescription("Enter the client ID.");

  await clientId.fill("nephos");
  await save.click();
  await expect(secret).toBeFocused();
  await expect(secret).toHaveAccessibleDescription("Stored encrypted. Leave as is to keep it. Enter the client secret or keep SSO off.");
  expect(state.writes).toEqual([]);

  await secret.fill("synthetic-secret");
  await save.click();
  expect(state.writes).toHaveLength(1);
  expect(state.writes[0].headers["if-match"]).toBe('"sso-3"');
  expect(state.writes[0].body).toEqual({
    enabled: true,
    issuer: "https://idm.example/oauth2",
    client_id: "nephos",
    client_secret: "synthetic-secret",
    button_label: ssoConfigFixture.button_label,
  });
  await expect(page.getByText("Sign-in settings saved.")).toBeVisible();
});

test("A13 refreshes and reviews refreshed settings after 412 before retrying", async ({ page }) => {
  const state = freshState();
  state.conflict = true;
  await ssoRoutes(page, state);
  await page.goto("/admin/sign-in/");
  const { save, issuer } = controls(page);
  await expect(issuer).toHaveValue(ssoConfigFixture.issuer);

  await save.click();
  const review = page.getByRole("status").filter({ hasText: reviewText });
  await expect(review).toBeVisible();
  await expect(issuer).toHaveValue("https://new.example/oauth2");
  expect(state.writes).toHaveLength(1);
  expect(state.writes[0].headers["if-match"]).toBe(ssoConfigFixture.etag);

  await save.click();
  await expect(review).toHaveCount(0);
  await expect(page.getByText("Sign-in settings saved.")).toBeVisible();
  expect(state.writes).toHaveLength(2);
  expect(state.writes[1].headers["if-match"]).toBe('"sso-9"');
});

test("A13 reload never mutates and save failures stay visible", async ({ page }) => {
  const state = freshState();
  await ssoRoutes(page, state);
  await page.goto("/admin/sign-in/");
  const { save, issuer } = controls(page);
  await expect(issuer).toBeVisible();
  await page.reload();
  await expect(issuer).toBeVisible();
  expect(state.writes).toEqual([]);

  state.putMode = "violation";
  await save.click();
  await expect(issuer).toHaveAccessibleDescription("Issuer must be HTTPS.");
  await expect(issuer).toBeFocused();

  state.putMode = "forbidden";
  await save.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Only administrators can change sign-in settings.");

  state.putMode = "server";
  await save.click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Couldn’t save the sign-in settings.");
  await expect(save).toBeEnabled();
});

test("A13 fits narrow widths in both themes", async ({ page }, testInfo) => {
  const state = freshState();
  await ssoRoutes(page, state);
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 700 });
    await page.goto("/admin/sign-in/");
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await expect(page.locator("body")).toHaveCSS("background-color",
        theme === "dark" ? "rgb(19, 20, 22)" : "rgb(244, 245, 247)");
      expect(await page.locator("html").evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(width);
      // Touch targets inside the page; the bar's own controls are sized by the shell.
      for (const target of await page.locator("main button:visible, main input:visible").all()) {
        expect((await target.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
      if (width === 1440 || width === 320) {
        await page.screenshot({ path: testInfo.outputPath(`a13-${width}-${theme}.png`), fullPage: true });
      }
    }
  }
});
