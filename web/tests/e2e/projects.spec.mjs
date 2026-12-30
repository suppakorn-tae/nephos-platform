// Exercise G3 layout, motion preferences and recovery on the exported dashboard.
import { URL } from "node:url";
import { mkdir } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { authConfigFixture, loginFixture } from "../contract.ts";

const endpoint = /\/api\/v1\/projects\?.*/;
const item = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "lab",
  my_role: "owner",
  description: "x".repeat(180),
  created_at: "2026-10-01T00:00:00Z",
};

const account = { id: "00000000-0000-4000-8000-000000000002", kind: "local", username: "bob", display_name: "Bob" };
const policy = {
  account: { ...account, is_admin: false, created_at: "2025-01-01T00:00:00Z" },
  project_limit: { max_projects: 5, created_projects: 1, over_limit: false },
  can_create_projects: true,
};

test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: {
    account, is_admin: false, auth: "session", expires_at: "2030-01-01T00:00:00Z",
  } }));
  await page.route("**/api/v1/me", route => route.fulfill({ json: policy }));
});

test("G9 filters the current page and exposes directory and creation actions", async ({ page }) => {
  const own = { ...item, name: "observatory", description: "Sensor data", created_by: { id: account.id, name: "Bob" } };
  const shared = { ...item, id: "00000000-0000-4000-8000-000000000003", name: "archive",
    description: "Historical records", my_role: "viewer", created_by: { id: "00000000-0000-4000-8000-000000000004", name: "Alice" } };
  await page.route(endpoint, route => route.fulfill({ json: { items: [own, shared], total_size: 2 } }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/projects/");
  const trigger = page.getByRole("button", { name: "Switch project" });
  await trigger.click();
  const panel = page.locator("#project-picker");
  await expect(panel.getByRole("button", { name: /observatory/ })).toBeFocused();
  await expect(panel).toContainText("Sensor data");
  await expect(panel).toContainText("Historical records");
  const search = panel.getByLabel("Find a project");
  await search.fill("sensor");
  await expect(panel.getByRole("group", { name: "Your projects" })).toContainText("observatory");
  await expect(panel.getByRole("group", { name: "Shared with you" })).toHaveCount(0);
  await search.fill("archive");
  await expect(panel.getByRole("group", { name: "Shared with you" })).toContainText("archive");
  await search.fill("alice");
  await expect(panel.getByRole("status")).toHaveText("1 project found on this page");
  await expect(panel.getByRole("group", { name: "Your projects" })).toHaveCount(0);
  await expect(panel.getByRole("group", { name: "Shared with you" })).toContainText("archive");
  await mkdir("/tmp/dex-forge/runs/U05-G9", { recursive: true });
  await page.screenshot({ path: "/tmp/dex-forge/runs/U05-G9/light-1440.png" });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: "/tmp/dex-forge/runs/U05-G9/dark-1440.png" });
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: "/tmp/dex-forge/runs/U05-G9/narrow-320.png" });
  await search.fill("no matching project");
  await expect(panel.getByRole("status")).toHaveText("0 projects found on this page");
  await expect(panel.getByText("No projects match your search.")).toBeVisible();
  await page.screenshot({ path: "/tmp/dex-forge/runs/U05-G9/empty-result.png" });
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await panel.getByRole("button", { name: "Create project" }).focus();
  await page.keyboard.press("Enter");
  await expect(panel).toBeHidden();
  await expect(page.getByRole("dialog", { name: "Create project" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await trigger.click();
  const all = panel.getByRole("link", { name: "All projects" });
  await expect(all).toHaveAttribute("href", "/projects/");
  await all.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/projects\/$/);
  await expect(panel).toBeHidden();
});

