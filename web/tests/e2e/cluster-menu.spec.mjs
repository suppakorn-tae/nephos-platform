// Exercises A2 in the static export with synthetic responses and optional PNG evidence.
import process from "node:process";
import { URL } from "node:url";
import { expect, test } from "@playwright/test";
import { listProjectsFixture, loginFixture } from "../contract.ts";

const evidence = process.env.NEPHOS_CLUSTER_EVIDENCE;
const identity = loginFixture.output.account;
const project = {
  ...listProjectsFixture.output.items[0], name: "field-notes", description: "Sensor readings",
  my_role: "owner", created_by: { id: identity.id, name: identity.display_name },
};
const overviewPath = `/project/overview/?project=${project.id}`;
const membersPath = `/project/members/?project=${project.id}`;
const statusPath = "/api/v1/cluster/status";
const adminPath = "/api/v1/admin/cluster";
const leader = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b20", name: "ridge-1" };
const down = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b21", name: "ridge-2" };
const standIn = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b22", name: "spruce" };
const status = {
  status: "degraded", quorum: "holds", voters_up: 2, voters: 3, nodes_up: 3, nodes: 4,
  leader, down: [{ node: down, since: project.created_at }], stand_ins: [standIn], term: 38, nephos_version: "2.4.7",
};
const healthy = { ...status, status: "healthy", voters_up: 3, nodes_up: 4, down: [], stand_ins: [] };
const snapshot = {
  status,
  capacity: { millivcpu_allocated: 21500, millivcpu_limit: 64500, ram_allocated_mib: 29696,
    ram_limit_mib: 98304, disk_promised_gib: 2304, disk_limit_gib: 5120, public_ips_used: 5, public_ips_total: 48 },
  nodes: [leader, down, standIn].map(node => ({
    ...node, role: "voter", health: node === down ? "unreachable" : "ready",
    is_leader: node === leader, cpu_threads: 16, ram_mib: 32768, joined_at: project.created_at,
  })),
  pools: [
    { id: "pool-1", node: down, name: "ssd-east", state: "warning", size_bytes: 100, used_bytes: 87 },
    { id: "pool-2", node: leader, name: "nvme-east", state: "healthy", size_bytes: 100, used_bytes: 53, usage: 0.53 },
    { id: "pool-3", node: standIn, name: "hdd-west", state: "healthy", size_bytes: 100, used_bytes: 32 },
  ],
  open_incidents: [
    { id: "incident-1", status: "open", severity: "critical", kind: "node_down",
      raised_at: project.created_at, message: "ridge-2 is unreachable" },
    { id: "incident-2", status: "acknowledged", severity: "warning", kind: "pool_usage",
      raised_at: project.created_at, message: "ssd-east at 87%" },
  ],
};

async function stubApi(page, options = {}) {
  const requests = [];
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    requests.push(`${request.method()} ${pathname}`);
    switch (pathname) {
    case "/api/v1/me":
      return route.fulfill({ json: {
        account: { ...identity, is_admin: options.isAdmin ?? true, created_at: project.created_at },
        project_limit: { max_projects: 5, created_projects: 1, over_limit: false }, can_create_projects: true,
      } });
    case "/api/v1/projects":
      return route.fulfill({ json: { items: [project], total_size: 1 } });
    case `/api/v1/projects/${project.id}/members`:
      return route.fulfill({ json: { items: [], total_size: 0 } });
    case `/api/v1/projects/${project.id}/summary`:
      return route.fulfill({ json: {
        project, counts: { orbs: { total: 4, by_state: { running: 3, stopped: 1 } },
          volumes: { total: 3 }, backups: { total: 2 }, alerts: { total: 0 } },
        quotas: { project_id: project.id, lines: [
          { resource: "millivcpu", used: 8000, cap: 16000, source: "project" },
          { resource: "ram_mib", used: 6144, cap: 16384, source: "project" },
        ] }, recent_activity: [],
      } });
    case statusPath:
      return options.health ? options.health(route) : route.fulfill({ json: status });
    case adminPath:
      return options.admin ? options.admin(route) : route.fulfill({ json: snapshot });
    case "/api/v1/notifications":
      return route.fulfill({ json: { items: [], total_size: 0 } });
    case "/api/v1/events":
      return route.fulfill({ contentType: "text/event-stream", body: `data: ${JSON.stringify({
        type: "hello", at: project.created_at, data: {},
      })}\n\n` });
    default:
      return route.fulfill({ status: 404 });
    }
  });
  return requests;
}

