// Exercises the member directory and O12 actions using the exported dashboard in Chromium.
import { chooseOption } from "../choose-option.mjs";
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
const EVIDENCE = "/tmp/dex-forge/runs/U06-O12/retry1";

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
  await chooseOption(page.getByLabel("Role", { exact: true }), "viewer");
  await expect(page.getByRole("list", { name: "Members" }).getByRole("listitem")).toHaveCount(1);
  await expect(rowOf(page, "Nok")).toBeVisible();
  expect(await eventsOf(page)).toContainEqual({ event: "role", role: "viewer" });
  await chooseOption(page.getByLabel("Role", { exact: true }), "all");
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
  await chooseOption(page.getByLabel("Rows per page"), "10");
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
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
    // At 320 the legend stacks full width and every stacked cell keeps its label.
    const narrow = await legendCards();
    expect(narrow[1].y).toBeGreaterThan(narrow[0].y + narrow[0].height - 1);
    expect(narrow[0].width).toBeGreaterThan(250);
    await expect(rowOf(page, "Tae").getByText("Added", { exact: true })).toBeVisible();
  });
}

// --- Routed screen: the export mounts the owner layer against stubbed API reads. ---

const summaryFixture = (name, role) => ({
  project: { id: PROJECT, name, created_at: "2026-10-02T09:00:00Z", my_role: role },
  counts: {},
  quotas: { project_id: PROJECT, lines: [] },
});

// Stubs the scoped API and records exact mutation requests, including those it rejects.
async function openRoutedMembers(page, { rows, readStatus = 200, projectName = "ml", myRole = "viewer" }) {
  const control = { readStatus, sessionStatus: 200, writeStatus: undefined, waitForWrite: undefined };
  const state = { rows: rows.map(row => ({ etag: '"role-1"', ...row })), queries: [], writes: [], reads: 0, sessions: 0 };
  const membersPath = `/api/v1/projects/${PROJECT}/members`;
  await page.route("**/api/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const { pathname } = url;
    const method = request.method();
    if (method !== "GET") {
      const headers = request.headers();
      const body = request.postDataJSON();
      const ifMatch = headers["if-match"];
      const csrf = headers["x-csrf-token"];
      state.writes.push({ method, pathname, body, ifMatch, csrf, contentType: headers["content-type"] });
      await control.waitForWrite;
      const reject = (status, code) => route.fulfill({ status, json: { code, request_id: `member-${status}` } });
      if (control.writeStatus) return reject(control.writeStatus, "UNAVAILABLE");
      if (pathname.slice(0, pathname.lastIndexOf("/")) !== membersPath) return reject(405, "METHOD_NOT_ALLOWED");
      if (myRole !== "owner" || csrf !== "member-session-token") return reject(403, "PERMISSION_DENIED");
      const member = state.rows.find(row => row.account.id === pathname.split("/").at(-1));
      if (!member) return reject(404, "NOT_FOUND");
      if (method === "PATCH" && ifMatch !== member.etag) return reject(412, "PRECONDITION_FAILED");
      if (member.role === "owner" && (method === "DELETE" || body?.role !== "owner")
        && state.rows.filter(row => row.role === "owner").length === 1) return reject(422, "FAILED_PRECONDITION");
      if (method === "DELETE") {
        state.rows = state.rows.filter(row => row !== member);
        return route.fulfill({ status: 204 });
      }
      if (method !== "PATCH") return reject(405, "METHOD_NOT_ALLOWED");
      member.role = body.role;
      member.etag = `"role-${state.writes.length + 1}"`;
      return route.fulfill({ json: member });
    }
    if (pathname === "/api/v1/auth/session") {
      state.sessions++;
      return route.fulfill({ status: control.sessionStatus, json: {
        account: MEMBERS[0].account, auth: "session", is_admin: false,
        expires_at: "2026-12-27T09:00:00Z", csrf_token: "member-session-token",
      } });
    }
    if (pathname === membersPath) {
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
      return route.fulfill({ json: summaryFixture(projectName, myRole) });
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
  await chooseOption(page.getByLabel("Role", { exact: true }), "viewer");
  await expect.poll(() => state.queries.at(-1)?.get("role")).toBe("viewer");
  await expect(page.getByRole("list", { name: "Members" }).getByRole("listitem")).toHaveCount(6);
  await chooseOption(page.getByLabel("Role", { exact: true }), "all");
  await chooseOption(page.getByLabel("Rows per page"), "10");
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
  // The shared chrome resolves identity and the project list on every route; the page itself
  // must not read project data without a project scope.
  const chromeReads = ["/api/v1/me", "/api/v1/projects", "/api/v1/cluster/status"];
  expect(queries.filter(path => !chromeReads.includes(path))).toEqual([]);
  expect(queries.every(path => chromeReads.includes(path))).toBe(true);
  expect(writes).toEqual([]);
});

const roleControl = (page, name, role) => page.getByRole("button", { name: `Role for ${name}: ${role}` });
const changeRole = (page, name) => rowOf(page, name).getByRole("button", { name: `Change role for ${name}` });
const removeMember = (page, name) => page.getByRole("button", { name: `Remove ${name}`, exact: true });
const roleMenu = page => page.getByRole("menu");
const roleOption = (page, name) => roleMenu(page).getByRole("menuitemradio", { name });
const memberDialog = page => page.getByRole("alertdialog");

async function capture(page, file, selector) {
  mkdirSync(EVIDENCE, { recursive: true });
  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument");
    const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
    expect(fonts).toEqual(expect.arrayContaining([
      expect.objectContaining({ familyName: "Inter Variable", isCustomFont: true }),
    ]));
  } finally {
    await cdp.detach();
  }
  await page.screenshot({ path: EVIDENCE + "/" + file, animations: "disabled" });
}

