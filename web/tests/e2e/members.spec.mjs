// Exercises the O10 Members screen in a real browser with the exported dashboard styles.
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

// Freeze the browser clock so relative "Now/Today/Yesterday" labels do not depend on when CI runs.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-26T12:00:00Z") });
});

const PROJECT = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const EVIDENCE = "/tmp/dex-forge/evidence/U06-O10";

const MEMBERS = [
  {
    account: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", kind: "local", username: "tae", display_name: "Tae" },
    role: "owner", added_at: "2026-10-02T09:00:00Z", last_active_at: "2026-12-26T11:58:00Z",
  },
  {
    account: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", kind: "sso", username: "mai@homelab", display_name: "Mai" },
    role: "member", added_at: "2026-10-03T09:00:00Z", last_active_at: "2026-12-26T08:00:00Z",
  },
  {
    account: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b03", kind: "local", username: "pim", display_name: "Pim" },
    role: "member", added_at: "2026-10-10T09:00:00Z", last_active_at: "2026-12-25T09:00:00Z",
  },
  {
    account: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b04", kind: "sso", username: "nok@homelab", display_name: "Nok" },
    role: "viewer", added_at: "2026-11-01T09:00:00Z", last_active_at: "2026-12-23T09:00:00Z",
  },
];
const ALTERNATE = [
  {
    account: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b05", kind: "iam", username: "nok@homelab", display_name: "Nok" },
    role: "viewer", added_at: "2026-09-02T09:00:00Z", last_active_at: null,
  },
  {
    account: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b06", kind: "sso", username: "orchid", display_name: "Orchid" },
    role: "owner", added_at: "2026-08-02T09:00:00Z", last_active_at: "2026-12-20T09:00:00Z",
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
      entryPoints: [fileURLToPath(new URL("../fixtures/members.tsx", import.meta.url))],
      bundle: true,
      plugins: [stubNextNavigation],
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      write: false,
      outdir: "/virtual-members-fixture",
    });
    const script = bundle.outputFiles.filter(file => file.path.endsWith(".js")).map(file => file.text).join("");
    const css = bundle.outputFiles.filter(file => file.path.endsWith(".css")).map(file => file.text).join("\n");
    return { styles: links.join(""), script, css };
  })();
  return assetsPromise;
}

async function openMembers(page, fixture) {
  const { styles, script, css } = await assets();
  await page.addInitScript(data => { globalThis.membersFixture = data; }, fixture);
  await page.route("**/test-members.js", route => route.fulfill({
    contentType: "text/javascript", body: script,
  }));
  await page.route("**/test-members/", route => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">\n" +
      "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n" +
      "<title>Members fixture</title>" + styles + "<style>" + css + "</style>\n" +
      "<script defer src=\"/test-members.js\"></script></head><body><div id=\"fixture\"></div></body></html>",
  }));
  await page.goto("/test-members/");
  await expect(page.getByRole("heading", { name: "Members", exact: true })).toBeVisible();
}

const eventsOf = page => page.evaluate(() => globalThis.membersEvents);
const setRead = (page, state) => page.evaluate(state => globalThis.membersControl.setRead(state), state);
const focusedLabel = page => page.evaluate(() => {
  const el = globalThis.document.activeElement;
  return el?.id || el?.getAttribute("aria-label") || el?.innerText || "";
});
const rowOf = (page, name) => page.getByRole("list", { name: "Members" }).getByRole("listitem")
  .filter({ hasText: name });

test("the directory renders rows, roles and relative activity from its inputs", async ({ page }) => {
  await openMembers(page, { members: MEMBERS, projectName: "ml" });
  await expect(page.getByRole("heading", { name: /Members \(4\)/ })).toBeVisible();
  await expect(page.getByText("People in ml and their roles. Only owners add people or change roles.")).toBeVisible();
  const tae = rowOf(page, "Tae");
  await expect(tae.getByText("tae", { exact: true })).toBeVisible();
  await expect(tae.getByText("Local")).toBeVisible();
  await expect(tae.getByText("Owner")).toBeVisible();
  await expect(tae.getByText("2 Oct 2026")).toBeVisible();
  await expect(tae.getByText("Now")).toBeVisible();
  await expect(rowOf(page, "Mai").getByText("SSO")).toBeVisible();
  await expect(rowOf(page, "Mai").getByText("Today")).toBeVisible();
  await expect(rowOf(page, "Pim").getByText("Yesterday")).toBeVisible();
  await expect(rowOf(page, "Nok").getByText("Viewer")).toBeVisible();
  await expect(rowOf(page, "Nok").getByText("3 days ago")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "1–4 of 4" })).toBeVisible();
  // The role legend and the SSO note are part of the screen copy.
  await expect(page.getByText("Everything a member can do, plus people, roles, quotas and deleting ml.")).toBeVisible();
  await expect(page.getByText("SSO users get their role here too. Nephos never reads roles from SSO groups.")).toBeVisible();
  // O11 owns addMember; the entry stays visible but unavailable on this read-only screen.
  await expect(page.getByRole("button", { name: /Add member/ })).toHaveAttribute("aria-disabled", "true");
  expect(await eventsOf(page)).toEqual([]);
});