function controls(page) {
  const banner = page.getByRole("banner", { name: "Console" });
  return { banner, trigger: banner.getByRole("button", { name: /^Cluster status,/ }),
    panel: banner.getByRole("group", { name: "Cluster menu" }) };
}

async function screenshot(page, file) {
  if (evidence) {
    await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
    await page.screenshot({ path: `${evidence}/${file}.png`, animations: "disabled" });
  }
}

test("admin summary links only to exported pages and uses native popover focus", async ({ page, request }) => {
  const requests = await stubApi(page);
  await page.goto(membersPath);
  const { banner, trigger, panel } = controls(page);
  await expect(banner.locator('[data-slot="cluster"] + [data-slot="notifications"]')).toHaveCount(1);
  await expect(trigger).toHaveAccessibleName("Cluster status, 1 node down");
  await trigger.focus();
  await page.keyboard.press("ArrowDown");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(panel.getByRole("heading", { name: "Cluster", exact: true })).toBeFocused();
  for (const summary of [
    "Degraded", "Holds", "Stand-ins · spruce", "3 of 4 up", "ridge-2 down", "ridge-2 is unreachable",
    "ssd-east at 87%", "21.5 of 64.5", "29 of 96 GiB", "2.25 of 5 TiB", "5 of 48", "87% used",
  ]) await expect(panel.getByText(summary, { exact: true })).toBeVisible();

  const nav = panel.getByRole("navigation", { name: "Cluster pages" });
  const overview = nav.getByRole("link", { name: "Overview" });
  await expect(panel.getByText("Nephos · 2.4.7", { exact: true })).toBeVisible();
  await expect(panel.getByText("Admins see more on the Cluster pages.")).toHaveCount(0);
  await expect(panel.locator('a[href="/admin/overview/"]')).toHaveCount(1);
  const nodes = nav.getByRole("link", { name: "Nodes" });
  const audit = nav.getByRole("link", { name: "Audit log" });
  const back = panel.getByRole("link", { name: "Back to projects" });
  const recovery = panel.getByRole("button", { name: "Control plane recovery" });
  await page.keyboard.press("ArrowDown");
  await expect(recovery).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(overview).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(nodes).toBeFocused();
  await page.keyboard.press("End");
  await expect(back).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(audit).toBeFocused();
  await page.keyboard.press("Home");
  await expect(recovery).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  const enabled = panel.locator("a[href]");
  const hrefs = await enabled.evaluateAll(links => links.map(link => link.getAttribute("href")));
  expect(hrefs).toEqual([
    "overview", "nodes", "pools", "settings", "placement", "devices", "users", "sign-in", "projects",
    "images", "sizes", "recipes", "network", "backups", "audit",
  ].map(path => `/admin/${path}/`).concat("/projects/"));
  for (const href of hrefs) expect((await request.get(href)).status(), href).toBe(200);
  for (const label of ["Tailscale", "Cloudflare", "IAM accounts"]) {
    await expect(nav.getByRole("link", { name: `${label} Unavailable` })).toBeDisabled();
  }
  await nav.getByRole("link", { name: "Tailscale Unavailable" }).click({ force: true });
  await expect(page).toHaveURL(membersPath);
  await page.mouse.click(5, 100);
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();

  const clusterReads = () => requests.filter(entry => entry.endsWith(statusPath) || entry.endsWith(adminPath));
  expect(clusterReads()).toEqual([`GET ${statusPath}`, `GET ${adminPath}`]);
  requests.length = 0;
  await page.reload();
  await expect(trigger).toHaveAccessibleName("Cluster status, 1 node down");
  await expect(panel).toBeHidden();
  await expect.poll(clusterReads).toEqual([`GET ${statusPath}`, `GET ${adminPath}`]);
  expect(requests.every(entry => entry.startsWith("GET ") && !entry.endsWith("/auth/session"))).toBe(true);
  await trigger.click();
  await panel.getByRole("link", { name: "Overview" }).click();
  await expect(page).toHaveURL("/admin/overview/");
});

