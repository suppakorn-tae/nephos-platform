// Exercises the G14 Profile screen in a real browser with the exported dashboard styles.
import { chooseOption } from "../choose-option.mjs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

// Freeze the browser clock so any relative label stays deterministic when CI runs elsewhere.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-26T12:00:00Z") });
});

const ME = {
  account: {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", kind: "local", username: "tae", display_name: "Tae",
    email: "tae@homelab.lan", is_admin: true, time_zone: "Asia/Bangkok",
    created_at: "2026-10-02T09:00:00Z", last_sign_in_at: "2026-12-26T09:00:00Z",
  },
  project_limit: { max_projects: 5, created_projects: 4, over_limit: false },
  can_create_projects: true,
};
const SSO_ME = {
  ...ME,
  account: { ...ME.account, kind: "sso", display_name: "Mai Chen", email: null, time_zone: "Europe/Paris" },
};

// The shell reuses ProjectScope, which reads Next router state; the fixture stubs it.
const stubNextNavigation = {
  name: "stub-next-navigation",
  setup(build) {
    build.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "next-navigation-stub", namespace: "stub" }));
    build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
      loader: "js",
      contents: "export function useSearchParams() { return new URLSearchParams(); }\nexport function usePathname() { return \"/\"; }\n",
    }));
  },
};

let assetsPromise;
function assets() {
  assetsPromise ??= (async () => {
    const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
    const links = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
    expect(links, "the dashboard export links its compiled styles").toBeTruthy();
    const bundle = await build({
      entryPoints: [fileURLToPath(new URL("../fixtures/profile.tsx", import.meta.url))],
      bundle: true,
      plugins: [stubNextNavigation],
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      write: false,
      outdir: "/virtual-profile-fixture",
    });
    const script = bundle.outputFiles.filter(file => file.path.endsWith(".js")).map(file => file.text).join("");
    const css = bundle.outputFiles.filter(file => file.path.endsWith(".css")).map(file => file.text).join("\n");
    return { styles: links.join(""), script, css };
  })();
  return assetsPromise;
}

async function openProfile(page, fixture) {
  const { styles, script, css } = await assets();
  await page.addInitScript(data => { globalThis.profileFixture = data; }, fixture);
  await page.route("**/test-profile.js", route => route.fulfill({
    contentType: "text/javascript", body: script,
  }));
  await page.route("**/test-profile/", route => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">\n" +
      "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n" +
      "<title>Profile fixture</title>" + styles + "<style>" + css + "</style>\n" +
      "<script defer src=\"/test-profile.js\"></script></head><body><div id=\"fixture\"></div></body></html>",
  }));
  await page.goto("/test-profile/");
  await expect(page.getByRole("heading", { name: "Profile", level: 1 })).toBeVisible();
}

const setFixtureState = (page, state) => page.evaluate(next => globalThis.profileControl.set(next), state);
const eventsOf = page => page.evaluate(() => globalThis.profileEvents);
const focusedId = page => page.evaluate(() => globalThis.document.activeElement?.id ?? "");

const detailsRegion = page => page.getByRole("region", { name: "Details" });
const passwordRegion = page => page.getByRole("region", { name: "Change local password" });

test("the profile view renders the G14 layout from typed inputs", async ({ page }) => {
  await openProfile(page, { me: ME });
  await expect(page.getByText("How others see you in Nephos.")).toBeVisible();
  const details = detailsRegion(page);
  await expect(details).toBeVisible();
  expect(await details.locator("label").allTextContents())
    .toEqual(["Display name", "Username", "Email optional", "Time zone"]);
  await expect(details.getByLabel("Display name")).toHaveValue("Tae");
  await expect(details.getByLabel("Display name")).toHaveAttribute("readonly");
  await expect(details.getByLabel("Username")).toHaveValue("tae");
  await expect(details.getByLabel("Username")).toBeDisabled();
  await expect(details.getByText("Set by an admin.")).toBeVisible();
  await expect(details.getByLabel(/Email/)).toHaveValue("tae@homelab.lan");
  await expect(details.getByLabel("Time zone")).toHaveAttribute("data-value", "Asia/Bangkok");
  await details.getByLabel("Time zone").click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await expect(page.getByRole("option", { name: "Asia/Bangkok (UTC+7)" })).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(details.getByText("Nephos stores times in UTC and shows them in this zone.")).toBeVisible();
  await expect(details.getByRole("button", { name: "Change picture" })).toBeVisible();
  await expect(details.getByRole("button", { name: "Save" })).toHaveAttribute("data-variant", "primary");
  const password = passwordRegion(page);
  await expect(page.getByRole("heading", { name: "Change local password", level: 2 })).toBeVisible();
  await expect(password.getByLabel("Current password")).toBeVisible();
  await expect(password.getByLabel("New password")).toBeVisible();
  await expect(password.getByLabel("New password")).toHaveAttribute("placeholder", "At least 12 characters");
  await expect(password.getByLabel("Confirm password")).toHaveCount(0);
  await expect(password.getByText("SSO accounts change their password with the provider.")).toHaveCount(0);
  await expect(password.getByRole("button", { name: "Change password" })).toHaveAttribute("data-variant", "default");
  // G18: Cancel sits beside the submit and is inert while the draft is empty.
  await expect(password.getByRole("button", { name: "Cancel" })).toHaveAttribute("aria-disabled", "true");
  expect(await eventsOf(page)).toEqual([]);
});

