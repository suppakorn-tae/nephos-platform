// Exercises catalog actions through the dashboard static export with synthetic API responses.
/* global document, getComputedStyle, innerWidth */
import { env } from "node:process";
import { test, expect } from "@playwright/test";
const account = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", username: "admin", display_name: "Admin", kind: "local" };
const small = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", series: "z2", name: "small", full_name: "z2.small", millivcpu: 1000, ram_mib: 1024, workload_count: 3, etag: '"v1"' };
const micro = { ...small, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b03", name: "micro", full_name: "z2.micro", millivcpu: 250, ram_mib: 512, workload_count: 0 };
async function captureEdit(page, name) {
  if (!env.A58_EVIDENCE_DIR) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${env.A58_EVIDENCE_DIR}/${name}.png` });
}
test("catalog, create, stale edit and in-use refusal", async ({ page }) => {
  let rows = [small, micro]; let stale = true; let lists = 0; let deletes = 0; const posts = []; const patches = [];
  const { promise: holdRefresh, resolve: releaseRefresh } = Promise.withResolvers();
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: true, expires_at: "2028-01-01T00:00:00Z", account } }));
  await page.route("**/api/v1/sizes**", async route => {
    lists++;
    if (patches.length === 1) await holdRefresh;
    return route.fulfill({ json: { items: rows, total_size: rows.length } });
  });
  await page.route("**/api/v1/admin/sizes**", route => { const req = route.request();
    if (req.method() === "POST") { posts.push({ body: req.postDataJSON(), key: req.headers()["idempotency-key"] }); const body = req.postDataJSON(); const created = { ...micro, ...body, id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b04", full_name: `${body.series}.${body.name}` }; rows = [...rows, created]; return route.fulfill({ status: 201, json: created }); }
    if (req.method() === "PATCH") { patches.push({ body: req.postDataJSON(), tag: req.headers()["if-match"], mediaType: req.headers()["content-type"] }); if (stale) { stale = false; rows = rows.map(r => r.id === small.id ? { ...r, millivcpu: 1500, ram_mib: 1536, etag: '"v2"' } : r); return route.fulfill({ status: 412, json: {} }); } rows = rows.map(r => r.id === small.id ? { ...r, ...req.postDataJSON(), etag: '"v3"' } : r); return route.fulfill({ json: rows[0] }); }
    deletes++; return route.fulfill({ status: 409, json: {} }); });
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto("/admin/sizes/");
  await expect(page.getByText("z2.small", { exact: true })).toBeVisible(); await expect(page.getByText("0.25", { exact: true })).toBeVisible(); await expect(page.getByText("512 MiB", { exact: true })).toBeVisible(); await expect(page.getByText("Spark and Cube only")).toBeVisible();
  await page.screenshot({ path: "/tmp/dex-forge/runs/U14-A15/light-1440.png", fullPage: true });
  await page.getByRole("button", { name: "Add series" }).click(); await page.getByLabel("Series", { exact: true }).last().fill("p3"); await page.getByLabel("Name", { exact: true }).fill("nano"); await page.getByLabel("CPU (millicpu)").fill("125"); await page.getByLabel("RAM (MiB)").fill("256");
  await page.screenshot({ path: "/tmp/dex-forge/runs/U14-A15/create.png", fullPage: true }); await page.getByRole("button", { name: "Create size" }).click(); await expect(page.getByText("p3.nano")).toBeVisible();
  expect(posts).toHaveLength(1); expect(posts[0].key).toBeTruthy(); expect(posts[0].body).toEqual({ series: "p3", name: "nano", millivcpu: 125, ram_mib: 256 });
  await page.getByRole("button", { name: "Edit z2.small" }).click();
  const editor = page.getByRole("dialog", { name: "Edit size" });
  const save = editor.getByRole("button", { name: "Save size" });
  await editor.getByLabel("RAM (MiB)").fill("2048");
  await save.click();
  try {
    await expect(editor.getByRole("button", { name: "Saving…" })).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(editor).toBeVisible();
  } finally {
    releaseRefresh();
  }
  await expect(editor.getByText(/This size changed/)).toBeVisible();
  await expect(editor.getByText("Latest saved values · 1.5 vCPU · 1536 MiB RAM")).toBeVisible();
  await expect(editor.locator(".edit-size-feedback")).toBeFocused();
  await expect(editor.getByLabel(/vCPU/)).toHaveValue("1.5");
  await expect(editor.getByLabel("RAM (MiB)")).toHaveValue("2048");
  expect(lists).toBeGreaterThanOrEqual(3);
  expect(patches).toHaveLength(1);
  await captureEdit(page, "412-review");
  await save.click();
  await expect(editor).toHaveCount(0);
  await expect(page.getByText("2 GiB")).toBeVisible();
  expect(patches).toEqual(['"v1"', '"v2"'].map(tag => ({ body: { ram_mib: 2048 }, tag, mediaType: "application/merge-patch+json" })));
  await page.getByRole("button", { name: "Delete z2.small" }).click(); await expect(page.getByRole("button", { name: "Delete size", exact: true })).toBeDisabled(); await expect(page.getByText(/3 workloads use this size/)).toBeVisible(); expect(deletes).toBe(0);
  await page.screenshot({ path: "/tmp/dex-forge/runs/U14-A15/in-use.png", fullPage: true }); await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; }); await page.screenshot({ path: "/tmp/dex-forge/runs/U14-A15/dark-1440.png", fullPage: true }); await page.setViewportSize({ width: 320, height: 900 }); await page.screenshot({ path: "/tmp/dex-forge/runs/U14-A15/narrow-320.png", fullPage: true }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});
test("non-admins can read but cannot mutate", async ({ page }) => {
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: false, expires_at: "2028-01-01T00:00:00Z", account } })); await page.route("**/api/v1/sizes**", route => route.fulfill({ json: { items: [small], total_size: 1 } }));
  await page.goto("/admin/sizes/"); await expect(page.getByText("z2.small", { exact: true })).toBeVisible(); await expect(page.getByText("Only administrators can change sizes.")).toBeVisible(); await expect(page.getByRole("button", { name: "Add size" })).toBeDisabled(); await expect(page.getByRole("button", { name: "Edit z2.small" })).toBeDisabled(); await expect(page.getByRole("button", { name: "Delete z2.small" })).toBeDisabled();
});
test("validation focuses the rejected field and delete conflict stays open", async ({ page }) => {
  let count = 0;
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: true, expires_at: "2028-01-01T00:00:00Z", account } }));
  await page.route("**/api/v1/sizes**", route => route.fulfill({ json: { items: [micro], total_size: 1 } }));
  await page.route("**/api/v1/admin/sizes**", route => { count++; return route.request().method() === "PATCH" ? route.fulfill({ status: 422, contentType: "application/problem+json", body: JSON.stringify({ violations: [{ field: "/ram_mib", code: "invalid", message: "RAM is unavailable." }] }) }) : route.fulfill({ status: 409, json: {} }); });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin/sizes/"); await page.getByRole("button", { name: "Edit z2.micro" }).click(); await page.getByLabel("RAM (MiB)").fill("768"); await page.getByRole("button", { name: "Save size" }).click();
  await expect(page.getByText("RAM is unavailable.")).toBeVisible();
  await expect(page.getByLabel("RAM (MiB)")).toBeFocused();
  await expect(page.getByLabel("RAM (MiB)")).toHaveValue("768");
  await expect(page.getByRole("dialog", { name: "Edit size" }).getByLabel(/vCPU/)).toHaveValue("0.25");
  await captureEdit(page, "rejection");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Delete z2.micro" }).click(); await page.getByRole("button", { name: "Delete size", exact: true }).click(); await expect(page.getByText(/Cannot delete z2.micro/)).toBeVisible(); await expect(page.getByRole("button", { name: "Delete size", exact: true })).toBeVisible(); expect(count).toBe(2);
});

test("A58 keyboard, responsive themes, permission loss and reload", async ({ page }) => {
  let admin = true;
  let items = [{ ...small, name: "medium", full_name: "z2.medium", millivcpu: 2000, ram_mib: 4096, workload_count: 8 }, micro];
  const writes = [];
  await page.route("**/api/v1/auth/session", route => route.fulfill({ json: { auth: "session", is_admin: admin, expires_at: "2028-01-01T00:00:00Z", account } }));
  await page.route("**/api/v1/sizes**", route => route.fulfill({ json: { items, total_size: items.length } }));
  await page.route("**/api/v1/admin/sizes**", route => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ status: 403, json: {} });
  });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin/sizes/");
  const trigger = page.getByRole("button", { name: "Edit z2.medium" });
  const editor = page.getByRole("dialog", { name: "Edit size" });
  const close = editor.getByRole("button", { name: "Close" });
  const cancel = editor.getByRole("button", { name: "Cancel" });
  const save = editor.getByRole("button", { name: "Save size" });
  const cpu = editor.getByLabel(/vCPU/);
  const ram = editor.getByLabel("RAM (MiB)");
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(editor.getByText("z2.medium")).toBeVisible();
  await expect(editor.getByText("Orbs using it")).toBeVisible();
  await expect(editor.getByText("8", { exact: true })).toBeVisible();
  await expect(editor.getByText(/Existing Orbs keep their current allocation/)).toBeVisible();
  await expect(close).toBeFocused();
  for (const control of [cpu, ram, cancel, save]) {
    await page.keyboard.press("Tab");
    await expect(control).toBeFocused();
  }
  await expect(cpu).toHaveValue("2");
  await expect(ram).toHaveValue("4096");
  await ram.fill("6144");
  await close.focus();
  expect(await editor.boundingBox()).toEqual({ x: 920, y: 48, width: 520, height: 852 });
  expect(await cpu.boundingBox()).toMatchObject({ x: 945, width: 471, height: 32 });
  await captureEdit(page, "light-1440");

  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  const { root } = await cdp.send("DOM.getDocument");
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#edit-size-title" });
  const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
  expect(fonts).toEqual(expect.arrayContaining([expect.objectContaining({ familyName: expect.stringMatching(/^Inter(?: Variable)?$/), isCustomFont: true })]));
  await cdp.detach();

  const light = await editor.evaluate(element => getComputedStyle(element).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => editor.evaluate(element => getComputedStyle(element).backgroundColor)).not.toBe(light);
  await captureEdit(page, "dark-1440");
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await editor.evaluate(element => element.scrollWidth <= element.clientWidth)).toBeTruthy();
    for (const control of [cancel, save]) {
      const box = await control.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(800);
    }
  }
  expect(await editor.boundingBox()).toEqual({ x: 0, y: 48, width: 320, height: 752 });
  await captureEdit(page, "dark-320");
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(() => editor.evaluate(element => getComputedStyle(element).backgroundColor)).toBe(light);
  await captureEdit(page, "light-320");
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await cancel.click();
  await expect(trigger).toBeFocused();
  expect(writes).toEqual([]);

  await page.setViewportSize({ width: 1440, height: 900 });
  await trigger.click();
  await cpu.fill(".1251");
  await save.click();
  await expect(cpu).toBeFocused();
  await expect(cpu).toHaveAttribute("aria-invalid", "true");
  expect(writes).toEqual([]);
  await cpu.fill(".125");
  await ram.fill("6144");
  admin = false;
  await save.click();
  await expect(editor.getByRole("alert")).toHaveText("Only administrators can change sizes. Your draft is preserved.");
  await expect(editor.locator(".edit-size-feedback")).toBeFocused();
  await expect(cpu).toHaveValue(".125");
  await expect(ram).toHaveValue("6144");
  await expect(save).toBeDisabled();
  await captureEdit(page, "permission");
  await cpu.press("Enter");
  expect(writes).toEqual([{ millivcpu: 125, ram_mib: 6144 }]);
  await page.keyboard.press("Escape");
  await expect(page.getByPlaceholder("Filter sizes")).toBeFocused();

  items = [micro];
  await page.reload();
  const alternateTrigger = page.getByRole("button", { name: "Edit z2.micro" });
  await expect(alternateTrigger).toBeDisabled();
  await expect(editor).toHaveCount(0);
  expect(writes).toHaveLength(1);
  admin = true;
  await page.reload();
  await alternateTrigger.click();
  await expect(editor.getByText("z2.micro")).toBeVisible();
  await expect(editor.getByText("0", { exact: true })).toBeVisible();
  await expect(cpu).toHaveValue("0.25");
  await expect(ram).toHaveValue("512");
  await ram.fill("1024");
  await page.reload();
  await expect(alternateTrigger).toBeEnabled();
  await expect(editor).toHaveCount(0);
  expect(writes).toHaveLength(1);
});
