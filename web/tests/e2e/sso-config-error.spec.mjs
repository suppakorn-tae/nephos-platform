// Exercises the A54 SSO configuration error drawer: fixture component states and the routed
// A13 save entry action, including the 412 reload that opens it and every exit path.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { ssoConfigFixture } from "../contract.ts";

// Freeze the browser clock so any relative date stays independent of the CI wall time.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-26T12:00:00Z") });
});

// The PNG state: SSO saved as enabled while the issuer never arrived.
const MISSING_ISSUER = { ...ssoConfigFixture, issuer: null };
// A second dataset proves the drawer follows its inputs instead of hardcoded copy.
const CHANGED = {
  ...ssoConfigFixture,
  issuer: "http://plain.example/oauth2",
  client_id: "lab-id",
  client_secret_set: false,
  button_label: "Continue with Lab ID",
};

let assetsPromise;
function assets() {
  assetsPromise ??= (async () => {
    // The shared shell styles live in the root export; feature styles arrive with the route.
    const root = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
    const route = await readFile(new URL("../../out/admin/sign-in/index.html", import.meta.url), "utf8");
    const links = [...new Set([
      ...(root.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g) ?? []),
      ...(route.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g) ?? []),
    ])];
    expect(links.length, "the dashboard export links its compiled styles").toBeTruthy();
    const bundle = await build({
      entryPoints: [fileURLToPath(new URL("../fixtures/sso-config-error.tsx", import.meta.url))],
      bundle: true,
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      write: false,
      outdir: "/virtual-sso-error-fixture",
    });
    const script = bundle.outputFiles.filter(file => file.path.endsWith(".js")).map(file => file.text).join("");
    const css = bundle.outputFiles.filter(file => file.path.endsWith(".css")).map(file => file.text).join("\n");
    return { styles: links.join(""), script, css };
  })();
  return assetsPromise;
}

async function openFixture(page, fixture) {
  const { styles, script, css } = await assets();
  await page.addInitScript(data => { globalThis.ssoErrorFixture = data; }, fixture);
  await page.route("**/test-sso-error.js", route => route.fulfill({
    contentType: "text/javascript", body: script,
  }));
  await page.route("**/test-sso-error/", route => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">\n" +
      "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n" +
      "<title>SSO configuration error fixture</title>" + styles + "<style>" + css + "</style>\n" +
      "<script defer src=\"/test-sso-error.js\"></script></head><body><div id=\"fixture\"></div></body></html>",
  }));
  await page.goto("/test-sso-error/");
  const trigger = page.getByRole("button", { name: "Open A54" });
  await expect(trigger).toBeVisible();
  return trigger;
}

function drawerControls(page) {
  const dialog = page.getByRole("dialog");
  return {
    dialog,
    headerClose: dialog.locator(".sso-error-close"),
    close: dialog.locator("footer").getByRole("button", { name: "Close", exact: true }),
    edit: dialog.getByRole("button", { name: "Edit SSO settings" }),
  };
}

const eventsOf = page => page.evaluate(() => globalThis.ssoErrorEvents);

test("A54 shows the observed configuration, traps focus and exits without mutating", async ({ page }) => {
  const trigger = await openFixture(page, MISSING_ISSUER);
  await trigger.focus();
  await page.keyboard.press("Enter");

  const { dialog, headerClose, close, edit } = drawerControls(page);
  await expect(dialog.getByRole("heading", { name: "SSO configuration error", level: 2 })).toBeVisible();
  await expect(dialog.getByText("Single sign-on")).toBeVisible();
  await expect(dialog.getByText("Provider", { exact: true })).toBeVisible();
  await expect(dialog.locator('dd[data-strong="true"]')).toHaveText("Homelab SSO");
  await expect(dialog.getByText("Issuer", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Missing", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Client ID", { exact: true })).toBeVisible();
  await expect(dialog.getByText("nephos", { exact: true })).toBeVisible();
  const alert = dialog.getByRole("alert");
  await expect(alert).toContainText("Required settings missing");
  await expect(alert).toContainText(
    "Enter the HTTPS issuer URL and client credentials before enabling SSO. Local sign-in remains available.");
  await expect(headerClose).toBeVisible();
  await expect(close).toBeVisible();
  await expect(edit).toBeVisible();

  // The drawer takes focus on open and keeps it until an explicit exit.
  await expect(dialog).toBeFocused();
  for (const target of [headerClose, close, edit]) {
    await page.keyboard.press("Tab");
    await expect(target).toBeFocused();
    await expect(target).toHaveCSS("outline-style", "solid");
  }
  await page.keyboard.press("Tab");
  await expect(headerClose).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(edit).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(await eventsOf(page)).toEqual([{ event: "close" }]);
});