test("an administrator can leave an empty G3 directory for Administration", async ({ page }) => {
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: {
    account, is_admin: true, auth: "session", expires_at: "2030-01-01T00:00:00Z",
  } }));
  await page.route(endpoint, route => route.fulfill({ json: { items: [], total_size: 0 } }));
  await page.goto("/projects/");
  await expect(page.getByText("No projects yet.")).toBeVisible();
  const administration = page.getByRole("link", { name: "Administration" });
  await expect(administration).toBeVisible({ timeout: 2000 });
  await administration.focus();
  await administration.press("Enter");
  await expect(page).toHaveURL(/\/admin\/overview\/$/);
});

test("sign-in opens unselected G3 and reload reads changed project policy without writes", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const methods = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/v1/")) methods.push(request.method());
  });
  const first = { ...item, name: "observatory", description: "Sensor data", created_by: { id: account.id, name: "Bob" } };
  const nextAccount = { ...account, id: "00000000-0000-4000-8000-000000000012" };
  const next = { ...first, id: "00000000-0000-4000-8000-000000000013", name: "archive",
    my_role: "viewer", created_at: "2027-06-13T12:00:00Z" };
  let rows = [first];
  let viewer = account;
  let me = policy;
  await page.route("**/api/v1/auth/config", route => route.fulfill({ json: authConfigFixture }));
  await page.route("**/api/v1/auth/login", route => route.fulfill({ json: { ...loginFixture.output, account } }));
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { ...loginFixture.output, account: viewer, is_admin: false } }));
  await page.route("**/api/v1/me", route => route.fulfill({ json: me }));
  const sizes = [];
  await page.route(endpoint, route => {
    sizes.push(new URL(route.request().url()).searchParams.get("page_size"));
    return route.fulfill({ json: { items: rows, total_size: rows.length } });
  });

  await page.goto("/sign-in/");
  await page.getByLabel("Username").fill(loginFixture.input.username);
  await page.getByLabel("Password", { exact: true }).fill(loginFixture.input.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/projects\/$/);
  await expect(page.getByRole("heading", { name: "Projects (1)" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Switch project" })).toContainText("Select a project");
  await expect(page.getByRole("link", { name: "Administration" })).toHaveCount(0);
  await expect(page.getByText("Projects you belong to. You can create up to 5.")).toBeVisible();
  await expect(page.getByRole("listitem")).toContainText("You");
  const create = page.getByRole("button", { name: "Create project" });
  const row = page.getByRole("button", { name: "observatory" });
  await expect(create).toBeEnabled();
  for (const theme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await expect(page.locator("body")).toHaveCSS("background-color",
      theme === "dark" ? "rgb(19, 20, 22)" : "rgb(244, 245, 247)");
    await page.screenshot({ path: testInfo.outputPath(`g3-${theme}.png`) });
  }
  await page.getByRole("button", { name: "Refresh", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(create).toBeFocused();
  await expect(create).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  // G22 replaces the old placeholder: the entry action opens the create-project drawer and
  // cancelling returns focus without writing.
  await expect(page.getByRole("dialog", { name: "Create project" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog", { name: "Create project" })).toBeHidden();
  await expect(create).toBeFocused();
  await row.press("Enter");
  await expect(page.getByRole("listitem")).toHaveAttribute("id", first.id);
  await expect(page.getByRole("listitem")).toHaveAttribute("aria-current", "true");
  await page.getByRole("button", { name: "Rows per page" }).click();
  await page.getByRole("menuitemradio", { name: "10" }).click();
  await expect.poll(() => sizes.at(-1)).toBe("10");

  viewer = nextAccount;
  rows = [next];
  me = { ...policy, account: { ...policy.account, ...nextAccount, is_admin: true },
    project_limit: { max_projects: 2, created_projects: 3, over_limit: true }, can_create_projects: false };
  await page.reload();
  await expect(page.getByText("Projects you belong to. You can create up to 2.")).toBeVisible();
  await expect(page.getByText(/over your project limit \(3 of 2\)/)).toBeVisible();
  await expect(create).toBeDisabled();
  await expect(page.getByRole("link", { name: "Administration" })).toHaveCount(0);
  const changed = page.getByRole("listitem");
  await expect(changed).toHaveAttribute("id", next.id);
  await expect(changed).toContainText("Shared");
  await expect(changed).toContainText("viewer");
  await expect(changed.locator("time")).toHaveAttribute("datetime", next.created_at);
  await expect(page.getByRole("button", { name: "Rows per page" })).toHaveAttribute("title", "Rows per page: 25");
  expect(methods.filter(method => method !== "GET")).toEqual(["POST"]);
});

for (const count of [0, 1, 3]) {
  test(`fresh Projects entry with ${count} memberships waits for an explicit choice`, async ({ page }) => {
    const items = Array.from({ length: count }, (_, i) => ({
      ...item, id: item.id.slice(0, -1) + (i + 1), name: `lab-${i + 1}`,
    }));
    await page.route(endpoint, route => route.fulfill({ json: { items, total_size: count } }));
    await page.goto("/projects/");
    if (count) await expect(page.getByRole("listitem")).toHaveCount(count);
    else await expect(page.getByText("No projects yet.")).toBeVisible();
    await expect(page).toHaveURL(/\/projects\/$/);
    await expect(page.locator('li[aria-current="true"]')).toHaveCount(0);
  });
}

test("same-name projects stay distinct even for a co-owner", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const own = { ...item, name: "scratch", description: null, created_by: { id: account.id, name: "Bob" } };
  const shared = { ...own, id: "00000000-0000-4000-8000-000000000003",
    created_by: { id: "00000000-0000-4000-8000-000000000004", name: "Alice" } };
  const orphan = { ...own, id: "00000000-0000-4000-8000-000000000005", created_by: null };
  await page.route(endpoint, route => route.fulfill({ json: { items: [own, shared, orphan], total_size: 3 } }));
  await page.goto("/projects/");
  const rows = page.getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("You");
  await expect(rows.nth(1)).toContainText("Shared");
  await expect(rows.nth(1)).toContainText("Alice");
  await expect(rows.nth(2)).toContainText("Creator unavailable");
  await expect(rows.getByText("Shared", { exact: true })).toHaveCount(1);
  const toggle = page.getByRole("button", { name: /^Switch project/ });
  await toggle.click();
  await expect(page.getByRole("group", { name: "Your projects" })).toContainText("scratch");
  await page.getByRole("group", { name: "Shared with you" }).getByRole("button", { name: /Alice/ }).click();
  await expect(toggle).toContainText("Shared");
  await expect(toggle).toContainText("Alice");
  await expect(rows.nth(1)).toHaveAttribute("aria-current", "true");
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
  await toggle.click();
  await page.getByRole("group", { name: "Your projects" }).getByRole("button").click();
  await expect(toggle).not.toContainText("Shared");
  await expect(rows.nth(0)).toHaveAttribute("aria-current", "true");
  await page.getByRole("searchbox").fill("alice");
  await expect(rows).toHaveCount(1);
});

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`projects fit at ${width}px and honor reduced motion`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.route(endpoint, route => route.fulfill({ json: { items: [item], total_size: 1 } }));
    await page.goto("/projects/");
    const list = page.getByRole("list");
    await expect(list).toHaveCSS("animation-name", "reveal");
    await expect(page.locator(".columns")).toHaveCSS("display", width < 768 ? "none" : "grid");
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(width);
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(19, 20, 22)");
    for (const target of await page.locator("button:visible, input:visible").all()) {
      expect((await target.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(list).toHaveCSS("animation-name", "none");
    await expect(page.getByRole("button", { name: "Refresh", exact: true })).toHaveCSS("transition-duration", "0s");
    await page.getByRole("searchbox").fill("viewer");
    await expect(page.getByText("No matches on this page.")).toBeVisible();
    await page.getByRole("searchbox").fill("owner");
    await expect(page.getByRole("listitem").getByText("lab", { exact: true })).toBeVisible();
  });
}

test("a failed refresh clears private rows and retry handles an empty page", async ({ page }) => {
  const responses = [
    { json: { items: [item], total_size: 1 } },
    { status: 401 },
    { json: { items: [], total_size: 0 } },
  ];
  await page.route(endpoint, route => route.fulfill(responses.shift()));
  await page.goto("/projects/");
  await expect(page.getByRole("listitem").getByText("lab", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.getByRole("region", { name: "Your projects" }).getByRole("alert")).toContainText("Sign in again");
  await expect(page.getByText("lab", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("No projects yet.")).toBeVisible();
});

test("refresh keeps the current cursor, filter, picker and keyboard focus", async ({ page }) => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  let requestsOnPageTwo = 0;
  const second = { ...item, id: "00000000-0000-4000-8000-000000000006", name: "production", my_role: "viewer" };
  await page.route(endpoint, async route => {
    const cursor = new URL(route.request().url()).searchParams.get("page_token");
    if (!cursor) return route.fulfill({ json: { items: [item], total_size: 2, next_page_token: "private+cursor" } });
    expect(cursor).toBe("private+cursor");
    if (++requestsOnPageTwo === 2) await held;
    return route.fulfill({ json: { items: [second], total_size: 2 } });
  });

  await page.goto("/projects/");
  await page.getByRole("button", { name: "Next" }).click();
  const row = page.getByRole("listitem");
  await expect(row).toContainText("production");
  await page.getByRole("searchbox").fill("viewer");
  const refresh = page.getByRole("button", { name: "Refresh", exact: true });
  const width = (await refresh.boundingBox()).width;
  await refresh.click();
  const updating = page.getByRole("button", { name: "Updating…" });
  await expect(updating).toBeFocused();
  await expect(updating).toHaveAttribute("aria-busy", "true");
  expect((await updating.boundingBox()).width).toBe(width);
  await page.keyboard.press("Enter");
  await expect(row).toContainText("production");
  const picker = page.getByRole("button", { name: "Switch project" });
  await picker.focus();
  await page.keyboard.press("Enter");
  const entry = page.getByRole("banner").getByRole("button", { name: /production/ });
  await expect(entry).toBeFocused();
  await expect.poll(() => requestsOnPageTwo).toBe(2);
  release();
  await expect(entry).toBeFocused();
  await expect(page.getByRole("searchbox")).toHaveValue("viewer");
  await expect(page.getByText("2 total · Page 2")).toBeVisible();
  expect(requestsOnPageTwo).toBe(2);
  expect(await page.evaluate(() => JSON.stringify(globalThis.history.state))).not.toContain("private+cursor");
  await page.keyboard.press("Escape");
  await expect(picker).toBeFocused();
  await expect(page.getByRole("complementary", { name: "Notifications" })).toContainText("Projects refreshed.");
});

test("shared Buttons show keyboard focus in both themes", async ({ page }) => {
  await page.route(endpoint, route => route.fulfill({ json: { items: [item], total_size: 1 } }));
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/projects/");
  const picker = page.getByRole("button", { name: "Switch project" });
  await expect(picker).toBeEnabled();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Services", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(picker).toBeFocused();
  await expect(picker).toHaveCSS("outline-width", "3px");
  // This header Button uses the header's theme-independent focus token.
  await expect(picker).toHaveCSS("outline-color", "rgb(138, 180, 248)");

  const refresh = page.getByRole("button", { name: "Refresh", exact: true });
  for (const control of [
    page.getByRole("button", { name: "Search services and features" }),
    page.getByRole("button", { name: "Notifications", exact: true }),
    page.getByRole("link", { name: "Account profile" }),
    refresh,
  ]) {
    await page.keyboard.press("Tab");
    await expect(control).toBeFocused();
  }
  await expect(refresh).toHaveCSS("outline-color", "rgb(47, 92, 230)");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(refresh).toBeFocused();
  await expect(refresh).toHaveCSS("outline-width", "3px");
  await expect(refresh).toHaveCSS("outline-color", "rgb(138, 180, 248)");
});

test("selection and filtering are restored and a removed ID is revalidated", async ({ page }) => {
  const second = { ...item, id: "00000000-0000-4000-8000-000000000006", name: "production", my_role: "viewer" };
  let items = [item, second];
  await page.route(endpoint, route => route.fulfill({ json: { items, total_size: items.length } }));
  await page.goto("/projects/");
  const picker = page.getByRole("button", { name: /^Switch project/ });
  const filter = page.getByRole("searchbox");
  await expect(picker).toBeVisible();
  await filter.fill("owner");
  await picker.click();
  await page.getByRole("button", { name: /lab owner/i }).click();
  await expect(filter).toHaveValue("owner");
  await expect(picker).toContainText("lab");
  await picker.click();
  await page.getByRole("button", { name: /production viewer/i }).click();
  await expect(filter).toHaveValue("");
  await expect(picker).toContainText("production");

  await page.goBack();
  await expect(filter).toHaveValue("owner");
  await expect(picker).toContainText("lab");
  await page.reload();
  await expect(filter).toHaveValue("owner");
  await expect(picker).toContainText("lab");

  items = [second];
  await page.reload();
  await expect(picker).toHaveAccessibleName("Switch project");
  await expect(page.getByText("No matches on this page.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filter" }).click();
  await expect(filter).toBeFocused();
  await expect(page.getByRole("listitem")).toContainText("production");
});

test("changing project clears notifications and discards feedback from an in-flight refresh", async ({ page }) => {
  const second = { ...item, id: "00000000-0000-4000-8000-000000000006", name: "production" };
  const held = Promise.withResolvers();
  let hold = false;
  await page.route(endpoint, async route => {
    if (hold) await held.promise;
    await route.fulfill({ json: { items: [item, second], total_size: 2 } });
  });

  await page.goto("/projects/");
  const picker = page.getByRole("button", { name: "Switch project" });
  const select = async name => {
    await picker.click();
    await page.getByRole("button", { name }).click();
  };
  const refresh = page.getByRole("button", { name: "Refresh", exact: true });
  const notice = page.getByText("Projects refreshed.");

  await select(/lab owner/i);
  await refresh.click();
  await expect(notice).toBeVisible();

  hold = true;
  await refresh.click();
  await expect(page.getByRole("button", { name: "Updating…" })).toBeVisible();
  await select(/production owner/i);
  await expect(notice).toHaveCount(0);
  await select(/lab owner/i);
  held.resolve();
  await expect(refresh).toBeVisible();
  await expect(notice).toHaveCount(0);
});

test("a changed account clears the old rows before requesting the new collection", async ({ page }) => {
  const nextAccount = { ...account, id: "00000000-0000-4000-8000-000000000007", username: "mina", display_name: "Mina" };
  let viewer = account;
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: {
    account: viewer, is_admin: false, auth: "session", expires_at: "2030-01-01T00:00:00Z",
    csrf_token: "private-csrf-material",
  } }));
  let release;
  const held = new Promise(resolve => { release = resolve; });
  await page.route(endpoint, async route => {
    if (viewer === account) return route.fulfill({ json: { items: [item], total_size: 1 } });
    await held;
    return route.fulfill({ json: { items: [{ ...item, id: "00000000-0000-4000-8000-000000000008",
      name: "testing", description: null, my_role: "viewer", created_at: "2025-03-02T00:00:00Z",
      created_by: { id: nextAccount.id, name: "Mina" } }], total_size: 2 } });
  });

  await page.goto("/projects/");
  const picker = page.getByRole("button", { name: "Switch project" });
  await picker.click();
  await page.getByRole("button", { name: /lab owner/i }).click();
  await page.getByRole("searchbox").fill("lab");
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.getByText("Projects refreshed.")).toBeVisible();
  viewer = nextAccount;
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.getByText("lab", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("searchbox")).toHaveValue("");
  await expect(page.getByText("Projects refreshed.")).toHaveCount(0);
  release();
  await expect(page.getByRole("listitem")).toContainText("testing");
  await expect(page.getByRole("listitem")).toContainText("You");
  await expect(page.getByRole("listitem")).toContainText("viewer");
  expect(await page.evaluate(() => JSON.stringify(globalThis.history.state))).not.toContain("private-csrf-material");
});

test("read failures expose safe reasons and recovery", async ({ page }) => {
  const responses = [
    { json: { items: "malformed" }, headers: { "X-Request-Id": "malformed-01" } },
    { status: 403, json: { request_id: "denied-02", detail: "private audit information" } },
    { status: 504 },
    { status: 503, headers: { "X-Request-Id": "unavailable-03" } },
    { json: { items: [], total_size: 0 } },
  ];
  await page.route(endpoint, route => route.fulfill(responses.shift()));
  await page.goto("/projects/");
  const alert = page.getByRole("region", { name: "Your projects" }).getByRole("alert");
  const retry = page.getByRole("button", { name: "Retry" });
  await expect(alert).toContainText("invalid project directory response");
  await expect(alert).toContainText("malformed-01");
  await retry.click();
  await expect(alert).toContainText("don’t have access");
  await expect(alert).toContainText("denied-02");
  await expect(alert).not.toContainText("private audit information");
  await retry.click();
  await expect(alert).toContainText("took too long");
  await retry.click();
  await expect(alert).toContainText("HTTP 503");
  await expect(alert).toContainText("is unavailable");
  await expect(alert).toContainText("unavailable-03");
  await retry.click();
  await expect(page.getByText("No projects yet.")).toBeVisible();
});

test("the refresh announcement expires after six seconds and pauses on focus", async ({ page }) => {
  await page.clock.install();
  await page.route(endpoint, route => route.fulfill({ json: { items: [item], total_size: 1 } }));
  await page.goto("/projects/");
  await expect(page.getByRole("listitem")).toBeVisible();
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  const notice = page.getByText("Projects refreshed.");
  await expect(notice).toBeVisible();
  const dismiss = page.getByRole("button", { name: /Dismiss notification/ });
  await dismiss.focus();
  await page.clock.fastForward(7000);
  await expect(notice).toBeVisible();
  await page.getByRole("searchbox").focus();
  await page.clock.fastForward(6000);
  await expect(notice).toHaveCount(0);
});

test("Chromium renders the bundled Inter font and the directory fits at 200% text zoom", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 800 });
  await page.route(endpoint, route => route.fulfill({ json: { items: [item], total_size: 1 } }));
  await page.goto("/projects/");
  await expect(page.getByRole("listitem")).toBeVisible();
  await page.evaluate(() => globalThis.document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: "h1" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.includes("Inter") && font.isCustomFont)).toBe(true);
  await page.addStyleTag({ content: "html { font-size: 200%; }" });
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(768);
  await expect(page.getByRole("searchbox")).toBeVisible();
});