test("non-admins can open T18 using only the self read", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  const requests = await stubApi(page, { isAdmin: false, health: route => route.fulfill({ json: healthy }) });
  await page.goto(membersPath);
  const { banner, trigger, panel, entry, drawer } = recoveryControls(page);
  await expect(banner.getByRole("button", { name: /^Account,/ })).toBeVisible();
  await expect(trigger).toHaveAccessibleName("Cluster status, Healthy");
  await trigger.click();
  await expect(panel.getByText("Healthy", { exact: true })).toBeVisible();
  await expect(panel.getByText("Nephos · 2.4.7", { exact: true })).toBeVisible();
  await expect(panel.getByText("Admins see more on the Cluster pages.")).toBeVisible();
  await expect(panel.getByRole("link")).toHaveCount(1);
  await expect(panel.getByRole("link")).toHaveAccessibleName("Back to projects");
  await expect(panel.getByRole("alert")).toHaveCount(0);
  await expect(panel.getByText("Quorum")).toHaveCount(0);
  await expect(entry).toBeVisible();
  await screenshot(page, "cluster-panel-non-admin-1440");
  await entry.click();
  await expect(drawer.getByText("Restored", { exact: true })).toBeVisible();
  await expect(drawer.getByText("ridge-1", { exact: true })).toBeVisible();
  await drawer.getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(entry).toBeFocused();
  expect(requests.filter(entry => entry.endsWith(statusPath))).toEqual([`GET ${statusPath}`]);
  expect(requests.some(entry => entry.endsWith(adminPath) || entry.endsWith("/auth/session"))).toBe(false);
  await panel.getByRole("link", { name: "Back to projects" }).click();
  await expect(page).toHaveURL("/projects/");
});

test("pending and failed reads stay inside A2 with independent retries", async ({ page }) => {
  const releaseHealth = Promise.withResolvers();
  const releaseOverview = Promise.withResolvers();
  let healthAttempts = 0;
  let overviewAttempts = 0;
  await stubApi(page, {
    health: async route => {
      if (++healthAttempts > 1) return route.fulfill({ json: { ...healthy, nephos_version: undefined } });
      await releaseHealth.promise;
      return route.fulfill({ status: 503 });
    },
    admin: async route => {
      if (++overviewAttempts > 1) return route.fulfill({ json: snapshot });
      await releaseOverview.promise;
      return route.fulfill({ status: 503 });
    },
  });
  await page.goto(membersPath);
  const { trigger, panel } = controls(page);
  await expect(trigger).toHaveAccessibleName("Cluster status, Checking health");
  await trigger.click();
  await expect(panel.getByText("Checking cluster health…")).toBeVisible();
  await expect(panel.getByText("Loading cluster overview…")).toBeVisible();
  releaseHealth.resolve();
  releaseOverview.resolve();
  await expect(panel.getByRole("alert")).toHaveCount(2);
  await expect(trigger).toHaveAccessibleName("Cluster status, Health unavailable");
  await panel.getByRole("button", { name: "Retry health" }).click();
  await expect(trigger).toHaveAccessibleName("Cluster status, Healthy");
  await expect(panel.getByText("Nephos · Unavailable", { exact: true })).toBeVisible();
  expect(overviewAttempts).toBe(1);
  await panel.getByRole("button", { name: "Retry overview" }).click();
  await expect(panel.getByRole("region", { name: "Capacity" })).toBeVisible();
  expect(healthAttempts).toBe(2);
  expect(overviewAttempts).toBe(2);
});