test("a different dataset changes every row, role and activity label", async ({ page }) => {
  await openMembers(page, { members: ALTERNATE, projectName: "scratch" });
  await expect(page.getByRole("heading", { name: /Members \(2\)/ })).toBeVisible();
  const nok = rowOf(page, "Nok");
  await expect(nok.getByText("IAM")).toBeVisible();
  await expect(nok.getByText("Viewer")).toBeVisible();
  await expect(nok.getByText("Never")).toBeVisible();
  await expect(rowOf(page, "Orchid").getByText("Owner")).toBeVisible();
  await expect(page.getByText("Sees everything in scratch and changes nothing.")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "1–2 of 2" })).toBeVisible();
});

test("search narrows the page, distinguishes no-match and clears in place", async ({ page }) => {
  await openMembers(page, { members: MEMBERS, projectName: "ml" });
  const filter = page.getByPlaceholder("Filter members");
  await filter.fill("mai");
  await expect(page.getByRole("list", { name: "Members" }).getByRole("listitem")).toHaveCount(1);
  await expect(rowOf(page, "Mai")).toBeVisible();
  expect(await eventsOf(page)).toEqual([{ event: "filter", value: "mai" }]);
  await filter.fill("zz");
  await expect(page.getByRole("status").filter({ hasText: "No members match this filter." })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(filter).toHaveValue("");
  await expect(page.getByRole("list", { name: "Members" }).getByRole("listitem")).toHaveCount(4);
});

test("the role filter, sort, page size and paging all emit their owner callbacks", async ({ page }) => {
  await openMembers(page, { members: MEMBERS, projectName: "ml" });
  await page.getByLabel("Role", { exact: true }).selectOption("viewer");
  await expect(page.getByRole("list", { name: "Members" }).getByRole("listitem")).toHaveCount(1);
  await expect(rowOf(page, "Nok")).toBeVisible();
  expect(await eventsOf(page)).toContainEqual({ event: "role", role: "viewer" });
  await page.getByLabel("Role", { exact: true }).selectOption("all");
  await page.getByRole("button", { name: "Sort by name, ascending" }).click();
  expect(await eventsOf(page)).toContainEqual({ event: "sort", sort: "name-desc" });
  await expect(page.getByRole("button", { name: "Sort by name, descending" })).toBeVisible();
});

test("page size and cursor paging emit their owner callbacks", async ({ page }) => {
  const many = Array.from({ length: 12 }, (_, index) => ({
    account: {
      id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a20" + String(index).padStart(2, "0"),
      kind: "local", username: "user-" + index, display_name: "User " + String(index).padStart(2, "0"),
    },
    role: "viewer", added_at: "2026-10-02T09:00:00Z", last_active_at: null,
  }));
  await openMembers(page, { members: many, projectName: "ml" });
  await expect(page.getByRole("status").filter({ hasText: "1–12 of 12 · Page 1" })).toBeVisible();
  await page.getByLabel("Rows per page").selectOption("10");
  await expect(page.getByRole("status").filter({ hasText: "1–10 of 12 · Page 1" })).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("status").filter({ hasText: "11–12 of 12 · Page 2" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Members" }).getByRole("listitem")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Next" })).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("button", { name: "Previous" }).click();
  await expect(page.getByRole("status").filter({ hasText: "1–10 of 12 · Page 1" })).toBeVisible();
  expect(await eventsOf(page)).toContainEqual({ event: "next" });
  expect(await eventsOf(page)).toContainEqual({ event: "previous" });
});

