// Exercises G19 in Chromium with the profile owner, exported styles and synthetic API responses.
import { chooseOption } from "./choose-option.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { chromium, expect } from "@playwright/test";
import { build } from "esbuild";
import { meFixture } from "./contract.ts";

// Run with PROFILE_BROWSER=1 after building the dashboard and installing Chromium.
const output = new URL("../out/", import.meta.url);
const origin = "http://profile.test";
const now = new Date("2026-12-26T12:00:00Z");
const expiry = "2026-12-26T12:10:00Z";
const newPassword = "sample-password-42";
const mismatch = "The confirmation does not match. Enter the new password again.";
const sso = {
  ...meFixture.account,
  kind: "sso", username: "ari", display_name: "Ari Vela", email: "ari@example.test",
  time_zone: "Europe/Paris",
  sign_in: { has_password: false, has_sso: true, sso_only: false },
};
const verification = { accountId: sso.id, providerLabel: "Workshop SSO", expiresAt: expiry };

async function fixtureAssets() {
  const exportHtml = await readFile(new URL("account/profile/index.html", output), "utf8");
  const styles = exportHtml.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  assert.ok(styles?.length, "the page links the exported dashboard styles");
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL("./fixtures/profile-password.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/profile-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{
      name: "fixture-navigation",
      setup(build) {
        build.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "navigation", namespace: "stub" }));
        build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          contents: 'export const usePathname = () => "/account/profile/";' +
            'export const useSearchParams = () => new URLSearchParams();' +
            'export const useRouter = () => ({ push() {} });',
        }));
      },
    }],
  });
  const script = bundle.outputFiles.find(file => file.path.endsWith(".js")).text;
  const css = bundle.outputFiles.find(file => file.path.endsWith(".css")).text;
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>Profile</title>' +
    styles.join("") + '<style>' + css + '</style></head><body><div id="fixture"></div>' +
    '<script src="/fixture.js"></script></body></html>';
  return { html, script };
}