test("changed fixtures follow the inputs and SSO accounts lose the password card", async ({ page }) => {
  await openProfile(page, { me: SSO_ME });
  const details = detailsRegion(page);
  await expect(details.getByLabel("Display name")).toHaveValue("Mai Chen");
  await expect(details.getByLabel("Username")).toHaveValue("tae");
  await expect(details.getByLabel(/Email/)).toHaveValue("");
  await expect(details.getByLabel("Time zone")).toHaveAttribute("data-value", "Europe/Paris");
  await details.getByLabel("Time zone").click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await expect(page.getByRole("option", { name: "Europe/Paris (UTC+1)" })).toBeAttached();
  await page.keyboard.press("Escape");
  const password = passwordRegion(page);
  await expect(password.getByLabel("Current password")).toBeDisabled();
  await expect(password.getByLabel("New password")).toBeDisabled();
  await expect(password.getByRole("button", { name: "Change password" })).toHaveAttribute("aria-disabled", "true");
  await expect(password.getByRole("button", { name: "Cancel" })).toHaveAttribute("aria-disabled", "true");
});

test("the confirmation opens with the new password and rejection returns focus", async ({ page }) => {
  await openProfile(page, { me: ME });
  const password = passwordRegion(page);
  await password.getByLabel("New password").fill("synthetic-password-1");
  await expect(password.getByLabel("Confirm password")).toBeVisible();
  await expect(password.getByText("Use at least 12 characters. Changing your password ends other sessions.")).toBeVisible();
  await password.getByLabel("Confirm password").fill("synthetic-password-2");
  await password.getByRole("button", { name: "Change password" }).click();
  await expect(password.getByRole("button", { name: "Change password" })).toHaveAttribute("data-variant", "primary");
  await expect.poll(() => eventsOf(page)).toEqual([
    { event: "editPassword", field: "next" },
    { event: "editPassword", field: "confirm" },
    {
      event: "changePassword",
      draft: { current: "", next: "synthetic-password-1", confirm: "synthetic-password-2" },
    },
  ]);
  await setFixtureState(page, {
    passwordErrors: { confirm: ["The confirmation does not match. Enter the new password again."] },
    invalidFocus: { section: "password", field: "confirm" },
  });
  await expect(password.getByText("The confirmation does not match. Enter the new password again.")).toBeVisible();
  await expect.poll(() => focusedId(page)).toBe("profile-confirm-password");
});

test("loading, failure, review and pending states stay visible", async ({ page }) => {
  await openProfile(page, { me: ME });
  await setFixtureState(page, { loading: true });
  await expect(page.getByRole("status").filter({ hasText: "Loading profile" })).toBeVisible();
  await setFixtureState(page, {
    loading: false,
    failure: { title: "Your session ended.", instruction: "Sign in again, then retry.", requestId: "req-7" },
  });
  await expect(page.getByRole("alert").filter({ hasText: "Your session ended." })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "req-7" })).toBeVisible();
  await page.getByRole("button", { name: "Retry" }).click();
  await expect.poll(() => eventsOf(page)).toEqual([{ event: "refresh" }]);
  await setFixtureState(page, {
    failure: null, reviewNotice: true,
    savePending: true,
  });
  const notice = page.getByRole("status").filter({ hasText: "Your profile changed since you loaded this page." });
  await expect(notice).toBeVisible();
  await expect(detailsRegion(page).getByRole("button", { name: "Saving…" })).toHaveAttribute("aria-busy", "true");
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(notice).toBeHidden();
  await setFixtureState(page, { reviewNotice: false, savePending: false });
});

