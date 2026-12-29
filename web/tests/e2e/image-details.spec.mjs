// Exercises U15-A24 through the Images export with authorized reads and local actions.
/* global document, getComputedStyle, innerWidth, localStorage, navigator, URL, window */
import process from "node:process";
import { expect, test } from "@playwright/test";

const releaseId = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01";
const imageId = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02";
const fixtureId = number => `0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b${String(number).padStart(2, "0")}`;
const node = (number, name) => ({ id: fixtureId(number), name });
const sha256 = "a7".repeat(32);
const source = "https://cloud-images.example/ubuntu";
const release = {
  id: releaseId, family: "ubuntu", version: "24.04 LTS", architecture: "x86_64",
  size_bytes: 612 * 1048576, cloud_init: true, source_url: source, sha256,
  retired: false, refreshed_at: "2026-01-01T00:00:00Z", image_id: imageId,
  enabled: true, state: "ready",
};
const image = {
  id: imageId, release_id: releaseId, name: "Ubuntu Server", version: release.version,
  enabled: true, location: "node", node: node(3, "forge-1"), size_bytes: release.size_bytes,
  state: "ready", sha256, default_user: "ubuntu", linked_orbs: 12, usage_by_node: [],
  original_available: true, cached_on: [node(3, "forge-1"), node(4, "forge-2"), node(5, "hestia"), node(6, "atlas")],
  uploaded_at: "2026-01-01T00:00:00Z", etag: '"v1"',
};

async function mockImages(page, releases, images) {
  let admin = true;
  const mutations = [];
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    if (request.method() !== "GET") {
      mutations.push(request.method());
      return route.fulfill({ status: 405 });
    }
    const path = new URL(request.url()).pathname;
    if (path === "/api/v1/auth/session") return route.fulfill({ json: {
      auth: "session", is_admin: admin, expires_at: "2027-12-01T00:00:00Z",
      account: { id: node(7, "").id, username: "admin", display_name: "Test Operator", kind: "local" },
    } });
    if (path === "/api/v1/me") return route.fulfill({ json: {
      account: { id: node(7, "").id, username: "admin", display_name: "Test Operator", kind: "local",
        is_admin: admin, created_at: "2026-01-01T00:00:00Z",
        sign_in: { has_password: true, has_sso: false, sso_only: false } },
      project_limit: { created_projects: 0, over_limit: false }, can_create_projects: true,
    } });
    if (path === "/api/v1/cluster/status") return route.fulfill({ json: {
      quorum: "holds", voters_up: 3, voters: 3, nodes_up: 3, nodes: 4, status: "degraded",
      down: [{ node: node(6, "atlas"), since: "2026-01-01T00:00:00Z" }],
    } });
    if (path === "/api/v1/admin/image-catalog" || path === "/api/v1/admin/images") {
      if (!admin) return route.fulfill({ status: 403, json: { title: "Administrator access required" } });
      const items = path === "/api/v1/admin/images" ? images : releases;
      return route.fulfill({ json: { items, total_size: items.length } });
    }
    return route.fulfill({ status: 404 });
  });
  return { mutations, revoke: () => { admin = false; } };
}

test("A24 opens from the image name, restores focus, and fits both themes and narrow widths", async ({ page }) => {
  const releases = [release, ...[
    ["ubuntu", "22.04 LTS", 598], ["debian", "13", 402], ["rocky", "10", 540],
    ["alpine", "3.22", 58], ["fedora", "43", 470], ["almalinux", "9", 410],
  ].map(([family, version, size], index) => ({
    ...release, id: fixtureId(index + 10), family, version, size_bytes: size * 1048576,
    enabled: false, state: null, image_id: null,
  }))];
  const { mutations } = await mockImages(page, releases, [image]);
  await page.addInitScript(() => {
    localStorage.setItem("nephos.theme", "light");
    window.open = url => { document.documentElement.dataset.openedSource = url; };
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async value => { document.documentElement.dataset.copiedDigest = value; },
    } });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/admin/images/");

  const trigger = page.getByRole("button", { name: "Ubuntu Server 24.04 LTS", exact: true });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const details = page.getByRole("dialog", { name: "Ubuntu Server 24.04 LTS" });
  const close = details.getByRole("button", { name: "Close", exact: true });
  const viewSource = details.getByRole("button", { name: "View source" });
  const copy = details.getByRole("button", { name: "Copy SHA-256" });
  const done = details.getByRole("button", { name: "Done" });
  await expect(close).toBeFocused();
  for (const value of ["Ready", "x86_64", "612 MiB", "Supported", "ubuntu", "12",
    "forge-1, forge-2, hestia, atlas", "Verified at download", "cloud-images.example"]) {
    await expect(details.getByText(value, { exact: true })).toBeVisible();
  }

  const evidence = process.env.A24_EVIDENCE_DIR;
  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: ".image-details dt" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts.some(font => font.familyName.startsWith("Inter") && font.isCustomFont && font.glyphCount > 0)).toBe(true);
  if (evidence) await page.screenshot({ path: `${evidence}/light-1440.png` });
  const light = await details.evaluate(element => getComputedStyle(element).backgroundColor);
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  expect(await details.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(light);
  if (evidence) await page.screenshot({ path: `${evidence}/dark-1440.png` });

  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await details.evaluate(element => element.scrollWidth <= element.clientWidth &&
      element.getBoundingClientRect().right <= innerWidth &&
      [...element.querySelectorAll("dd")].every(value => value.scrollWidth <= value.clientWidth))).toBe(true);
  }
  await expect(done).toBeInViewport();
  if (evidence) await page.screenshot({ path: `${evidence}/dark-320.png` });

  await page.setViewportSize({ width: 320, height: 568 });
  await page.keyboard.press("Tab");
  await expect(viewSource).toBeFocused();
  await expect(viewSource).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("data-opened-source", source);
  await page.keyboard.press("Tab");
  await expect(copy).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("data-copied-digest", sha256);
  await expect(details.getByRole("status").getByText("SHA-256 copied.")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(done).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();

  await trigger.click();
  await page.reload();
  await expect(trigger).toBeVisible();
  await expect(details).toHaveCount(0);
  expect(mutations).toEqual([]);
});

