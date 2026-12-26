// Exercises the A55 default quotas screen in a real browser: fixture component states and the
// routed export against stubbed API reads, including the 412 refresh-then-review flow.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

// Freeze the browser clock so any relative reading does not depend on when CI runs.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-26T12:00:00Z") });
});

const QUOTAS = { millivcpu: 16000, ram_mib: 32768, disk_gib: null, public_ip: 5, etag: "quotas-1" };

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
      entryPoints: [fileURLToPath(new URL("../fixtures/quota-defaults.tsx", import.meta.url))],
      bundle: true,
      plugins: [stubNextNavigation],
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      write: false,
      outdir: "/virtual-quota-defaults-fixture",
    });
    const script = bundle.outputFiles.filter(file => file.path.endsWith(".js")).map(file => file.text).join("");
    const css = bundle.outputFiles.filter(file => file.path.endsWith(".css")).map(file => file.text).join("\n");
    return { styles: links.join(""), script, css };
  })();
  return assetsPromise;
}

async function openQuotaDefaults(page, fixture) {
  const { styles, script, css } = await assets();
  await page.addInitScript(data => { globalThis.quotaDefaultsFixture = data; }, fixture);
  await page.route("**/test-quota-defaults.js", route => route.fulfill({
    contentType: "text/javascript", body: script,
  }));
  await page.route("**/test-quota-defaults/", route => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">\n" +
      "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n" +
      "<title>Quota defaults fixture</title>" + styles + "<style>" + css + "</style>\n" +
      "<script defer src=\"/test-quota-defaults.js\"></script></head><body><div id=\"fixture\"></div></body></html>",
  }));
  await page.goto("/test-quota-defaults/");
  await expect(page.getByRole("heading", { name: "Default quotas", exact: true })).toBeVisible();
}

const eventsOf = page => page.evaluate(() => globalThis.quotaDefaultsEvents);
const setMutation = (page, state) => page.evaluate(state => globalThis.quotaDefaultsControl.setMutation(state), state);
const setRead = (page, state) => page.evaluate(state => globalThis.quotaDefaultsControl.setRead(state), state);
const focusedLabel = page => page.evaluate(() => {
  const el = globalThis.document.activeElement;
  return el?.id || el?.getAttribute("aria-label") || el?.innerText || "";
});
const saveDefaults = page => page.getByRole("button", { name: /^(Save defaults|Saving…)$/ });

// --- Component fixture: the view follows its typed props and emits owner callbacks. ---

test("the form renders caps, semantics and hints from its inputs in both themes", async ({ page }) => {
  await openQuotaDefaults(page, { quotaDefaults: QUOTAS, isAdmin: true });
  await expect(page.getByText("Empty: no cap. 0: none.")).toBeVisible();
  await expect(page.getByText("These are initial caps for new projects. An empty value means unlimited. Zero allows none.")).toBeVisible();
  await expect(page.getByLabel("vCPU")).toHaveValue("16");
  await expect(page.getByLabel("RAM (GiB)")).toHaveValue("32");
  await expect(page.getByLabel("Disk (GiB)")).toHaveValue("");
  await expect(page.getByLabel("Pseudo public IPs")).toHaveValue("5");
  await expect(page.getByText("up to 3 decimal places")).toBeVisible();
  const panel = page.locator(".quota-defaults-panel");
  await page.evaluate(() => { globalThis.document.documentElement.dataset.theme = "light"; });
  const light = await panel.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
  await page.evaluate(() => { globalThis.document.documentElement.dataset.theme = "dark"; });
  const dark = await panel.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
  expect(light, "the panel paints a theme surface").not.toBe(dark);
  expect(light).not.toBe("rgba(0, 0, 0, 0)");
});

test("the narrow layout keeps every field and action reachable at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await openQuotaDefaults(page, { quotaDefaults: QUOTAS, isAdmin: true });
  for (const label of ["vCPU", "RAM (GiB)", "Disk (GiB)", "Pseudo public IPs"]) {
    await expect(page.getByLabel(label)).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
  await expect(saveDefaults(page)).toBeVisible();
  const overflow = await page.evaluate(() =>
    globalThis.document.documentElement.scrollWidth <= globalThis.document.documentElement.clientWidth + 1);
  expect(overflow, "the 320px layout does not scroll sideways").toBeTruthy();
});

test("invalid caps block the save, attach to the field and take focus", async ({ page }) => {
  await openQuotaDefaults(page, { quotaDefaults: QUOTAS, isAdmin: true });
  await page.getByLabel("vCPU").fill("16.1234");
  await page.getByLabel("Pseudo public IPs").fill("-1");
  // Blur first: the blur-time messages settle the layout before the save click lands.
  await page.getByLabel("Pseudo public IPs").blur();
  await saveDefaults(page).click();
  await expect(page.getByText("Enter a number with up to 3 decimal places, or leave empty.")).toBeVisible();
  await expect(page.getByText("Enter a whole number or leave empty.")).toBeVisible();
  expect(await focusedLabel(page)).toBe("quota-defaults-millivcpu");
  expect(await eventsOf(page)).toEqual([]);
});