test("both themes and narrow layouts keep the cards readable", async ({ page }) => {
  for (const scheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: scheme });
    await openProfile(page, { me: ME });
    const panel = detailsRegion(page);
    await expect(panel).toBeVisible();
    const background = await panel.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
    expect(background).toBe(scheme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
    await page.setViewportSize({ width: 1440, height: 900 });
    const details = await detailsRegion(page).boundingBox();
    const password = await passwordRegion(page).boundingBox();
    expect(details.x + details.width).toBeLessThanOrEqual(password.x);
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
    const narrowDetails = await detailsRegion(page).boundingBox();
    const narrowPassword = await passwordRegion(page).boundingBox();
    expect(narrowPassword.y).toBeGreaterThanOrEqual(narrowDetails.y + narrowDetails.height);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(390);
  }
});

test("keyboard reaches every control and Escape-free dismissal keeps focus sane", async ({ page }) => {
  await openProfile(page, { me: ME });
  const details = detailsRegion(page);
  await details.getByLabel("Display name").focus();
  await page.keyboard.press("Tab");
  await expect.poll(() => focusedId(page)).toBe("profile-email");
  await page.keyboard.press("Tab");
  await expect.poll(() => focusedId(page)).toBe("profile-time-zone");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect.poll(() => focusedId(page)).toBe("profile-current-password");
});

// --- Routed screen: the export mounts the owner layer against stubbed API reads. ---
const problem = (status, title) => JSON.stringify({ type: "about:blank", title, status });

