// Exercises the A14 Projects screen in a real browser: fixture component states and the
// routed export against stubbed API reads, including the 412 refresh-then-review flow.
import { chooseOption } from "../choose-option.mjs";
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

const SETTINGS = {
  projects: { allow_project_creation: true, default_max_projects: 5 },
  etag: "settings-1",
};
const QUOTAS = { millivcpu: 16000, ram_mib: 32768, disk_gib: null, public_ip: 5, etag: "quotas-1" };
const PROJECTS = [
  {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b11", name: "ml", created_at: "2026-10-02T09:00:00Z",
    created_by: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", name: "Tae" },
    caps: { millivcpu: 32000, ram_mib: 65536, disk_gib: null, public_ip: null }, uses_defaults: false,
  },
  {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b12", name: "web", created_at: "2026-11-02T09:00:00Z",
    created_by: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", name: "Tae" },
    caps: { millivcpu: null, ram_mib: null, disk_gib: null, public_ip: null }, uses_defaults: true,
  },
  {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b13", name: "lab", created_at: "2026-12-02T09:00:00Z",
    created_by: null,
    caps: { millivcpu: 12000, ram_mib: null, disk_gib: 80, public_ip: null }, uses_defaults: false,
  },
];
const ALTERNATE = [
  {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b14", name: "scratch", created_at: "2026-09-02T09:00:00Z",
    created_by: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", name: "Mai" },
    caps: { millivcpu: null, ram_mib: null, disk_gib: null, public_ip: null }, uses_defaults: false,
  },
];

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
      entryPoints: [fileURLToPath(new URL("../fixtures/projects-admin.tsx", import.meta.url))],
      bundle: true,
      plugins: [stubNextNavigation],
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      write: false,
      outdir: "/virtual-projects-fixture",
    });
    const script = bundle.outputFiles.filter(file => file.path.endsWith(".js")).map(file => file.text).join("");
    const css = bundle.outputFiles.filter(file => file.path.endsWith(".css")).map(file => file.text).join("\n");
    return { styles: links.join(""), script, css };
  })();
  return assetsPromise;
}

async function openProjects(page, fixture) {
  const { styles, script, css } = await assets();
  await page.addInitScript(data => { globalThis.projectsFixture = data; }, fixture);
  await page.route("**/test-projects.js", route => route.fulfill({
    contentType: "text/javascript", body: script,
  }));
  await page.route("**/test-projects/", route => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">\n" +
      "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n" +
      "<title>Projects fixture</title>" + styles + "<style>" + css + "</style>\n" +
      "<script defer src=\"/test-projects.js\"></script></head><body><div id=\"fixture\"></div></body></html>",
  }));
  await page.goto("/test-projects/");
  await expect(page.getByRole("heading", { name: "Projects", exact: true })).toBeVisible();
}

const eventsOf = page => page.evaluate(() => globalThis.projectsEvents);
const setMutation = (page, state) => page.evaluate(state => globalThis.projectsControl.setMutation(state), state);
const setRead = (page, state) => page.evaluate(state => globalThis.projectsControl.setRead(state), state);
const focusedLabel = page => page.evaluate(() => {
  const el = globalThis.document.activeElement;
  return el?.id || el?.getAttribute("aria-label") || el?.innerText || "";
});
const rowOf = (page, name) => page.getByRole("list", { name: "Projects" }).getByRole("listitem")
  .filter({ hasText: name });
// A pending Save swaps its visible label for the pending verb.
const saveButton = page => page.getByRole("button", { name: /^(Save|Saving…)$/ });

// --- Component fixture: the view follows its typed props and emits owner callbacks. ---