test("A24 reflects different catalog data, reports a clipboard refusal, and respects read denial", async ({ page }) => {
  const digest = "13".repeat(32);
  const access = await mockImages(page, [{
    ...release, family: "debian", architecture: "aarch64", version: "13", size_bytes: 403 * 1048576,
    cloud_init: false, source_url: "https://cdimage.example/debian", sha256: digest,
    image_id: null, state: null, enabled: false, eol_at: "2029-06-30T00:00:00Z",
  }], [{
    ...image, id: node(7, "").id, release_id: null, name: "Lab appliance", version: "2",
    location: "nas", original_available: false, cached_on: [], state: "failed",
    linked_orbs: 0, sha256: null,
  }]);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: async () => { throw new Error("Clipboard denied"); },
    } });
  });
  await page.goto("/admin/images/");
  const filter = page.getByRole("textbox", { name: "Filter images" });
  await filter.fill("debian");
  const debian = page.getByRole("button", { name: "Debian 13" });
  await debian.click();
  const details = page.getByRole("dialog");
  for (const value of ["Available", "aarch64", "403 MiB", "Not supported", "Catalog checksum",
    "30 Jun 2029", "cdimage.example", "Not downloaded"]) {
    await expect(details.getByText(value, { exact: true })).toBeVisible();
  }
  await details.getByRole("button", { name: "Copy SHA-256" }).click();
  await expect(details.getByRole("alert")).toContainText("Could not copy SHA-256");
  await details.getByRole("button", { name: "Close", exact: true }).click();
  await expect(debian).toBeFocused();
  await expect(filter).toHaveValue("debian");
  await filter.clear();

  await page.getByRole("button", { name: "Lab appliance 2", exact: true }).click();
  await expect(details.getByText("Failed", { exact: true })).toBeVisible();
  await expect(details.getByText("Shared image library (unavailable)")).toBeVisible();
  await expect(details.getByRole("button", { name: "View source" })).toHaveCount(0);
  await expect(details.getByRole("button", { name: "Copy SHA-256" })).toHaveCount(0);

  access.revoke();
  await page.reload();
  await expect(page.getByText("Only administrators can manage images.")).toBeVisible();
  await expect(debian).toHaveCount(0);
  await expect(details).toHaveCount(0);
  expect(access.mutations).toEqual([]);
});

test("A24 follows a release as its download completes and returns focus to the image", async ({ page }) => {
  const releases = [{ ...release, image_id: null, enabled: false, state: null }];
  const images = [];
  await mockImages(page, releases, images);
  const download = {
    id: fixtureId(8), kind: "image.enable", state: "running", progress_pct: 62,
    target: { type: "image", id: imageId }, steps: [],
    created_by: node(7, "Test Operator"), created_at: "2026-01-01T00:00:00Z",
  };
  const { promise: completion, resolve: finishDownload } = Promise.withResolvers();
  await page.route("**/api/v1/admin/image-destinations?**", route => route.fulfill({ json: {
    items: [{ location: "node", node: image.node, available: true, recommended: true }], total_size: 1,
  } }));
  await page.route(`**/api/v1/admin/image-catalog/${releaseId}/enable`, route =>
    route.fulfill({ status: 202, json: download }));
  await page.route(`**/api/v1/operations/${download.id}`, async route => {
    await completion;
    releases[0] = release;
    images.push({ ...image, name: "Downloaded Ubuntu" });
    await route.fulfill({ json: { ...download, state: "succeeded", progress_pct: 100 } });
  });

  await page.goto("/admin/images/");
  await page.getByRole("button", { name: "Enable", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Enable", exact: true }).click();
  await page.getByRole("button", { name: "Ubuntu Server 24.04 LTS", exact: true }).click();
  const details = page.getByRole("dialog");
  await expect(details.getByText("Downloading 62%", { exact: true })).toBeVisible();
  await expect(details.getByRole("button", { name: "Close", exact: true })).toBeFocused();

  finishDownload();
  await expect(details).toHaveAccessibleName("Downloaded Ubuntu 24.04 LTS");
  await expect(details.getByText("Verified at download", { exact: true })).toBeVisible();
  await expect(details.getByRole("button", { name: "Close", exact: true })).toBeFocused();
  await details.getByRole("button", { name: "Done" }).click();
  await expect(details).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Downloaded Ubuntu 24.04 LTS", exact: true })).toBeFocused();
});