test("an admin overview refusal hides the restricted content and keeps T18 available", async ({ page }) => {
  const refused = page.waitForResponse(response => response.url().endsWith(adminPath) && response.status() === 403);
  const requests = await stubApi(page, {
    admin: route => route.fulfill({ status: 403 }),
    health: route => route.fulfill({ json: {
      ...status, stand_ins: [standIn, { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b23", name: "birch" }],
    } }),
  });
  await page.goto(membersPath);
  await refused;
  const { trigger, panel, entry, drawer } = recoveryControls(page);
  await expect(trigger).toHaveAccessibleName("Cluster status, 1 node down");
  await trigger.click();
  await expect(panel.getByText("Loading cluster overview…")).toHaveCount(0);
  await expect(panel.getByRole("link", { name: "Overview" })).toBeHidden();
  await expect(panel.getByRole("region", { name: "Capacity" })).toHaveCount(0);
  await expect(panel.getByText("Admins see more on the Cluster pages.")).toHaveCount(0);
  await expect(panel.getByRole("link")).toHaveCount(1);
  await expect(panel.getByRole("link")).toHaveAccessibleName("Back to projects");
  await expect(panel.getByRole("alert")).toHaveCount(0);
  await entry.click();
  await expect(drawer.getByText("Restored", { exact: true })).toBeVisible();
  await expect(drawer.getByText("Stand-ins", { exact: true })).toBeVisible();
  await expect(drawer.getByText("spruce, birch", { exact: true })).toBeVisible();
  await expect(drawer.getByRole("alert")).toHaveCount(0);
  expect(requests.filter(entry => entry.endsWith(statusPath) || entry.endsWith(adminPath)))
    .toEqual([`GET ${statusPath}`, `GET ${adminPath}`]);
});

for (const { width, colorScheme, file, surface, dot } of [
  { width: 1440, colorScheme: "light", file: "light-1440", surface: "rgb(255, 255, 255)", dot: "rgb(217, 160, 0)" },
  { width: 1440, colorScheme: "dark", file: "dark-1440", surface: "rgb(28, 30, 33)", dot: "rgb(253, 214, 99)" },
  { width: 320, colorScheme: "light", file: "narrow-320", surface: "rgb(255, 255, 255)", dot: "rgb(217, 160, 0)" },
]) {
  test(`F6 and A2 fit ${colorScheme} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 800 : 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await stubApi(page);
    await page.goto(overviewPath);
    const { banner, trigger, panel } = controls(page);
    await expect(trigger).toHaveAccessibleName("Cluster status, 1 node down");
    const ordered = [
      banner.getByRole("link", { name: "Nephos home" }),
      banner.getByRole("button", { name: "Services" }),
      banner.getByRole("button", { name: /^Switch project,/ }),
      trigger,
      banner.getByRole("button", { name: "Notifications" }),
      banner.getByRole("button", { name: /^Account,/ }),
    ];
    let right = 0;
    for (const control of ordered) {
      await expect(control).toBeVisible();
      const box = await control.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(right);
      right = box.x + box.width;
      await page.keyboard.press("Tab");
      await expect(control).toBeFocused();
    }
    expect(right).toBeLessThanOrEqual(width);
    expect(await banner.evaluate(element => element.scrollWidth)).toBe(width);
    expect(await page.locator("html").evaluate(element => element.scrollWidth)).toBe(width);
    await expect(trigger.locator(".cluster-menu-dot")).toHaveCSS("background-color", dot);
    // At 320 px the pill keeps only its status dot so the bar fits; the accessible name
    // still carries the state, and wider viewports keep the words.
    if (width === 320) {
      await expect(trigger.getByText("1 down", { exact: true })).toBeHidden();
      await expect(trigger.getByText("1 node down", { exact: true })).toBeHidden();
    } else {
      await expect(trigger.getByText("1 node down", { exact: true })).toBeVisible();
    }
    await ordered.at(-1).blur();
    await screenshot(page, `cluster-pill-${file}`);
    await trigger.click();
    await expect(panel.getByText("ridge-2 down", { exact: true })).toBeVisible();
    await expect(panel).toHaveCSS("background-color", surface);
    expect(await panel.evaluate(element => element.scrollWidth)).toBe(await panel.evaluate(element => element.clientWidth));
    const box = await panel.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    await screenshot(page, `cluster-panel-${file}`);
    await panel.getByRole("link", { name: "Back to projects" }).focus();
    await expect(panel.getByRole("link", { name: "Back to projects" })).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(trigger).toBeFocused();
  });
}

const restoredStatus = {
  ...status, voters_up: 3, leader: { ...leader, name: "forge-1" },
  stand_ins: [{ ...standIn, name: "atlas" }],
};

function recoveryControls(page) {
  const { banner, trigger, panel } = controls(page);
  return {
    banner, trigger, panel,
    entry: panel.getByRole("button", { name: "Control plane recovery" }),
    drawer: page.getByRole("dialog", { name: "Control plane recovery" }),
  };
}

test("T18 opens by keyboard and each dismissal returns focus to the recovery action", async ({ page }) => {
  const requests = await stubApi(page, { health: route => route.fulfill({ json: restoredStatus }) });
  await page.goto(membersPath);
  const { trigger, panel, entry, drawer } = recoveryControls(page);
  await expect(trigger).toHaveAccessibleName("Cluster status, 1 node down");
  await trigger.focus();
  await page.keyboard.press("ArrowDown");
  await expect(panel.getByRole("heading", { name: "Cluster", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(entry).toBeFocused();

  const close = drawer.getByRole("button", { name: "Close", exact: true });
  for (const dismiss of [
    () => page.keyboard.press("Escape"),
    () => page.keyboard.press("Enter"),
    async () => {
      await page.keyboard.press("Tab");
      await expect(close.last()).toBeFocused();
      await page.keyboard.press("Space");
    },
  ]) {
    await page.keyboard.press("Enter");
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveAccessibleDescription("Cluster availability");
    await expect(panel).toBeHidden();
    await expect(close.first()).toBeFocused();
    await dismiss();
    await expect(drawer).toBeHidden();
    await expect(entry).toBeFocused();
    await expect(page).toHaveURL(membersPath);
  }
  expect(requests.filter(entry => entry.endsWith(statusPath))).toEqual([`GET ${statusPath}`]);
  await page.reload();
  await expect(trigger).toHaveAccessibleName("Cluster status, 1 node down");
  await expect(drawer).toBeHidden();
  expect(requests.filter(entry => entry.endsWith(statusPath))).toEqual([`GET ${statusPath}`, `GET ${statusPath}`]);
  expect(requests.every(entry => entry.startsWith("GET "))).toBe(true);
});

for (const { width, scheme, surface } of [
  { width: 1440, scheme: "light", surface: "rgb(255, 255, 255)" },
  { width: 1440, scheme: "dark", surface: "rgb(28, 30, 33)" },
  { width: 320, scheme: "light", surface: "rgb(255, 255, 255)" },
]) {
  test(`T18 displays restored quorum at ${width}px in ${scheme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 800 : 900 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await stubApi(page, { health: route => route.fulfill({ json: restoredStatus }) });
    await page.goto(overviewPath);
    const { trigger, entry, drawer } = recoveryControls(page);
    await trigger.click();
    await entry.click();
    for (const label of ["Quorum", "Restored", "Leader", "forge-1", "Voters reachable", "3 of 3", "Stand-in", "atlas"]) {
      await expect(drawer.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(drawer.locator("dd > strong").filter({ hasText: /^Restored$/ })).toHaveCSS("font-weight", "600");
    await expect(drawer.getByText("Refresh resource state before repeating a write. A request made before the election may already have committed.")).toBeVisible();
    await expect(drawer).toHaveCSS("background-color", surface);
    const box = await drawer.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBe(width);
    expect(await drawer.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
    expect(await page.locator("html").evaluate(element => element.scrollWidth)).toBe(width);
    await screenshot(page, width === 320 ? "t18-narrow-320" : `t18-${scheme}-1440`);
  });
}

test("T18 retries a failed read and updates to the observed quorum-loss state", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const release = Promise.withResolvers();
  let reads = 0;
  const requests = await stubApi(page, {
    health: async route => {
      if (++reads === 1) return route.fulfill({ status: 503, headers: { "X-Request-Id": "t18-read-42" },
        json: { detail: "Internal diagnostic", request_id: "invalid id!" } });
      await release.promise;
      return route.fulfill({ json: {
        ...status, status: "read_only", quorum: "lost", leader: null, voters_up: 1, voters: 5, stand_ins: null,
      } });
    },
  });
  await page.goto(membersPath);
  const { trigger, entry, drawer } = recoveryControls(page);
  await expect(trigger).toHaveAccessibleName("Cluster status, Health unavailable");
  await trigger.click();
  await entry.click();
  const error = drawer.getByRole("alert");
  await expect(error).toContainText("Cluster status is unavailable.");
  await expect(error).toContainText("Request ID t18-read-42");
  await expect(drawer.getByText(/Internal diagnostic|invalid id!/)).toHaveCount(0);
  await expect(drawer.getByText("Voters reachable")).toHaveCount(0);
  await screenshot(page, "t18-read-failure");
  await drawer.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(drawer.getByRole("status")).toContainText("Checking cluster status");
  release.resolve();
  await expect(drawer.locator("dd > strong").filter({ hasText: /^Lost$/ })).toHaveCSS("font-weight", "600");
  await expect(drawer.getByText("No leader", { exact: true })).toBeVisible();
  await expect(drawer.getByText("1 of 5", { exact: true })).toBeVisible();
  await expect(drawer.getByText("Stand-in", { exact: true })).toHaveCount(0);
  await expect(drawer.getByText(/read-only.*Running Orbs stay up.*Wait for quorum/)).toBeVisible();
  await expect(drawer.getByText(/before the election/)).toHaveCount(0);
  expect(requests.filter(entry => entry.endsWith(statusPath))).toEqual([`GET ${statusPath}`, `GET ${statusPath}`]);
  expect(requests.filter(entry => entry.endsWith(adminPath))).toEqual([`GET ${adminPath}`]);
  expect(requests.every(entry => entry.startsWith("GET "))).toBe(true);
  await screenshot(page, "t18-quorum-lost");
});

test("a status permission refusal hides T18 and shows only the safe denial details", async ({ page }) => {
  await stubApi(page, {
    health: route => route.fulfill({ status: 403, json: { request_id: "recovery-denied-4" } }),
  });
  await page.goto(overviewPath);
  const { trigger, panel, entry } = recoveryControls(page);
  await expect(trigger).toHaveAccessibleName("Cluster status, Health unavailable");
  await trigger.click();
  const refusal = panel.getByRole("alert");
  await expect(refusal).toContainText("Access to control plane recovery was refused.");
  await expect(refusal).toContainText("Request ID recovery-denied-4");
  await expect(entry).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Retry health" })).toHaveCount(0);
});

test("a status refusal arriving in the open drawer keeps its dismissal available", async ({ page }) => {
  const releaseStatus = Promise.withResolvers();
  await stubApi(page, {
    isAdmin: false,
    health: async route => {
      await releaseStatus.promise;
      return route.fulfill({ status: 403, json: { request_id: "recovery-denied-late" } });
    },
  });
  await page.goto(membersPath);
  const { trigger, panel, entry, drawer } = recoveryControls(page);
  await expect(trigger).toHaveAccessibleName("Cluster status, Checking health");
  await trigger.click();
  await entry.click();
  await expect(drawer.getByRole("status")).toContainText("Checking cluster status");
  releaseStatus.resolve();
  const refusal = drawer.getByRole("alert");
  await expect(refusal).toContainText("Access to control plane recovery was refused.");
  await expect(refusal).toContainText("Request ID recovery-denied-late");
  await expect(drawer.getByRole("button", { name: "Retry" })).toHaveCount(0);
  await drawer.getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(panel.getByRole("alert")).toContainText("Request ID recovery-denied-late");
  await expect(entry).toHaveCount(0);
});