test("keyboard walks the controls and keeps a visible focus ring", async ({ page }) => {
  await openMembers(page, { members: MEMBERS, projectName: "ml" });
  const add = page.getByRole("button", { name: /Add member/ });
  await add.focus();
  await expect(add).toHaveCSS("outline-style", "solid");
  // One DOM order across widths: the unavailable entry, the filters, the sort, then paging.
  const order = ["members-filter", "members-role", "Sort by name, ascending", "members-page-size", "Previous", "Next"];
  for (const stop of order) {
    await page.keyboard.press("Tab");
    await expect.poll(() => focusedLabel(page)).toBe(stop);
  }
});

test("loading and failed reads stay visible and Retry emits a refresh", async ({ page }) => {
  await openMembers(page, { members: MEMBERS, projectName: "ml" });
  await setRead(page, { loading: true });
  await expect(page.locator(".read-skeleton")).toBeVisible();
  await expect(page.locator(".read-skeleton").getByText("Loading members…")).toBeVisible();
  await setRead(page, {
    loading: false,
    failure: { title: "Couldn’t load members.", instruction: "Retry shortly.", requestId: "req-42" },
  });
  await expect(page.getByRole("alert")).toContainText("Couldn’t load members.");
  await expect(page.getByText("req-42")).toBeVisible();
  await page.getByRole("button", { name: "Retry" }).click();
  expect(await eventsOf(page)).toEqual([{ event: "refresh" }]);
});

test("reloading never runs a mutation and the screen starts closed", async ({ page }) => {
  const apiRequests = [];
  page.on("request", request => { if (request.url().includes("/api/")) apiRequests.push(request.url()); });
  await openMembers(page, { members: MEMBERS, projectName: "ml" });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Members", exact: true })).toBeVisible();
  expect(await eventsOf(page)).toEqual([]);
  expect(apiRequests).toEqual([]);
});

for (const scheme of ["light", "dark"]) {
  test(`the screen renders in the ${scheme} theme without overflow`, async ({ page }) => {
    mkdirSync(EVIDENCE, { recursive: true });
    await page.emulateMedia({ colorScheme: scheme });
    await openMembers(page, { members: MEMBERS, projectName: "ml" });
    const section = page.getByRole("region", { name: "Members" });
    await expect(section).toBeVisible();
    const background = await section.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
    expect(background).toBe(scheme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
    const legendCards = () => page.locator(".members-legend-card").evaluateAll(nodes =>
      nodes.map(node => node.getBoundingClientRect().toJSON()));
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(() => page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(1440);
    // At 1440 the legend keeps its three-column row and the row labels stay hidden.
    const wide = await legendCards();
    expect(wide[1].x).toBeGreaterThan(wide[0].x + wide[0].width - 1);
    await expect(rowOf(page, "Tae").getByText("Added", { exact: true })).toBeHidden();
    await page.screenshot({ path: EVIDENCE + "/O10-" + scheme + "-1440.png", fullPage: true });
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
    // At 320 the legend stacks full width and every stacked cell keeps its label.
    const narrow = await legendCards();
    expect(narrow[1].y).toBeGreaterThan(narrow[0].y + narrow[0].height - 1);
    expect(narrow[0].width).toBeGreaterThan(250);
    await expect(rowOf(page, "Tae").getByText("Added", { exact: true })).toBeVisible();
    await page.screenshot({ path: EVIDENCE + "/O10-" + scheme + "-320.png", fullPage: true });
  });
}

// --- Routed screen: the export mounts the owner layer against stubbed API reads. ---

const summaryFixture = name => ({
  project: { id: PROJECT, name, created_at: "2026-10-02T09:00:00Z", my_role: "viewer" },
  counts: {},
  quotas: { project_id: PROJECT, lines: [] },
});

// Stubs the reads the O10 owner layer calls and records every query and mutation.
async function openRoutedMembers(page, { rows, readStatus = 200, projectName = "ml" } = {}) {
  const control = { readStatus };
  const state = { rows: rows.map(row => ({ ...row })), queries: [], writes: [], reads: 0 };
  await page.route("**/api/**", route => {
    const request = route.request();
    const url = new URL(request.url());
    const { pathname } = url;
    if (request.method() !== "GET") {
      state.writes.push({ method: request.method(), pathname });
      return route.fulfill({ status: 405, contentType: "application/json", body: "{}" });
    }
    if (pathname === `/api/v1/projects/${PROJECT}/members`) {
      state.reads++;
      state.queries.push(url.searchParams);
      if (control.readStatus !== 200) {
        return route.fulfill({ status: control.readStatus, contentType: "application/json", body: "{}" });
      }
      const role = url.searchParams.get("role");
      const order = url.searchParams.get("order_by") === "name desc" ? -1 : 1;
      const sorted = state.rows
        .filter(member => !role || role === "all" || member.role === role)
        .sort((a, b) => order * a.account.display_name.localeCompare(b.account.display_name));
      const size = Number(url.searchParams.get("page_size") ?? 25);
      const start = Number(url.searchParams.get("page_token") ?? 0);
      const items = sorted.slice(start, start + size);
      const next = start + size < sorted.length ? String(start + size) : null;
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ items, total_size: sorted.length, next_page_token: next }),
      });
    }
    if (pathname === `/api/v1/projects/${PROJECT}/summary`) {
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(summaryFixture(projectName)) });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
  await page.goto("/project/members/?project=" + PROJECT);
  // The panel heading also reads "Members" while loading; the page title is level 1.
  await expect(page.getByRole("heading", { name: "Members", exact: true, level: 1 })).toBeVisible();
  return { state, control };
}