test("cancel discards the draft and returns focus to the first cap field", async ({ page }) => {
  await openQuotaDefaults(page, { quotaDefaults: QUOTAS, isAdmin: true });
  await page.getByLabel("vCPU").fill("24");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByLabel("vCPU")).toHaveValue("16");
  expect(await focusedLabel(page)).toBe("quota-defaults-millivcpu");
  expect(await eventsOf(page)).toEqual([]);
});

test("the fixture follows read, review, pending and failure states", async ({ page }) => {
  await openQuotaDefaults(page, { quotaDefaults: QUOTAS, isAdmin: true });
  await setRead(page, { reviewNotice: true });
  await expect(page.getByRole("status").filter({ hasText: /changed since you loaded this page/ })).toBeVisible();
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(page.getByRole("status").filter({ hasText: /changed since you loaded this page/ })).toBeHidden();
  expect(await eventsOf(page)).toEqual([{ event: "dismissReview" }]);
  await setMutation(page, { pending: true });
  // The pending verb swaps in beside the hidden label while the request is in flight.
  await expect(saveDefaults(page)).toContainText("Saving…");
  await expect(saveDefaults(page)).toHaveAttribute("aria-busy", "true");
  await setMutation(page, { pending: false, failure: { messages: ["Nephos rejected the default quotas."] } });
  await expect(page.getByRole("alert").filter({ hasText: "Nephos rejected the default quotas." })).toBeVisible();
  await setRead(page, { loading: true });
  await expect(page.getByRole("status").filter({ hasText: "Loading default quotas…" })).toBeVisible();
  await setRead(page, { loading: false, failure: { title: "The default quotas are unavailable.", instruction: "Retry shortly." } });
  await expect(page.getByRole("alert").filter({ hasText: "The default quotas are unavailable." })).toBeVisible();
  await page.getByRole("button", { name: "Retry" }).click();
  expect(await eventsOf(page)).toContainEqual({ event: "refresh" });
});

test("a non-admin fixture loses the form and every mutation control", async ({ page }) => {
  await openQuotaDefaults(page, { quotaDefaults: QUOTAS, isAdmin: false });
  await expect(page.getByRole("alert").filter({ hasText: "Only administrators can change default quotas." })).toBeVisible();
  await expect(page.getByLabel("vCPU")).toHaveCount(0);
  await expect(saveDefaults(page)).toHaveCount(0);
});

// --- Routed screen: the export mounts the owner layer against stubbed API reads. ---

const sessionFixture = isAdmin => ({
  is_admin: isAdmin,
  expires_at: new Date(Date.now() + 3600e3).toISOString(),
  auth: "session",
  account: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", kind: "local", username: "tae", display_name: "Tae" },
});