test("typing during pagination survives the response and sorting resets the cursor", async ({ page }) => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const reads = [];
  await page.route(endpoint, async route => {
    const params = new URL(route.request().url()).searchParams;
    reads.push([params.get("order_by"), params.get("page_token")]);
    if (params.has("page_token")) await held;
    await route.fulfill({ json: { items: [item], total_size: 2, next_page_token: "next" } });
  });
  await page.goto("/projects/");
  await page.getByRole("button", { name: "Next" }).click();
  const filter = page.getByRole("searchbox");
  await filter.fill("owner");
  release();
  await expect(page.getByText("2 total · Page 2")).toBeVisible();
  await expect(filter).toHaveValue("owner");
  await expect(page.getByRole("status").filter({ hasText: "1 of 1" })).toHaveCount(1);
  await page.getByRole("button", { name: "Sort by" }).click();
  await page.getByRole("menuitemradio", { name: "Name A–Z" }).click();
  await expect(page.getByText("2 total · Page 1")).toBeVisible();
  expect(reads).toEqual([["created_at desc", null], ["created_at desc", "next"], ["name asc", null]]);
  await expect(filter).toHaveValue("owner");
  await page.goBack();
  await expect(page.getByText("2 total · Page 2")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sort by" })).toHaveAttribute("title", "Sort by: Newest first");
});