test("the routed screen renders the directory from stubbed reads and never mutates on reload", async ({ page }) => {
  const { state } = await openRoutedMembers(page, { rows: MEMBERS });
  await expect(page.getByRole("heading", { name: /Members \(4\)/ })).toBeVisible();
  await expect(page.getByText("People in ml and their roles. Only owners add people or change roles.")).toBeVisible();
  await expect(rowOf(page, "Tae").getByText("Owner")).toBeVisible();
  await expect(rowOf(page, "Nok").getByText("3 days ago")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "1–4 of 4 · Page 1" })).toBeVisible();
  expect(state.writes).toEqual([]);
  await page.reload();
  await expect(page.getByRole("heading", { name: /Members \(4\)/ })).toBeVisible();
  expect(state.writes).toEqual([]);
  // The route ships in the static export next to the rest of the MVP 1 pages. The shell
  // hydrates client-side because the project scope arrives in the query, as G17 does.
  const html = await readFile(new URL("../../out/project/members/index.html", import.meta.url), "utf8");
  expect(html).toMatch(/<link\b[^>]*\brel="stylesheet"/);
});

test("the routed role filter rides the query and cursor paging follows the token", async ({ page }) => {
  const many = Array.from({ length: 12 }, (_, index) => ({
    account: {
      id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a20" + String(index).padStart(2, "0"),
      kind: "local", username: "user-" + index, display_name: "User " + String(index).padStart(2, "0"),
    },
    role: index % 2 ? "viewer" : "owner", added_at: "2026-10-02T09:00:00Z", last_active_at: null,
  }));
  const { state } = await openRoutedMembers(page, { rows: many });
  await page.getByLabel("Role", { exact: true }).selectOption("viewer");
  await expect.poll(() => state.queries.at(-1)?.get("role")).toBe("viewer");
  await expect(page.getByRole("list", { name: "Members" }).getByRole("listitem")).toHaveCount(6);
  await page.getByLabel("Role", { exact: true }).selectOption("all");
  await page.getByLabel("Rows per page").selectOption("10");
  await expect(page.getByRole("status").filter({ hasText: "1–10 of 12 · Page 1" })).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect.poll(() => state.queries.at(-1)?.get("page_token")).toBe("10");
  await expect(page.getByRole("status").filter({ hasText: "11–12 of 12 · Page 2" })).toBeVisible();
  expect(state.writes).toEqual([]);
});

test("a routed read failure shows the error state and Retry reads again", async ({ page }) => {
  const { state, control } = await openRoutedMembers(page, { rows: [], readStatus: 500 });
  await expect(page.getByRole("alert").filter({ hasText: "The member list is unavailable." })).toBeVisible();
  control.readStatus = 200;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("heading", { name: "Members (0)" })).toBeVisible();
  expect(state.writes).toEqual([]);
});

test("a missing project scope stays explicit and reads nothing", async ({ page }) => {
  const queries = [];
  const writes = [];
  await page.route("**/api/**", route => {
    const request = route.request();
    if (request.method() === "GET") queries.push(new URL(request.url()).pathname);
    else writes.push(request.method());
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
  await page.goto("/project/members/");
  await expect(page.getByRole("status").filter({ hasText: "Select a project to open its members." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Projects" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Members" })).toHaveCount(0);
  expect(queries).toEqual([]);
  expect(writes).toEqual([]);
});