// Stubs the API surface the A55 owner layer calls and records every write.
async function openRoutedQuotas(page, options = {}) {
  const control = { readStatus: 200, failQuotas: false };
  const state = {
    quotas: options.quotas ?? { ...QUOTAS },
    quotaPatches: [],
  };
  let etag = "quotas-1";
  // The etag travels in the response header only, like the real server.
  const json = value => JSON.stringify({ ...value, etag: undefined });
  // A server-side change under the draft: the next read reports new values and a new tag.
  control.serverQuotas = value => {
    state.quotas = { ...value };
    etag = "quotas-9";
  };
  await page.route("**/api/**", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname === "/api/v1/auth/session") {
      return control.readStatus === 200
        ? route.fulfill({ contentType: "application/json", body: JSON.stringify(sessionFixture(options.isAdmin ?? true)) })
        : route.fulfill({ status: control.readStatus, contentType: "application/json", body: JSON.stringify({ title: "Down" }) });
    }
    if (pathname === "/api/v1/admin/quota-defaults" && request.method() === "GET") {
      return control.readStatus === 200
        ? route.fulfill({ contentType: "application/json", headers: { ETag: etag }, body: json(state.quotas) })
        : route.fulfill({ status: control.readStatus, contentType: "application/json", body: JSON.stringify({ title: "Down" }) });
    }
    if (pathname === "/api/v1/admin/quota-defaults" && request.method() === "PATCH") {
      const body = JSON.parse(request.postData() ?? "{}");
      state.quotaPatches.push({ body, headers: request.headers() });
      if (control.failQuotas) {
        return route.fulfill({
          status: 412, headers: { "Content-Type": "application/problem+json" },
          body: JSON.stringify({ title: "Precondition Failed", status: 412 }),
        });
      }
      etag = "quotas-2";
      state.quotas = { ...state.quotas, ...body };
      return route.fulfill({ contentType: "application/json", headers: { ETag: etag }, body: json(state.quotas) });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
  await page.goto("/admin/quota-defaults/");
  await expect(page.getByRole("heading", { name: "Default quotas", exact: true })).toBeVisible();
  return { state, control };
}

test("the routed screen renders its read and performs no mutation on load", async ({ page }) => {
  const { state } = await openRoutedQuotas(page);
  await expect(page.getByLabel("vCPU")).toHaveValue("16");
  await expect(page.getByLabel("RAM (GiB)")).toHaveValue("32");
  await expect(page.getByLabel("Disk (GiB)")).toHaveValue("");
  await expect(page.getByLabel("Pseudo public IPs")).toHaveValue("5");
  expect(state.quotaPatches).toEqual([]);
  // The route ships in the static export next to the rest of the MVP 1 pages.
  const html = await readFile(new URL("../../out/admin/quota-defaults/index.html", import.meta.url), "utf8");
  expect(html).toContain("quota-defaults-main");
  expect(html).toContain("<h1>Default quotas</h1>");
});

test("save round-trips the caps with their If-Match tag and display units", async ({ page }) => {
  const { state } = await openRoutedQuotas(page);
  await page.getByLabel("vCPU").fill("24");
  await page.getByLabel("RAM (GiB)").fill("64");
  await page.getByLabel("Disk (GiB)").fill("500");
  await saveDefaults(page).click();
  await expect.poll(() => state.quotaPatches.length).toBe(1);
  expect(state.quotaPatches[0].body).toEqual({ millivcpu: 24000, ram_mib: 65536, disk_gib: 500, public_ip: 5 });
  expect(state.quotaPatches[0].headers["if-match"]).toBe("quotas-1");
  await expect(page.getByRole("status").filter({ hasText: "Default quotas saved." })).toBeVisible();
  // The refreshed read replaces the draft with the committed values.
  await expect(page.getByLabel("vCPU")).toHaveValue("24");
  await expect(page.getByLabel("Disk (GiB)")).toHaveValue("500");
});

test("an empty cap sends null and a zero cap sends zero", async ({ page }) => {
  const { state } = await openRoutedQuotas(page);
  await page.getByLabel("vCPU").fill("");
  await page.getByLabel("Pseudo public IPs").fill("0");
  await saveDefaults(page).click();
  await expect.poll(() => state.quotaPatches.length).toBe(1);
  expect(state.quotaPatches[0].body).toEqual({ millivcpu: null, ram_mib: 32768, disk_gib: null, public_ip: 0 });
});

test("a 412 refreshes the read and asks for review before retrying", async ({ page }) => {
  const { state, control } = await openRoutedQuotas(page);
  // Another admin wrote since this draft loaded: the next read reports their values.
  control.serverQuotas({ millivcpu: 32000, ram_mib: 65536, disk_gib: null, public_ip: 2 });
  control.failQuotas = true;
  await page.getByLabel("vCPU").fill("48");
  await saveDefaults(page).click();
  await expect(page.getByRole("status").filter({ hasText: /changed since you loaded this page/ })).toBeVisible();
  expect(state.quotaPatches).toHaveLength(1);
  // The refreshed values replace the draft for review.
  await expect(page.getByLabel("vCPU")).toHaveValue("32");
  await expect(page.getByLabel("Pseudo public IPs")).toHaveValue("2");
  control.failQuotas = false;
  await page.getByLabel("vCPU").fill("48");
  await saveDefaults(page).click();
  await expect.poll(() => state.quotaPatches.length).toBe(2);
  expect(state.quotaPatches[1].headers["if-match"]).toBe("quotas-9");
  await expect(page.getByRole("status").filter({ hasText: /changed since you loaded this page/ })).toBeHidden();
});

test("a routed non-admin session loses the form and every mutation control", async ({ page }) => {
  await openRoutedQuotas(page, { isAdmin: false });
  await expect(page.getByRole("alert").filter({ hasText: "Only administrators can change default quotas." })).toBeVisible();
  await expect(page.getByLabel("vCPU")).toHaveCount(0);
  await expect(saveDefaults(page)).toHaveCount(0);
});

test("a routed read failure shows the error state and Retry reads again", async ({ page }) => {
  const { control } = await openRoutedQuotas(page);
  control.readStatus = 500;
  await page.reload();
  await expect(page.getByRole("alert").filter({ hasText: "The default quotas are unavailable." })).toBeVisible();
  control.readStatus = 200;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByLabel("vCPU")).toHaveValue("16");
});