test("the screen renders settings, quota defaults and scoped rows from its inputs", async ({ page }) => {
  await openProjects(page, { page: { items: PROJECTS, total_size: 3 }, settings: SETTINGS, quotaDefaults: QUOTAS, isAdmin: true });
  await expect(page.getByRole("heading", { name: /Projects \(3\)/ })).toBeVisible();
  await expect(page.getByText("Every project in homelab, who can create them, and the default caps.")).toBeVisible();
  await expect(page.getByLabel("Anyone can create projects")).toBeChecked();
  await expect(page.getByLabel("Only admins")).not.toBeChecked();
  await expect(page.getByLabel("Default limit per user")).toHaveValue("5");
  await expect(page.getByLabel("vCPU")).toHaveValue("16");
  await expect(page.getByLabel("RAM")).toHaveValue("32");
  await expect(page.getByLabel("Disk")).toHaveValue("");
  await expect(page.getByLabel("Pseudo public IPs")).toHaveValue("5");
  const ml = rowOf(page, "ml");
  await expect(ml).toContainText("vCPU 32, RAM 64 GiB");
  await expect(ml).toContainText("Tae");
  await expect(ml.getByText("—", { exact: true })).toBeVisible();
  await expect(rowOf(page, "web")).toContainText("Defaults");
  await expect(rowOf(page, "lab")).toContainText("vCPU 12, Disk 80 GiB");
  await expect(page.getByRole("status").filter({ hasText: "1–3 of 3" })).toBeVisible();
  await expect(saveButton(page)).toBeEnabled();
  expect(await eventsOf(page)).toEqual([]);
});

test("a different dataset changes every draft value and row", async ({ page }) => {
  await openProjects(page, {
    page: { items: ALTERNATE, total_size: 1 },
    settings: { projects: { allow_project_creation: false, default_max_projects: null } },
    quotaDefaults: { millivcpu: null, ram_mib: null, disk_gib: 512, public_ip: null },
    isAdmin: true,
  });
  await expect(page.getByRole("heading", { name: /Projects \(1\)/ })).toBeVisible();
  await expect(page.getByLabel("Only admins")).toBeChecked();
  await expect(page.getByLabel("Anyone can create projects")).not.toBeChecked();
  await expect(page.getByLabel("Default limit per user")).toHaveValue("");
  await expect(page.getByLabel("vCPU")).toHaveValue("");
  await expect(page.getByLabel("Disk")).toHaveValue("512");
  await expect(rowOf(page, "scratch")).toContainText("No caps");
  await expect(rowOf(page, "scratch")).toContainText("Mai");
});

test("a non-admin loses the collection and every mutation control", async ({ page }) => {
  await openProjects(page, { page: { items: PROJECTS, total_size: 3 }, settings: SETTINGS, quotaDefaults: QUOTAS, isAdmin: false });
  await expect(page.getByRole("alert")).toContainText("Only administrators can manage projects.");
  await expect(saveButton(page)).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Projects" })).toHaveCount(0);
});