for (const myRole of ["viewer", "member"]) {
  test(`a project ${myRole} sees plain roles and no row mutation controls`, async ({ page }) => {
    const { state } = await openRoutedMembers(page, { rows: MEMBERS, myRole });
    const nok = rowOf(page, "Nok");
    await expect(nok.getByText("Viewer", { exact: true })).toBeVisible();
    await expect(nok.getByRole("button")).toHaveCount(0);
    await expect(page.getByText("People in ml and their roles. Only owners add people or change roles.")).toBeVisible();
    expect(state.writes).toEqual([]);
    expect(state.sessions).toBe(0);
  });
}

test("either role trigger opens the same menu and keyboard exit restores focus", async ({ page }) => {
  const { state } = await openRoutedMembers(page, { rows: MEMBERS, myRole: "owner" });
  const trigger = roleControl(page, "Nok", "Viewer");
  const change = changeRole(page, "Nok");
  await expect(page.getByRole("button", { name: "Add member" })).toBeEnabled();
  await trigger.press("Enter");
  const viewer = roleOption(page, "Viewer");
  await expect(viewer).toBeFocused();
  await expect(viewer).toBeChecked();
  await expect(viewer).toHaveAccessibleDescription("Read only");
  await page.keyboard.press("Home");
  await expect(roleOption(page, "Owner")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(roleOption(page, "Member")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(roleMenu(page)).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await change.press("Space");
  await expect(viewer).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(change).toBeFocused();

  await trigger.click();
  await expect(viewer).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(roleMenu(page)).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(roleMenu(page)).toBeVisible();
  await page.getByPlaceholder("Filter members").click();
  await expect(roleMenu(page)).toHaveCount(0);
  await expect(page.getByPlaceholder("Filter members")).toBeFocused();

  await change.click();
  await expect(viewer).toBeFocused();
  await page.keyboard.press("End");
  await expect(roleMenu(page).getByRole("menuitem", { name: "Remove from ml" })).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = memberDialog(page);
  await expect(dialog.getByRole("heading", { name: "Remove from ml" })).toBeVisible();
  await expect(dialog.getByText("nok@homelab")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(change).toBeFocused();

  await removeMember(page, "Nok").click();
  await expect(dialog).toBeVisible();
  await page.reload();
  await expect(trigger).toBeVisible();
  await expect(roleMenu(page)).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
  expect(state.writes).toEqual([]);
  expect(state.sessions).toBe(0);
});

test("role selection seeds CSRF, guards duplicate submits and updates the row from the response", async ({ page }) => {
  const { state, control } = await openRoutedMembers(page, { rows: MEMBERS, myRole: "owner" });
  const { promise, resolve } = Promise.withResolvers();
  control.waitForWrite = promise;
  await roleControl(page, "Nok", "Viewer").click();
  await roleOption(page, "Member").click();
  const dialog = memberDialog(page);
  try {
    const pending = page.getByRole("button", { name: "Changing role for Nok" });
    await expect(pending).toHaveAttribute("aria-busy", "true");
    await expect(pending).toBeFocused();
    await expect(page.getByLabel("Role", { exact: true })).toBeDisabled();
    await expect(page.getByPlaceholder("Filter members")).toBeDisabled();
    await expect(page.getByRole("button", { name: "Add member" })).toBeDisabled();
    await expect(dialog).toHaveCount(0);
    await expect(roleMenu(page)).toHaveCount(0);
    await pending.press("Enter");
    await changeRole(page, "Nok").press("Enter");
    await removeMember(page, "Nok").press("Enter");
    await expect(roleMenu(page)).toHaveCount(0);
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => state.writes.length).toBe(1);
    expect(state.writes).toEqual([{
      method: "PATCH", pathname: `/api/v1/projects/${PROJECT}/members/${MEMBERS[3].account.id}`,
      body: { role: "member" }, ifMatch: '"role-1"', csrf: "member-session-token", contentType: "application/merge-patch+json",
    }]);
    expect(state.sessions).toBe(1);
  } finally {
    resolve();
  }
  await expect(roleControl(page, "Nok", "Member")).toBeVisible();
  await expect(page.getByLabel("Role", { exact: true })).toBeEnabled();

  await removeMember(page, "Nok").click();
  await expect(dialog.getByRole("heading", { name: "Remove from ml" })).toBeVisible();
  expect(state.writes).toHaveLength(1);
  const removal = Promise.withResolvers();
  control.waitForWrite = removal.promise;
  await dialog.getByRole("button", { name: "Remove member" }).click();
  try {
    await expect(dialog.getByRole("button", { name: "Removing…" })).toHaveAttribute("aria-busy", "true");
    await dialog.locator("form").evaluate(form => form.requestSubmit());
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    await expect.poll(() => state.writes.length).toBe(2);
  } finally {
    removal.resolve();
  }
  await expect(dialog).toHaveCount(0);
  await expect(rowOf(page, "Nok")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Members (3)" })).toBeVisible();
  await expect(page.getByPlaceholder("Filter members")).toBeFocused();
  expect(state.writes.slice(1)).toEqual([{
    method: "DELETE", pathname: `/api/v1/projects/${PROJECT}/members/${MEMBERS[3].account.id}`,
    body: null, ifMatch: undefined, csrf: "member-session-token", contentType: undefined,
  }]);
  expect(state.sessions).toBe(1);
});

test("a stale role refreshes the member and retains the choice for an explicit retry", async ({ page }) => {
  const { state } = await openRoutedMembers(page, { rows: MEMBERS, myRole: "owner" });
  await chooseOption(page.getByLabel("Role", { exact: true }), "viewer");
  await expect(page.getByRole("list", { name: "Members" }).getByRole("listitem")).toHaveCount(1);
  await changeRole(page, "Nok").click();
  // The concurrent edit moves this member out of the Viewer filter.
  Object.assign(state.rows[3], { etag: '"concurrent-role"', role: "owner" });
  const reads = state.reads;
  await roleOption(page, "Member").click();
  const alert = page.getByRole("region", { name: "Members" }).getByRole("alert");
  await expect(alert).toContainText("Review the current role before trying again.");
  await expect(page.getByText("Current role: Owner · Requested role: Member", { exact: false })).toBeVisible();
  await expect(rowOf(page, "Nok")).toHaveCount(0);
  expect(state.reads).toBeGreaterThan(reads);
  expect(state.writes.map(write => write.ifMatch)).toEqual(['"role-1"']);
  const retry = page.getByRole("button", { name: "Retry role change" });
  await expect(retry).toBeFocused();
  await retry.press("Enter");
  await expect(alert).toHaveCount(0);
  expect(state.writes.map(write => write.ifMatch)).toEqual(['"role-1"', '"concurrent-role"']);
  expect(state.writes.map(write => write.body)).toEqual([{ role: "member" }, { role: "member" }]);
  expect(state.sessions).toBe(1);
  await expect(page.getByPlaceholder("Filter members")).toBeFocused();
  await chooseOption(page.getByLabel("Role", { exact: true }), "all");
  await expect(roleControl(page, "Nok", "Member")).toBeVisible();
});

for (const { scheme, width, height, file } of [
  { scheme: "light", width: 1440, height: 900, file: "light-1440.png" },
  { scheme: "dark", width: 1440, height: 900, file: "dark-1440.png" },
  { scheme: "light", width: 320, height: 640, file: "narrow-320.png" },
]) {
  test(`last-owner refusal and exits in ${scheme} at ${width}px`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    const { state } = await openRoutedMembers(page, { rows: MEMBERS, myRole: "owner" });
    const trigger = roleControl(page, "Tae", "Owner");
    const reads = state.reads;
    await trigger.click();
    await roleOption(page, "Viewer").click();
    const drawer = page.getByRole("dialog", { name: "Last owner" });
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText("Project ml");
    await expect(drawer.locator("dl")).toContainText("Current ownerTae");
    await expect(drawer.locator("dl")).toContainText("Requested roleViewer");
    await expect(drawer.getByRole("alert")).toContainText("Promote another member to owner before changing the role of the last owner.");
    expect(state.reads).toBeGreaterThan(reads);
    expect(state.writes).toHaveLength(1);
    expect(state.rows[0].role).toBe("owner");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    mkdirSync("/tmp/dex-forge/runs/U06-O29", { recursive: true });
    await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
    await page.screenshot({ path: `/tmp/dex-forge/runs/U06-O29/${file}`, animations: "disabled" });
    await drawer.getByRole("button", { name: "Close", exact: true }).last().click();
    await expect(drawer).toHaveCount(0);
    await expect(trigger).toBeFocused();
    if (width === 1440 && scheme === "light") {
      await page.screenshot({ path: "/tmp/dex-forge/runs/U06-O29/after-close.png", animations: "disabled" });
    }
    await trigger.click();
    await roleOption(page, "Member").click();
    await drawer.getByRole("button", { name: "View project members" }).click();
    await expect(page.getByPlaceholder("Filter members")).toBeFocused();
    expect(state.writes).toHaveLength(2);
  });
}

test("the refusal uses the refreshed owner identity and handles an unavailable refresh", async ({ page }) => {
  const { state, control } = await openRoutedMembers(page, { rows: ALTERNATE, myRole: "owner", projectName: "scratch" });
  let release;
  control.waitForWrite = new Promise(resolve => { release = resolve; });
  await roleControl(page, "Orchid", "Owner").click();
  await roleOption(page, "Member").click();
  await expect.poll(() => state.writes.length).toBe(1);
  state.rows.find(row => row.account.display_name === "Orchid").account.display_name = "Renamed owner";
  release();
  const drawer = page.getByRole("dialog", { name: "Last owner" });
  await expect(drawer.locator("dl")).toContainText("Current ownerRenamed owner");
  await drawer.getByRole("button", { name: "View project members" }).click();
  control.readStatus = 503;
  await roleControl(page, "Renamed owner", "Owner").click();
  await roleOption(page, "Viewer").click();
  await expect(drawer.locator("dl")).toContainText("Current ownerUnavailable");
  expect(state.writes).toHaveLength(2);
});

test("a failed session read leaves the removal failure beside its confirmation", async ({ page }) => {
  const { state, control } = await openRoutedMembers(page, { rows: ALTERNATE, myRole: "owner", projectName: "scratch" });
  control.sessionStatus = 503;
  control.writeStatus = 503;
  const trigger = removeMember(page, "Nok");
  await changeRole(page, "Nok").click();
  const remove = roleMenu(page).getByRole("menuitem", { name: "Remove from scratch" });
  await remove.click();
  const dialog = memberDialog(page);
  await expect(dialog.getByRole("heading", { name: "Remove from scratch" })).toBeVisible();
  await dialog.getByRole("button", { name: "Remove member" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Couldn’t remove the member. Try again shortly.");
  await expect(dialog.getByRole("alert")).toContainText("member-503");
  expect(state.sessions).toBe(1);
  expect(state.writes).toHaveLength(1);
  expect(state.writes[0].csrf).toBeUndefined();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(changeRole(page, "Nok")).toBeFocused();
  await expect(trigger).toBeVisible();
});

for (const { scheme, width, height, file } of [
  { scheme: "light", width: 1440, height: 900, file: "O12-light-1440.png" },
  { scheme: "dark", width: 1440, height: 900, file: "O12-dark-1440.png" },
  { scheme: "light", width: 320, height: 640, file: "O12-light-320.png" },
  { scheme: "dark", width: 320, height: 640 },
]) {
  test(`O12 fits the ${scheme} theme at ${width}px`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    const rows = width === 320 ? ALTERNATE : MEMBERS;
    const { state } = await openRoutedMembers(page, { rows, myRole: "owner" });
    const trigger = roleControl(page, "Nok", "Viewer");
    await (scheme === "light" ? trigger : changeRole(page, "Nok")).click();
    const menu = roleMenu(page);
    await expect(roleOption(page, "Viewer")).toBeFocused();
    const rect = await menu.boundingBox();
    const anchor = await trigger.boundingBox();
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.width).toBeLessThanOrEqual(width);
    expect(rect.y).toBeGreaterThanOrEqual(0);
    expect(rect.y + rect.height).toBeLessThanOrEqual(height);
    if (width === 1440) {
      expect(rect.x).toBeCloseTo(anchor.x, 0);
      expect(rect.y).toBeCloseTo(anchor.y + anchor.height + 4, 0);
    }
    for (const copy of ["People, roles, quotas", "Creates and uses resources", "Read only", "Remove from ml"]) {
      await expect(menu.getByText(copy, { exact: true })).toBeVisible();
    }
    const metrics = await menu.evaluate(el => ({
      documentWidth: globalThis.document.documentElement.scrollWidth,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      background: globalThis.getComputedStyle(el).backgroundColor,
    }));
    expect(metrics.documentWidth).toBeLessThanOrEqual(width);
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
    expect(metrics.background).toBe(scheme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
    expect(state.writes).toEqual([]);
    if (file) await capture(page, file, ".members-row-menu:popover-open small");
  });
}