async function openProfile(page, assets, {
  account, proof, sessionExpiry = expiry, passwordStatus = 204, accountAfterPassword,
}) {
  const mutations = [];
  let currentAccount = account;
  await page.clock.install({ time: now });
  await page.addInitScript(result => { globalThis.verifiedPasswordSetup = result; }, proof);
  await page.route(origin + "/**", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (request.method() !== "GET") {
      mutations.push({ pathname, body: request.postDataJSON(), csrf: request.headers()["x-csrf-token"] });
      if (pathname !== "/api/v1/me/password") return route.fulfill({ status: 404 });
      if (accountAfterPassword) currentAccount = accountAfterPassword;
      if (passwordStatus !== 204) return route.fulfill({ status: passwordStatus });
      return route.fulfill({ status: 204 });
    }
    if (pathname === "/api/v1/me") return route.fulfill({ json: { ...meFixture, account: currentAccount } });
    if (pathname === "/api/v1/auth/session") return route.fulfill({
      json: { account: currentAccount, expires_at: sessionExpiry, auth: "session", csrf_token: "fake-csrf", is_admin: false },
    });
    if (pathname === "/account/profile/") return route.fulfill({ contentType: "text/html", body: assets.html });
    if (pathname === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname.startsWith("/_next/static/") || pathname.startsWith("/fonts/") || pathname === "/nephos.svg") {
      return route.fulfill({ path: fileURLToPath(new URL(pathname.slice(1), output)) });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto(origin + "/account/profile/");
  await expect(page.getByLabel("Display name")).toHaveValue(account.display_name);
  return mutations;
}

async function beginSetup(page) {
  const entry = page.getByRole("button", { name: "Set local password" });
  await expect(entry).toBeVisible();
  await expect(page.getByLabel("New password")).toHaveCount(0);
  await entry.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("New password")).toBeFocused();
  await expect(page.getByLabel("Current password")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
}

async function submitMismatch(page, action) {
  await page.getByLabel("New password").fill(newPassword);
  const confirm = page.getByLabel("Confirm password");
  await confirm.fill("different");
  await page.getByRole("button", { name: action, exact: true }).click();
  await expect(page.getByText(mismatch, { exact: true })).toBeVisible();
  await expect(confirm).toBeFocused();
  await expect(confirm).toHaveAttribute("aria-invalid", "true");
  await expect(confirm).toHaveAccessibleDescription(mismatch);
}

async function screenshot(page, name) {
  if (!process.env.PROFILE_SCREENSHOTS) return;
  await page.evaluate(() => globalThis.document.fonts.ready);
  await page.screenshot({ path: join(process.env.PROFILE_SCREENSHOTS, name + ".png"), fullPage: true });
}

test("G19 browser verification", { skip: !process.env.PROFILE_BROWSER }, async t => {
  const assets = await fixtureAssets();
  const browser = await chromium.launch();
  t.after(() => browser.close());

  async function withPage(run) {
    const page = await browser.newPage({ viewport: { width: 1444, height: 904 }, reducedMotion: "reduce" });
    try { await run(page); } finally { await page.close(); }
  }

  await t.test("verified setup enters G19, cancels and reloads without a mutation", () => withPage(async page => {
    const mutations = await openProfile(page, assets, { account: sso, proof: verification });
    await expect(page.getByText("Workshop SSO verified")).toBeVisible();
    await expect(page.getByLabel("Time zone")).toHaveValue("Europe/Paris");
    await screenshot(page, "g19-setup-entry");
    await beginSetup(page);
    await submitMismatch(page, "Set password");
    assert.deepEqual(mutations, []);

    const panel = page.getByRole("region", { name: "Set local password" });
    for (const scheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: scheme });
      await expect(panel).toHaveCSS("background-color", scheme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
      const details = await page.getByRole("region", { name: "Details" }).boundingBox();
      const password = await panel.boundingBox();
      assert.ok(details.x + details.width <= password.x);
      await screenshot(page, "g19-setup-" + scheme);
    }
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await page.locator("html").evaluate(el => el.scrollWidth) <= width);
      const details = await page.getByRole("region", { name: "Details" }).boundingBox();
      const password = await panel.boundingBox();
      assert.ok(width < 1024 ? details.y + details.height <= password.y : details.x + details.width <= password.x);
      if (width === 390) await screenshot(page, "g19-setup-narrow-dark");
    }
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("button", { name: "Set local password" })).toBeFocused();
    await beginSetup(page);
    await expect(page.getByLabel("New password")).toHaveValue("");
    await expect(page.getByLabel("Confirm password")).toHaveValue("");
    await page.reload();
    await expect(page.getByRole("button", { name: "Set local password" })).toBeVisible();
    await expect(page.getByLabel("New password")).toHaveCount(0);
    assert.deepEqual(mutations, []);
  }));

  await t.test("the same SSO identity needs a verified result and current permission", async () => {
    for (const [account, proof, reason] of [
      [sso, undefined, "Verify with SSO before setting a local password."],
      [sso, { ...verification, accountId: meFixture.account.id.replace(/.$/, "2") },
        "Verify with SSO before setting a local password."],
      [{ ...sso, sign_in: { ...sso.sign_in, sso_only: true } }, verification,
        "Your administrator requires SSO for this account."],
    ]) await withPage(async page => {
      const mutations = await openProfile(page, assets, { account, proof });
      await expect(page.getByText(reason)).toBeVisible();
      await expect(page.getByRole("button", { name: /Set (local )?password/ })).toHaveCount(0);
      await expect(page.getByLabel("New password")).toHaveCount(0);
      assert.deepEqual(mutations, []);
    });
  });

  await t.test("setup clears its draft on proof expiry and waits for a fresh verification", () => withPage(async page => {
    const proof = { ...verification, expiresAt: "2026-12-26T12:01:00Z" };
    const mutations = await openProfile(page, assets, { account: sso, proof });
    await beginSetup(page);
    await submitMismatch(page, "Set password");
    await page.clock.fastForward(61_000);
    const expired = page.getByText("SSO verification expired. Verify with SSO again to set a password.");
    await expect(expired).toBeFocused();
    await expect(page.getByLabel("New password")).toHaveCount(0);
    await expect(page.getByText(mismatch)).toHaveCount(0);
    await screenshot(page, "g19-setup-expired");
    assert.deepEqual(mutations, []);
  }));

  await t.test("an SSO-origin account with a password changes it only after an explicit retry", () => withPage(async page => {
    const account = { ...sso, sign_in: { ...sso.sign_in, has_password: true } };
    const mutations = await openProfile(page, assets, { account });
    const current = page.getByLabel("Current password");
    await expect(current).toBeEditable();
    await submitMismatch(page, "Change password");
    await screenshot(page, "g19-change-light");
    assert.deepEqual(mutations, []);
    await current.fill("sample-current");
    await page.getByLabel("Confirm password").fill(newPassword);
    assert.deepEqual(mutations, []);
    await page.getByLabel("Confirm password").press("Enter");
    await expect(page.getByText("Password changed.")).toBeVisible();
    assert.deepEqual(mutations, [{
      pathname: "/api/v1/me/password", csrf: "fake-csrf",
      body: { current_password: "sample-current", new_password: newPassword },
    }]);
    await expect(current).toHaveValue("");
    await page.reload();
    await expect(current).toHaveValue("");
    assert.equal(mutations.length, 1);
  }));

  await t.test("clearing the new password focuses the visible required field", () => withPage(async page => {
    const mutations = await openProfile(page, assets, { account: meFixture.account });
    await page.getByLabel("Current password").fill("sample-current");
    await submitMismatch(page, "Change password");
    const next = page.getByLabel("New password");
    await next.fill("");
    await expect(page.getByLabel("Confirm password")).toHaveCount(0);
    await page.getByRole("button", { name: "Change password", exact: true }).click();
    await expect(page.getByText("Enter a new password.")).toBeVisible();
    await expect(next).toBeFocused();
    await expect(next).toHaveAccessibleDescription("Enter a new password.");
    await screenshot(page, "g19-change-new-password-cleared");
    assert.deepEqual(mutations, []);
  }));

  const legacyAccount = { ...meFixture.account, sign_in: undefined };
  for (const [kind, account] of [["current", meFixture.account], ["legacy", legacyAccount]]) {
    await t.test(`session expiry clears the ${kind} local change draft`, () => withPage(async page => {
      const mutations = await openProfile(page, assets, {
        account, sessionExpiry: "2026-12-26T12:01:00Z",
      });
      await page.getByLabel("Current password").fill("sample-current");
      await submitMismatch(page, "Change password");
      await page.clock.fastForward(61_000);
      await expect(page.getByText("Your session ended. Sign in again to manage your password.")).toBeFocused();
      await expect(page.locator('input[type="password"]')).toHaveCount(0);
      await expect(page.getByText(mismatch)).toHaveCount(0);
      if (kind === "legacy") await screenshot(page, "g19-change-legacy-expired");
      assert.deepEqual(mutations, []);
    }));
  }

  await t.test("setup conflict refreshes the methods and opens change mode with empty fields", () => withPage(async page => {
    const mutations = await openProfile(page, assets, {
      account: sso, proof: verification, passwordStatus: 409,
      accountAfterPassword: { ...sso, time_zone: "Asia/Tokyo", sign_in: { ...sso.sign_in, has_password: true } },
    });
    const email = page.getByLabel(/Email/);
    await email.fill("draft@example.test");
    await beginSetup(page);
    await page.getByLabel("New password").fill(newPassword);
    await page.getByLabel("Confirm password").fill(newPassword);
    await page.getByLabel("Confirm password").press("Enter");
    await expect(page.getByRole("heading", { name: "Change local password" })).toBeFocused();
    await expect(page.getByRole("button", { name: "Set local password" })).toHaveCount(0);
    await expect(page.getByLabel("Current password")).toHaveValue("");
    const next = page.getByLabel("New password");
    await expect(next).toHaveValue("");
    await expect(email).toHaveValue("draft@example.test");
    await expect(page.getByLabel("Time zone")).toHaveValue("Asia/Tokyo");
    await screenshot(page, "g19-setup-conflict-change-available");
    await next.fill(newPassword);
    await expect(page.getByLabel("Confirm password")).toHaveValue("");
    assert.deepEqual(mutations, [{
      pathname: "/api/v1/me/password", csrf: "fake-csrf",
      body: { first_password: true, new_password: newPassword },
    }]);
  }));

  await t.test("change conflict refreshes policy and removes the password form when SSO is required", () => withPage(async page => {
    const account = { ...sso, sign_in: { ...sso.sign_in, has_password: true } };
    const mutations = await openProfile(page, assets, {
      account, passwordStatus: 409,
      accountAfterPassword: { ...account, sign_in: { ...account.sign_in, sso_only: true } },
    });
    const email = page.getByLabel(/Email/);
    const zone = page.getByLabel("Time zone");
    await email.fill("draft@example.test");
    await chooseOption(zone, "Asia/Tokyo");
    await page.getByLabel("Current password").fill("sample-current");
    await page.getByLabel("New password").fill(newPassword);
    await page.getByLabel("Confirm password").fill(newPassword);
    await page.getByLabel("Confirm password").press("Enter");
    await expect(page.getByText("Your administrator requires SSO for this account.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Local password", exact: true })).toBeFocused();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Change password" })).toHaveCount(0);
    await expect(email).toHaveValue("draft@example.test");
    await expect(zone).toHaveValue("Asia/Tokyo");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: "dark" });
    await screenshot(page, "g19-change-conflict-sso-required");
    assert.deepEqual(mutations, [{
      pathname: "/api/v1/me/password", csrf: "fake-csrf",
      body: { current_password: "sample-current", new_password: newPassword },
    }]);
  }));

  await t.test("successful setup refreshes the account and keeps an unsaved time zone", () => withPage(async page => {
    const mutations = await openProfile(page, assets, {
      account: sso, proof: verification,
      accountAfterPassword: { ...sso, email: "updated@example.test", sign_in: { ...sso.sign_in, has_password: true } },
    });
    const zone = page.getByLabel("Time zone");
    await chooseOption(zone, "Asia/Tokyo");
    await beginSetup(page);
    await page.getByLabel("New password").fill(newPassword);
    await page.getByLabel("Confirm password").fill(newPassword);
    await page.getByRole("button", { name: "Set password", exact: true }).click();
    await expect(page.getByText("Password set.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Change local password" })).toBeVisible();
    await expect(page.getByLabel("Current password")).toHaveValue("");
    await expect(page.getByLabel("New password")).toHaveValue("");
    await expect(page.getByLabel("Confirm password")).toHaveCount(0);
    await expect(page.getByLabel(/Email/)).toHaveValue("updated@example.test");
    await expect(zone).toHaveValue("Asia/Tokyo");
    await screenshot(page, "g19-setup-success-details-draft");
    assert.deepEqual(mutations, [{
      pathname: "/api/v1/me/password", csrf: "fake-csrf",
      body: { first_password: true, new_password: newPassword },
    }]);
  }));

  await t.test("setup submits the first-password payload after correction and clears on server denial", () => withPage(async page => {
    const mutations = await openProfile(page, assets, { account: sso, proof: verification, passwordStatus: 401 });
    await beginSetup(page);
    await submitMismatch(page, "Set password");
    await page.getByLabel("Confirm password").fill(newPassword);
    assert.deepEqual(mutations, []);
    await page.getByRole("button", { name: "Set password", exact: true }).click();
    await expect(page.getByText("SSO verification expired. Verify with SSO again to set a password.")).toBeVisible();
    await expect(page.getByLabel("Confirm password")).toHaveCount(0);
    assert.deepEqual(mutations, [{
      pathname: "/api/v1/me/password", csrf: "fake-csrf",
      body: { first_password: true, new_password: newPassword },
    }]);
  }));
});