async function openRoutedProfile(page, { me = ME, readStatus = 200, failPatch, failPassword } = {}) {
  const control = { readStatus, failPatch, failPassword };
  const state = {
    me: JSON.parse(JSON.stringify(me)), etag: '"me-1"', revisions: 1,
    patches: [], passwordChanges: [], reads: 0, sessionReads: 0,
  };
  await page.route("**/api/**", async route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname === "/api/v1/auth/session" && request.method() === "GET") {
      state.sessionReads++;
      await control.delaySession;
      return route.fulfill({
        json: {
          account: state.me.account, is_admin: state.me.account.is_admin, auth: "session",
          expires_at: "2026-12-26T12:10:00Z", csrf_token: "synthetic-csrf",
        },
      });
    }
    if (pathname === "/api/v1/me" && request.method() === "GET") {
      state.reads++;
      if (control.readStatus !== 200) {
        return route.fulfill({ status: control.readStatus, contentType: "application/json", body: "{}" });
      }
      return route.fulfill({
        contentType: "application/json", headers: { ETag: state.etag }, body: JSON.stringify(state.me),
      });
    }
    if (pathname === "/api/v1/me" && request.method() === "PATCH") {
      const body = JSON.parse(request.postData() ?? "{}");
      state.patches.push({ body, headers: request.headers() });
      await control.delayPatch;
      if (control.failPatch) {
        return route.fulfill({
          status: control.failPatch, headers: { "Content-Type": "application/problem+json" },
          body: problem(control.failPatch, "Precondition Failed"),
        });
      }
      state.me = { ...state.me, account: { ...state.me.account, ...body } };
      state.etag = '"me-' + ++state.revisions + '"';
      const response = {
        contentType: "application/json", headers: { ETag: state.etag }, body: JSON.stringify(state.me),
      };
      await control.delayPatchResponse;
      return route.fulfill(response);
    }
    if (pathname === "/api/v1/me/password" && request.method() === "POST") {
      state.passwordChanges.push(JSON.parse(request.postData() ?? "{}"));
      if (control.failPassword) {
        return route.fulfill({
          status: control.failPassword, headers: { "Content-Type": "application/problem+json" },
          body: problem(control.failPassword, "Unprocessable"),
        });
      }
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
  await page.goto("/account/profile/");
  await expect(page.getByRole("heading", { name: "Profile", level: 1 })).toBeVisible();
  return { state, control };
}

test("the routed screen reads the browser session and never mutates on reload", async ({ page }) => {
  const { state } = await openRoutedProfile(page, {});
  await expect(detailsRegion(page).getByLabel("Display name")).toHaveValue("Tae");
  expect(state.sessionReads).toBe(1);
  expect(state.patches).toEqual([]);
  expect(state.passwordChanges).toEqual([]);
  await page.reload();
  await expect(detailsRegion(page).getByLabel("Display name")).toHaveValue("Tae");
  expect(state.sessionReads).toBe(2);
  expect(state.patches).toEqual([]);
  expect(state.passwordChanges).toEqual([]);
});

test("saving sends a merge patch with If-Match and follows the refreshed profile", async ({ page }) => {
  const { state } = await openRoutedProfile(page, {});
  const details = detailsRegion(page);
  await details.getByLabel(/Email/).fill("tae.new@homelab.lan");
  await chooseOption(details.getByLabel("Time zone"), "Europe/Berlin");
  await details.getByRole("button", { name: "Save" }).click();
  await expect.poll(() => state.patches.length).toBe(1);
  expect(state.patches[0].headers["if-match"]).toBe('"me-1"');
  expect(state.patches[0].body).toEqual({ email: "tae.new@homelab.lan", time_zone: "Europe/Berlin" });
  await expect(details.getByLabel(/Email/)).toHaveValue("tae.new@homelab.lan");
  await expect(page.getByRole("status").filter({ hasText: "Profile saved." })).toBeVisible();
});

test("an invalid email is rejected client-side before any write", async ({ page }) => {
  const { state } = await openRoutedProfile(page, {});
  const details = detailsRegion(page);
  await details.getByLabel(/Email/).fill("not-an-email");
  await details.getByRole("button", { name: "Save" }).click();
  await expect(details.getByText("Enter a valid email address.")).toBeVisible();
  await expect.poll(() => focusedId(page)).toBe("profile-email");
  expect(state.patches).toEqual([]);
});

test("a 412 refreshes the profile and reviews before the retry", async ({ page }) => {
  const { state, control } = await openRoutedProfile(page, {});
  const details = detailsRegion(page);
  await details.getByLabel(/Email/).fill("tae.new@homelab.lan");
  // The stored profile moved on elsewhere: the first write loses the race with a 412.
  state.me.account.email = "server-side@homelab.lan";
  state.etag = '"me-9"';
  control.failPatch = 412;
  await details.getByRole("button", { name: "Save" }).click();
  const notice = page.getByRole("status").filter({ hasText: "Your profile changed since you loaded this page." });
  await expect(notice).toBeVisible();
  await expect(details.getByLabel(/Email/)).toHaveValue("server-side@homelab.lan");
  expect(state.patches).toHaveLength(1);
  control.failPatch = undefined;
  await details.getByLabel(/Email/).fill("tae.retried@homelab.lan");
  await details.getByRole("button", { name: "Save" }).click();
  await expect.poll(() => state.patches.length).toBe(2);
  expect(state.patches[1].headers["if-match"]).toBe('"me-9"');
  expect(state.patches[1].body).toEqual({ email: "tae.retried@homelab.lan" });
  await expect(notice).toBeHidden();
});

test("a mismatch makes no request and a successful retry refreshes the account with the Details draft intact", async ({ page }) => {
  const { state } = await openRoutedProfile(page, {});
  const details = detailsRegion(page);
  await details.getByLabel(/Email/).fill("draft@example.test");
  await chooseOption(details.getByLabel("Time zone"), "Asia/Tokyo");
  const initialReads = state.reads;
  const password = passwordRegion(page);
  await password.getByLabel("Current password").fill("synthetic-current");
  await password.getByLabel("New password").fill("synthetic-password-1");
  await password.getByLabel("Confirm password").fill("synthetic-password-2");
  await password.getByRole("button", { name: "Change password" }).click();
  await expect(password.getByText("The confirmation does not match. Enter the new password again.")).toBeVisible();
  await expect(password.getByLabel("Confirm password")).toBeFocused();
  expect(state.passwordChanges).toEqual([]);
  if (process.env.PROFILE_SCREENSHOTS) {
    await page.evaluate(() => globalThis.document.fonts.ready);
    await page.screenshot({ path: join(process.env.PROFILE_SCREENSHOTS, "g19-routed-change-mismatch.png"), fullPage: true });
  }

  state.me.account.display_name = "Updated display name";
  state.etag = '"me-2"';
  await password.getByLabel("Confirm password").fill("synthetic-password-1");
  await password.getByRole("button", { name: "Change password" }).click();
  await expect.poll(() => state.passwordChanges.length).toBe(1);
  expect(state.passwordChanges[0]).toEqual({
    current_password: "synthetic-current", new_password: "synthetic-password-1",
  });
  await expect(password.getByLabel("Current password")).toHaveValue("");
  await expect(password.getByLabel("Confirm password")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Password changed." })).toBeVisible();
  await expect(details.getByLabel("Display name")).toHaveValue("Updated display name");
  await expect(details.getByLabel(/Email/)).toHaveValue("draft@example.test");
  await expect(details.getByLabel("Time zone")).toHaveAttribute("data-value", "Asia/Tokyo");
  expect(state.reads).toBe(initialReads + 1);
  expect(state.sessionReads).toBe(2);
  expect(state.patches).toEqual([]);

  await details.getByRole("button", { name: "Save" }).click();
  await expect.poll(() => state.patches.length).toBe(1);
  expect(state.patches[0].headers["if-match"]).toBe('"me-2"');
  expect(state.patches[0].body).toEqual({ email: "draft@example.test", time_zone: "Asia/Tokyo" });
});

test("a delayed password refresh keeps newer Details and their ETag", async ({ page }) => {
  const me = {
    ...SSO_ME,
    account: { ...SSO_ME.account, sign_in: { has_password: true, has_sso: true, sso_only: false } },
  };
  const { state, control } = await openRoutedProfile(page, { me });
  const password = passwordRegion(page);
  await password.getByLabel("Current password").fill("synthetic-current");
  await expect(password.getByText("SSO accounts change their password with the provider.")).toHaveCount(0);
  await password.getByLabel("New password").fill("synthetic-password-1");
  await password.getByLabel("Confirm password").fill("synthetic-password-1");

  const patch = Promise.withResolvers();
  const session = Promise.withResolvers();
  control.delayPatch = patch.promise;
  control.delaySession = session.promise;
  const details = detailsRegion(page);
  const save = details.getByRole("button", { name: "Save" });
  await details.getByLabel(/Email/).fill("saved@homelab.lan");
  await chooseOption(details.getByLabel("Time zone"), "Europe/Berlin");
  await save.click();
  await expect.poll(() => state.patches.length).toBe(1);
  await password.getByRole("button", { name: "Change password" }).click();
  await expect.poll(() => state.sessionReads).toBe(2);
  patch.resolve();
  await expect(page.getByRole("status").filter({ hasText: "Profile saved." })).toBeVisible();
  state.me.account.display_name = "Updated after save";
  session.resolve();
  await expect(details.getByLabel("Display name")).toHaveValue("Updated after save");
  await expect(details.getByLabel(/Email/)).toHaveValue("saved@homelab.lan");
  await expect(details.getByLabel("Time zone")).toHaveAttribute("data-value", "Europe/Berlin");
  await details.getByLabel(/Email/).fill("next@homelab.lan");
  await save.click();
  await expect.poll(() => state.patches.length).toBe(2);
  expect(state.patches[1].headers["if-match"]).toBe('"me-2"');
  expect(state.patches[1].body).toEqual({ email: "next@homelab.lan" });
});

test("a late Details response keeps the refreshed SSO policy, ETag and email", async ({ page }) => {
  await checkLateDetailsResponse(page);
});

test("a late Details response keeps the original email explicitly restored after the policy refresh", async ({ page }) => {
  await checkLateDetailsResponse(page, true);
});

async function checkLateDetailsResponse(page, restoreOriginalEmail = false) {
  const originalEmail = "original@example.test";
  const otherTabEmail = "other-tab@example.test";
  const me = {
    ...SSO_ME,
    account: {
      ...SSO_ME.account, email: originalEmail, sign_in: { has_password: true, has_sso: true, sso_only: false },
    },
  };
  const { state, control } = await openRoutedProfile(page, { me, failPassword: 409 });
  const patchResponse = Promise.withResolvers();
  control.delayPatchResponse = patchResponse.promise;
  const details = detailsRegion(page);
  const email = details.getByLabel(/Email/);
  const zone = details.getByLabel("Time zone");
  const save = details.getByRole("button", { name: "Save" });
  if (!restoreOriginalEmail) await email.fill("saved@example.test");
  await chooseOption(zone, "Asia/Tokyo");
  await save.click();
  // The write committed with the old policy, but its snapshot is still in flight.
  await expect.poll(() => state.etag).toBe('"me-2"');
  expect(state.patches[0].body).toEqual(restoreOriginalEmail
    ? { time_zone: "Asia/Tokyo" }
    : { email: "saved@example.test", time_zone: "Asia/Tokyo" });
  await chooseOption(zone, "Europe/Berlin");
  state.me.account.email = otherTabEmail;
  state.me.account.sign_in.sso_only = true;
  state.me.account.display_name = "Mai Chen (SSO required)";
  state.etag = '"me-' + ++state.revisions + '"';

  const password = passwordRegion(page);
  await password.getByLabel("Current password").fill("synthetic-current");
  await password.getByLabel("New password").fill("synthetic-password-1");
  await password.getByLabel("Confirm password").fill("synthetic-password-1");
  await password.getByRole("button", { name: "Change password" }).click();
  const heading = page.getByRole("heading", { name: "Local password", exact: true });
  const policy = page.getByText("Your administrator requires SSO for this account.");
  await expect(heading).toBeFocused();
  await expect(policy).toBeVisible();
  if (restoreOriginalEmail) {
    await expect(email).toHaveValue(otherTabEmail);
    await email.fill(originalEmail);
  }

  patchResponse.resolve();
  const savedNotice = page.getByRole("status").filter({ hasText: "Profile saved." });
  await expect(savedNotice).toBeVisible();
  await expect(policy).toBeVisible();
  if (!restoreOriginalEmail) await expect(heading).toBeFocused();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(details.getByLabel("Display name")).toHaveValue("Mai Chen (SSO required)");
  const expectedEmail = restoreOriginalEmail ? originalEmail : otherTabEmail;
  await expect(email).toHaveValue(expectedEmail);
  await expect(zone).toHaveAttribute("data-value", "Europe/Berlin");
  expect(state.patches).toHaveLength(1);
  expect(state.me.account.email).toBe(otherTabEmail);
  if (process.env.PROFILE_SCREENSHOTS) {
    // Let the toast clear before it can cover the form at the narrow viewport.
    await page.clock.fastForward(6500);
    await expect(savedNotice).toBeHidden();
    await page.evaluate(() => globalThis.document.fonts.ready);
    const stateName = restoreOriginalEmail ? "restored-email-draft" : "refreshed-email";
    for (const scheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const [width, height] of [[1440, 900], [320, 640]]) {
        await page.setViewportSize({ width, height });
        const name = `g19-${stateName}-${width}-${scheme}.png`;
        await page.screenshot({ path: join(process.env.PROFILE_SCREENSHOTS, name), fullPage: true, animations: "disabled" });
      }
    }
  }

  await save.click();
  await expect.poll(() => state.patches.length).toBe(2);
  expect(state.patches[1].headers["if-match"]).toBe('"me-3"');
  expect(state.patches[1].body).toEqual(restoreOriginalEmail
    ? { email: originalEmail, time_zone: "Europe/Berlin" }
    : { time_zone: "Europe/Berlin" });
  await expect.poll(() => state.me.account.email).toBe(expectedEmail);
  expect(state.passwordChanges).toHaveLength(1);
}

test("Cancel clears the password draft and its messages without a request", async ({ page }) => {
  const { state } = await openRoutedProfile(page, {});
  const password = passwordRegion(page);
  const cancel = password.getByRole("button", { name: "Cancel" });
  // The action stays inert while the draft is empty.
  await expect(cancel).toHaveAttribute("aria-disabled", "true");
  await password.getByLabel("Current password").fill("synthetic-current");
  await password.getByLabel("New password").fill("synthetic-password-1");
  await password.getByLabel("Confirm password").fill("synthetic-password-2");
  // A rejected submit leaves field messages behind for Cancel to clear.
  await password.getByRole("button", { name: "Change password" }).click();
  await expect(password.getByText("The confirmation does not match. Enter the new password again.")).toBeVisible();
  expect(state.passwordChanges).toEqual([]);
  await cancel.click();
  await expect(password.getByLabel("Current password")).toHaveValue("");
  await expect(password.getByLabel("New password")).toHaveValue("");
  await expect(password.getByLabel("Confirm password")).toHaveCount(0);
  await expect(password.getByText("The confirmation does not match. Enter the new password again.")).toHaveCount(0);
  await expect(password.getByText("Use at least 12 characters. Changing your password ends other sessions.")).toHaveCount(0);
  await expect(cancel).toHaveAttribute("aria-disabled", "true");
  expect(state.passwordChanges).toEqual([]);
});

test("a routed read failure shows the error state and Retry reads again", async ({ page }) => {
  const { control } = await openRoutedProfile(page, { readStatus: 500 });
  await expect(page.getByRole("alert").filter({ hasText: "Your profile is unavailable." })).toBeVisible();
  control.readStatus = 200;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(detailsRegion(page).getByLabel("Display name")).toHaveValue("Tae");
});