test("selecting a hidden active project reveals it again", async ({ page }) => {
  await page.route(endpoint, route => route.fulfill({ json: { items: [item], total_size: 1 } }));
  await page.goto("/projects/");
  const picker = page.getByRole("button", { name: /^Switch project/ });
  const entry = page.getByRole("button", { name: /lab owner/i });
  await picker.click();
  await entry.click();
  await page.getByRole("searchbox").fill("missing");
  await expect(page.getByText("No matches on this page.")).toBeVisible();
  await picker.click();
  await entry.click();
  await expect(page.getByRole("searchbox")).toHaveValue("");
  await expect(page.getByRole("listitem")).toHaveAttribute("aria-current", "true");
  await expect(picker).toBeFocused();
});

test("deep history fallback explains the destination without shifting mobile content", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.route(endpoint, route => route.fulfill({ json: { items: [item], total_size: 1 } }));
  await page.goto("/projects/");
  await expect(page.getByRole("listitem")).toBeVisible();
  const heading = page.getByRole("heading", { name: "Projects", level: 1 });
  const before = await heading.boundingBox();
  await page.evaluate(() => {
    const history = globalThis.history;
    history.replaceState({ ...history.state, projects: { ...history.state.projects, number: 20 } }, "");
  });
  await page.reload();
  await expect(page.getByText("Couldn’t restore page 20. Showing page 1.")).toBeVisible();
  expect((await heading.boundingBox()).y).toBe(before.y);
});