test("A54 follows changed fixture values and Edit emits its callback", async ({ page }) => {
  const trigger = await openFixture(page, CHANGED);
  await trigger.click();

  const { dialog, edit } = drawerControls(page);
  await expect(dialog.locator('dd[data-strong="true"]')).toHaveText("Lab ID");
  await expect(dialog.getByText("http://plain.example/oauth2", { exact: true })).toBeVisible();
  await expect(dialog.getByText("lab-id", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Missing", { exact: true })).toHaveCount(0);

  await edit.click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(await eventsOf(page)).toEqual([{ event: "edit" }]);
});

test("A54 fits narrow widths in both themes", async ({ page }, testInfo) => {
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 700 });
    const trigger = await openFixture(page, MISSING_ISSUER);
    await trigger.click();
    const { dialog } = drawerControls(page);
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await expect(page.locator("body")).toHaveCSS("background-color",
        theme === "dark" ? "rgb(19, 20, 22)" : "rgb(244, 245, 247)");
      expect(await page.locator("html").evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(width);
      for (const target of await dialog.locator("button:visible").all()) {
        expect((await target.boundingBox()).height).toBeGreaterThanOrEqual(44);
      }
      await page.screenshot({ path: testInfo.outputPath(`a54-${width}-${theme}.png`), fullPage: true });
    }
  }
});

// The routed owner: the first read is valid, the save conflicts and the reload is incomplete.
function ssoErrorRoutes(page, state) {
  return page.route("**/api/v1/admin/sign-in", route => {
    const request = route.request();
    if (request.method() === "PUT") {
      state.writes.push({ headers: request.headers(), body: request.postDataJSON() });
      if (state.conflict) {
        state.conflict = false;
        return route.fulfill({ status: 412, json: { detail: "changed elsewhere" } });
      }
      return route.fulfill({ json: state.saved });
    }
    state.reads += 1;
    return route.fulfill({ json: state.reads === 1 ? state.initial : state.saved });
  });
}

function freshState() {
  return {
    initial: ssoConfigFixture,
    saved: { ...ssoConfigFixture, issuer: null, etag: '"sso-2"' },
    writes: [],
    reads: 0,
    conflict: true,
  };
}

function saveControls(page) {
  return {
    save: page.getByRole("button", { name: "Save", exact: true }),
    issuer: page.getByRole("textbox", { name: "Issuer URL" }),
  };
}

test("A54 mounts from the save entry action after a 412 and never resubmits", async ({ page }, testInfo) => {
  const state = freshState();
  await ssoErrorRoutes(page, state);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/admin/sign-in/");
  const { save, issuer } = saveControls(page);
  await expect(issuer).toHaveValue(ssoConfigFixture.issuer);

  await save.click();
  const { dialog } = drawerControls(page);
  await expect(dialog.getByRole("heading", { name: "SSO configuration error", level: 2 })).toBeVisible();
  await expect(dialog.getByText("Missing", { exact: true })).toBeVisible();
  expect(state.writes).toHaveLength(1);
  expect(state.reads).toBe(2);
  await page.screenshot({ path: testInfo.outputPath("a54-routed-1440-light.png"), fullPage: true });

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(save).toBeFocused();

  // Reload re-reads the configuration and never replays the rejected save.
  await page.reload();
  await expect(issuer).toHaveValue("");
  await expect(dialog).toHaveCount(0);
  expect(state.writes).toHaveLength(1);
  expect(state.reads).toBe(3);
});

test("A54 edit returns to the form focused on the first gap and an explicit save recovers", async ({ page }) => {
  const state = freshState();
  await ssoErrorRoutes(page, state);
  await page.goto("/admin/sign-in/");
  const { save, issuer } = saveControls(page);
  await save.click();
  const { dialog, edit } = drawerControls(page);
  await expect(dialog).toBeVisible();

  await edit.click();
  await expect(dialog).toHaveCount(0);
  await expect(issuer).toBeFocused();
  await expect(issuer).toHaveValue("");
  expect(state.writes).toHaveLength(1);

  await issuer.fill("https://new.example/oauth2");
  await save.click();
  expect(state.writes).toHaveLength(2);
  expect(state.writes[1].headers["if-match"]).toBe('"sso-2"');
  expect(state.writes[1].body).toEqual({
    enabled: true,
    issuer: "https://new.example/oauth2",
    client_id: "nephos",
    button_label: ssoConfigFixture.button_label,
  });
  await expect(page.getByText("Sign-in settings saved.")).toBeVisible();
});

test("A54 header and footer exits return focus to Save without mutating", async ({ page }) => {
  const state = freshState();
  await ssoErrorRoutes(page, state);
  await page.goto("/admin/sign-in/");
  const { save, issuer } = saveControls(page);

  await save.click();
  const { dialog, headerClose, close } = drawerControls(page);
  await expect(dialog).toBeVisible();
  await headerClose.click();
  await expect(dialog).toHaveCount(0);
  await expect(save).toBeFocused();

  // The refreshed draft misses the issuer, so the next save must repair it first.
  state.conflict = true;
  await issuer.fill("https://new.example/oauth2");
  await save.click();
  await expect(dialog).toBeVisible();
  await close.click();
  await expect(dialog).toHaveCount(0);
  await expect(save).toBeFocused();
  expect(state.writes).toHaveLength(2);
});

test("an incomplete saved configuration never mounts A54 on load or reload", async ({ page }) => {
  const state = freshState();
  state.conflict = false;
  state.initial = state.saved;
  await ssoErrorRoutes(page, state);
  await page.goto("/admin/sign-in/");
  const { issuer } = saveControls(page);
  await expect(issuer).toHaveValue("");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(issuer).toHaveValue("");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(state.writes).toEqual([]);
});