test("search narrows the page, distinguishes no-match and clears in place", async ({ page }) => {
  await openProjects(page, { page: { items: PROJECTS, total_size: 3 }, settings: SETTINGS, quotaDefaults: QUOTAS, isAdmin: true });
  const filter = page.getByPlaceholder("Filter projects");
  await filter.fill("ml");
  await expect(page.getByRole("list", { name: "Projects" }).getByRole("listitem")).toHaveCount(1);
  expect(await eventsOf(page)).toEqual([{ event: "filter", value: "ml" }]);
  await filter.fill("zz");
  await expect(page.getByRole("status").filter({ hasText: "No projects match this filter." })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(filter).toHaveValue("");
  await expect(page.getByRole("list", { name: "Projects" }).getByRole("listitem")).toHaveCount(3);
});

test("page size and cursor paging emit their owner callbacks", async ({ page }) => {
  const many = Array.from({ length: 12 }, (_, index) => ({
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a20" + String(index).padStart(2, "0"),
    name: "proj-" + String(index).padStart(2, "0"),
    created_at: "2026-10-02T09:00:00Z",
    created_by: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", name: "Tae" },
    caps: { millivcpu: null, ram_mib: null, disk_gib: null, public_ip: null }, uses_defaults: true,
  }));
  await openProjects(page, { page: { items: many, total_size: 12 }, settings: SETTINGS, quotaDefaults: QUOTAS, isAdmin: true });
  await expect(page.getByRole("status").filter({ hasText: "1–12 of 12 · Page 1" })).toBeVisible();
  await chooseOption(page.getByLabel("Rows per page"), "10");
  await expect(page.getByRole("status").filter({ hasText: "1–10 of 12 · Page 1" })).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("status").filter({ hasText: "11–12 of 12 · Page 2" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next" })).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("button", { name: "Previous" }).click();
  await expect(page.getByRole("status").filter({ hasText: "1–10 of 12 · Page 1" })).toBeVisible();
  expect(await eventsOf(page)).toContainEqual({ event: "next" });
  expect(await eventsOf(page)).toContainEqual({ event: "previous" });
});

test("save validates, focuses the first invalid field and emits the draft", async ({ page }) => {
  await openProjects(page, { page: { items: PROJECTS, total_size: 3 }, settings: SETTINGS, quotaDefaults: QUOTAS, isAdmin: true });
  await page.getByLabel("Default limit per user").fill("abc");
  await saveButton(page).click();
  await expect(page.getByText("Enter a number or leave empty.")).toBeVisible();
  await expect.poll(() => focusedLabel(page)).toBe("projects-default-limit");
  expect(await eventsOf(page)).toEqual([]);
  await page.getByLabel("Default limit per user").fill("8");
  await page.getByLabel("vCPU").fill("2.5");
  await saveButton(page).click();
  expect(await eventsOf(page)).toEqual([{
    event: "save",
    draft: {
      settings: { creation: "anyone", defaultLimit: "8" },
      quotas: { millivcpu: "2.5", ram_mib: "32", disk_gib: "", public_ip: "5" },
    },
  }]);
});

test("pending, failure and review states render their alerts", async ({ page }) => {
  await openProjects(page, { page: { items: PROJECTS, total_size: 3 }, settings: SETTINGS, quotaDefaults: QUOTAS, isAdmin: true });
  await setMutation(page, { pending: { action: "settings" } });
  await expect(saveButton(page)).toHaveAttribute("aria-busy", "true");
  await expect(page.getByRole("status").filter({ hasText: "Saving project settings…" })).toBeVisible();
  await setMutation(page, { pending: { action: "quotas" } });
  await expect(page.getByRole("status").filter({ hasText: "Saving default quotas…" })).toBeVisible();
  const failure = {
    action: "quotas",
    messages: ["Nephos rejected the default quotas."],
    fields: { millivcpu: ["Use 0 or more."] },
  };
  await setMutation(page, { pending: null, failure });
  await expect(page.getByRole("alert").filter({ hasText: "Nephos rejected the default quotas." })).toBeVisible();
  await expect(page.getByLabel("vCPU")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Use 0 or more.")).toBeVisible();
  await setRead(page, { reviewNotice: true });
  const review = page.getByRole("status").filter({ hasText: /changed since you loaded this page/ });
  await expect(review).toBeVisible();
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(review).toBeHidden();
  expect(await eventsOf(page)).toContainEqual({ event: "dismissReview" });
});

for (const scheme of ["light", "dark"]) {
  test(`the screen keeps both themes and the 320px layout usable in ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openProjects(page, { page: { items: PROJECTS, total_size: 3 }, settings: SETTINGS, quotaDefaults: QUOTAS, isAdmin: true });
    const section = page.getByRole("region", { name: "Projects", exact: true });
    await expect(section).toBeVisible();
    const background = await section.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
    expect(background).toBe(scheme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
    await expect(saveButton(page)).toBeVisible();
    await page.getByPlaceholder("Filter projects").fill("ml");
    await expect(rowOf(page, "ml")).toBeVisible();
  });
}

// --- Routed screen: the export mounts the owner layer against stubbed API reads. ---

const sessionFixture = isAdmin => ({
  is_admin: isAdmin,
  expires_at: new Date(Date.now() + 3600e3).toISOString(),
  auth: "session",
  account: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", kind: "local", username: "tae", display_name: "Tae" },
});

// Stubs the whole API surface the A14 owner layer calls and records every write.
async function openRoutedProjects(page, options = {}) {
  const control = { readStatus: 200, failSettings: false };
  const state = {
    settings: options.settings ?? { ...SETTINGS },
    quotas: options.quotas ?? { ...QUOTAS },
    rows: (options.rows ?? PROJECTS).map(row => ({ ...row })),
    settingsPatches: [],
    quotaPatches: [],
  };
  const etags = { settings: "settings-1", quotas: "quotas-1" };
  // The etag travels in the response header only, like the real server.
  const json = value => JSON.stringify({ ...value, etag: undefined });
  // A server-side change under the draft: the next read reports new values and a new tag.
  control.serverSettings = value => {
    state.settings = { ...value };
    etags.settings = "settings-9";
  };
  await page.route("**/api/**", route => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    if (pathname === "/api/v1/auth/session") {
      return control.readStatus === 200
        ? route.fulfill({ contentType: "application/json", body: JSON.stringify(sessionFixture(options.isAdmin ?? true)) })
        : route.fulfill({ status: control.readStatus, contentType: "application/json", body: JSON.stringify({ title: "Down" }) });
    }
    if (pathname === "/api/v1/admin/settings" && request.method() === "GET") {
      return control.readStatus === 200
        ? route.fulfill({ contentType: "application/json", headers: { ETag: etags.settings }, body: json(state.settings) })
        : route.fulfill({ status: control.readStatus, contentType: "application/json", body: JSON.stringify({ title: "Down" }) });
    }
    if (pathname === "/api/v1/admin/settings" && request.method() === "PATCH") {
      const body = JSON.parse(request.postData() ?? "{}");
      state.settingsPatches.push({ body, headers: request.headers() });
      if (control.failSettings) {
        return route.fulfill({
          status: 412, headers: { "Content-Type": "application/problem+json" },
          body: JSON.stringify({ title: "Precondition Failed", status: 412 }),
        });
      }
      etags.settings = "settings-2";
      state.settings = { ...state.settings, projects: { ...state.settings.projects, ...body.projects } };
      return route.fulfill({ contentType: "application/json", headers: { ETag: etags.settings }, body: json(state.settings) });
    }
    if (pathname === "/api/v1/admin/projects" && request.method() === "GET") {
      const query = searchParams.get("q");
      const order = searchParams.get("order_by") === "name desc" ? -1 : 1;
      const rows = state.rows
        .filter(row => !query || row.name.includes(query.toLowerCase()))
        .sort((a, b) => a.name.localeCompare(b.name) * order);
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ items: rows, total_size: rows.length, next_page_token: null }),
      });
    }
    if (pathname === "/api/v1/admin/quota-defaults" && request.method() === "GET") {
      return route.fulfill({ contentType: "application/json", headers: { ETag: etags.quotas }, body: json(state.quotas) });
    }
    if (pathname === "/api/v1/admin/quota-defaults" && request.method() === "PATCH") {
      const body = JSON.parse(request.postData() ?? "{}");
      state.quotaPatches.push({ body, headers: request.headers() });
      etags.quotas = "quotas-2";
      state.quotas = { ...state.quotas, ...body };
      return route.fulfill({ contentType: "application/json", headers: { ETag: etags.quotas }, body: json(state.quotas) });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
  await page.goto("/admin/projects/");
  await expect(page.getByRole("heading", { name: "Projects", exact: true })).toBeVisible();
  return { state, control };
}

test("the routed screen renders its reads and performs no mutation on load", async ({ page }) => {
  const { state } = await openRoutedProjects(page);
  await expect(rowOf(page, "ml")).toBeVisible();
  await expect(rowOf(page, "web")).toContainText("Defaults");
  await expect(page.getByLabel("Default limit per user")).toHaveValue("5");
  await expect(page.getByLabel("vCPU")).toHaveValue("16");
  expect(state.settingsPatches).toEqual([]);
  expect(state.quotaPatches).toEqual([]);
  // The route ships in the static export next to the rest of the MVP 1 pages.
  const html = await readFile(new URL("../../out/admin/projects/index.html", import.meta.url), "utf8");
  expect(html).toContain("route-shell projects-admin-main");
  expect(html).toContain("<h1>Projects</h1>");
});

test("routed search narrows the rows through the owner", async ({ page }) => {
  await openRoutedProjects(page);
  await page.getByPlaceholder("Filter projects").fill("ml");
  await expect(page.getByRole("list", { name: "Projects" }).getByRole("listitem")).toHaveCount(1);
  await expect(rowOf(page, "ml")).toBeVisible();
});

test("save round-trips both writes with their If-Match tags", async ({ page }) => {
  const { state } = await openRoutedProjects(page);
  await page.getByLabel("Only admins").check();
  await page.getByLabel("Default limit per user").fill("8");
  await page.getByLabel("vCPU").fill("24");
  await saveButton(page).click();
  await expect.poll(() => state.settingsPatches.length).toBe(1);
  expect(state.settingsPatches[0].body).toEqual({ projects: { allow_project_creation: false, default_max_projects: 8 } });
  expect(state.settingsPatches[0].headers["if-match"]).toBe("settings-1");
  await expect.poll(() => state.quotaPatches.length).toBe(1);
  expect(state.quotaPatches[0].body).toEqual({ millivcpu: 24000, ram_mib: 32768, disk_gib: null, public_ip: 5 });
  expect(state.quotaPatches[0].headers["if-match"]).toBe("quotas-1");
  await expect(page.getByRole("status").filter({ hasText: "Project settings saved." })).toBeVisible();
  // The refreshed reads replace the draft with the committed values.
  await expect(page.getByLabel("Only admins")).toBeChecked();
  await expect(page.getByLabel("Default limit per user")).toHaveValue("8");
  await expect(page.getByLabel("vCPU")).toHaveValue("24");
});

test("a 412 refreshes both reads and asks for review before retrying", async ({ page }) => {
  const { state, control } = await openRoutedProjects(page);
  // Another admin wrote since this draft loaded: the next read reports their values.
  control.serverSettings({ projects: { allow_project_creation: false, default_max_projects: 7 } });
  control.failSettings = true;
  await page.getByLabel("Default limit per user").fill("9");
  await saveButton(page).click();
  await expect(page.getByRole("status").filter({ hasText: /changed since you loaded this page/ })).toBeVisible();
  expect(state.settingsPatches).toHaveLength(1);
  expect(state.quotaPatches).toEqual([]);
  // The refreshed values replace the draft for review: admins-only, limit 7.
  await expect(page.getByLabel("Only admins")).toBeChecked();
  await expect(page.getByLabel("Default limit per user")).toHaveValue("7");
  control.failSettings = false;
  await page.getByLabel("Default limit per user").fill("9");
  await saveButton(page).click();
  await expect.poll(() => state.settingsPatches.length).toBe(2);
  expect(state.settingsPatches[1].headers["if-match"]).toBe("settings-9");
  await expect.poll(() => state.quotaPatches.length).toBe(1);
  await expect(page.getByRole("status").filter({ hasText: /changed since you loaded this page/ })).toBeHidden();
});

test("a routed non-admin session loses the collection and every mutation control", async ({ page }) => {
  await openRoutedProjects(page, { isAdmin: false });
  await expect(page.getByRole("alert").filter({ hasText: "Only administrators can manage projects." })).toBeVisible();
  await expect(saveButton(page)).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Projects" })).toHaveCount(0);
});

test("a routed read failure shows the error state and Retry reads again", async ({ page }) => {
  const { control } = await openRoutedProjects(page);
  control.readStatus = 500;
  await page.reload();
  await expect(page.getByRole("alert").filter({ hasText: "The project directory is unavailable." })).toBeVisible();
  control.readStatus = 200;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("heading", { name: "Projects (3)" })).toBeVisible();
});