test("a collection response from the previous session is ignored", async ({ page }) => {
  const nextAccount = { ...account, id: "00000000-0000-4000-8000-000000000009", username: "sam" };
  let viewer = account;
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: {
    account: viewer, is_admin: false, auth: "session", expires_at: "2030-01-01T00:00:00Z",
  } }));
  const requested = Promise.withResolvers();
  const release = Promise.withResolvers();
  const replacementRequested = Promise.withResolvers();
  const releaseReplacement = Promise.withResolvers();
  const previousItem = { ...item, name: "old-session-project" };
  let reads = 0;
  await page.route(endpoint, async route => {
    if (++reads === 1) {
      requested.resolve();
      await release.promise;
      return route.fulfill({ json: { items: [previousItem], total_size: 1 } });
    }
    replacementRequested.resolve();
    await releaseReplacement.promise;
    return route.fulfill({ json: { items: [item], total_size: 1 } });
  });

  await page.goto("/projects/");
  await requested.promise;
  viewer = nextAccount;
  release.resolve();
  await replacementRequested.promise;
  await expect(page.getByText("Loading projects…")).toBeVisible();
  await expect(page.getByText(previousItem.name)).toHaveCount(0);
  releaseReplacement.resolve();
  await expect(page.getByRole("listitem")).toContainText(item.name);
  await expect(page.getByText(previousItem.name)).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "Notifications" })).toBeHidden();
});

test("selected project and chevron fit on one line inside the G3 header", async ({ page }) => {
  const project = { ...item, name: "ml", created_by: { id: account.id, name: "Bob" } };
  await page.route(endpoint, route => route.fulfill({ json: { items: [project], total_size: 1 } }));
  await page.goto("/projects/");
  const picker = page.getByRole("button", { name: /^Switch project/ });
  await picker.click();
  await page.locator("#project-picker").getByRole("button", { name: /ml owner/i }).click();
  await expect(picker).not.toContainText("· You");
  for (const width of [320, 1240]) {
    await page.setViewportSize({ width, height: 900 });
    const header = await page.getByRole("banner").boundingBox();
    const button = await picker.boundingBox();
    const name = await picker.locator(".picked-name").boundingBox();
    const icon = await picker.locator("svg").boundingBox();
    expect(button.y).toBeGreaterThanOrEqual(header.y);
    expect(button.y + button.height).toBeLessThanOrEqual(header.y + header.height);
    expect(Math.abs(name.y + name.height / 2 - icon.y - icon.height / 2)).toBeLessThan(2);
  }
});
