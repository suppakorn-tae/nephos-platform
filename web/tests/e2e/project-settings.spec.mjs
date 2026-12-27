// Exercises O15 through the static export with scoped reads and conditional writes.
import { URL } from "node:url";
import process from "node:process";
import { mkdir } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const projectId = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const path = "/project/settings/?project=" + projectId;
const endpoint = "/api/v1/projects/" + projectId;
const sessionPath = "/api/v1/auth/session";
const date = "2026-12-26T09:00:00Z";
const emptyCounts = { orbs: { total: 0 }, sparks: { total: 0 }, cubes: { total: 0 }, volumes: { total: 0 },
  backups: { total: 0 }, alerts: { total: 0 }, vpcs: { total: 0 } };
const sampleCounts = { ...emptyCounts, orbs: { total: 6 }, vpcs: { total: 3 } };
const account = { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", kind: "local", username: "taylor", display_name: "Taylor Kim" };

async function stubApi(page, overrides = {}) {
  const fixture = {
    project: { id: projectId, name: "ml", description: "Model training", my_role: "owner", created_at: date },
    counts: sampleCounts, etag: '"project-1"', projectStatus: 200, ...overrides,
  };
  const calls = [];
  const writes = [];
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();
    calls.push([method, pathname]);
    if (method !== "GET") {
      const headers = request.headers();
      const write = { method, pathname, etag: headers["if-match"], csrf: headers["x-csrf-token"],
        contentType: headers["content-type"], body: request.postDataJSON() };
      writes.push(write);
      if (pathname === endpoint && method === "PATCH") {
        if (fixture.patch) return route.fulfill(await fixture.patch(write));
        fixture.project = { ...fixture.project, ...write.body };
        fixture.etag = '"saved"';
        return route.fulfill({ headers: { ETag: fixture.etag }, json: fixture.project });
      }
      if (pathname === endpoint && method === "DELETE") {
        if (fixture.delete) return route.fulfill(await fixture.delete());
        fixture.projectStatus = 404;
        return route.fulfill({ status: 204 });
      }
      return route.fulfill({ status: 405, json: {} });
    }
    if (pathname === endpoint) return route.fulfill({ status: fixture.projectStatus,
      headers: fixture.etag ? { ETag: fixture.etag } : {}, json: fixture.project });
    if (pathname === endpoint + "/summary") return route.fulfill({ json: {
      project: fixture.project, counts: fixture.counts, quotas: { project_id: projectId, lines: [] },
    } });
    if (pathname === "/api/v1/me" && fixture.meUnavailable) return route.fulfill({ status: 503, json: {} });
    if (pathname === "/api/v1/me") return route.fulfill({ json: { account: { ...account, is_admin: false, created_at: date },
      project_limit: { max_projects: 5, created_projects: 1, over_limit: false }, can_create_projects: true } });
    if (pathname === sessionPath) return route.fulfill({ json: { account, is_admin: false, auth: "session",
      expires_at: "2030-01-01T00:00:00Z", csrf_token: "settings-test-token" } });
    if (pathname === "/api/v1/projects") return route.fulfill({ json: { items: [], total_size: 0 } });
    return route.fulfill({ status: 404, json: {} });
  });
  return { fixture, calls, writes };
}

const name = page => page.getByRole("textbox", { name: "Project name", exact: true });
const description = page => page.getByRole("textbox", { name: /^Description/ });
const save = page => page.getByRole("button", { name: "Save", exact: true });
const remove = page => page.getByRole("button", { name: "Delete project", exact: true });
const dialog = page => page.getByRole("alertdialog");
const sessionReads = calls => calls.filter(([method, pathname]) => method === "GET" && pathname === sessionPath);
const problem = (status, violations = []) => ({ status, contentType: "application/problem+json", json: { violations } });

test("the read fills General and the delete guard uses live resource counts", async ({ page }) => {
  const { fixture, calls, writes } = await stubApi(page);
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await expect(page.getByRole("region", { name: "General" })).toBeVisible();
  await expect(name(page)).toHaveValue("ml");
  await expect(name(page)).toHaveAccessibleDescription("Used in DNS names. Renaming doesn't rename Orbs.");
  await expect(description(page)).toHaveValue("Model training");
  await expect(page.getByText("Delete every Orb, volume, VPC and backup in ml first. This can't be undone.")).toBeVisible();
  await expect(remove(page)).toBeEnabled();
  await expect(remove(page)).toHaveAccessibleDescription("ml still has 6 Orbs and 3 VPCs.");
  expect(calls).toEqual(expect.arrayContaining([["GET", endpoint], ["GET", endpoint + "/summary"]]));

  fixture.counts = { ...emptyCounts, volumes: { total: 1 }, backups: { total: 2 } };
  await page.reload();
  await expect(remove(page)).toHaveAccessibleDescription("ml still has 1 volume and 2 backups.");
  fixture.counts = { orbs: { total: 0 }, volumes: { total: 0 }, backups: { total: 0 } };
  await page.reload();
  await expect(remove(page)).toBeEnabled();
  await expect(remove(page)).toHaveAccessibleDescription("Project resource counts are unavailable.");
  expect(sessionReads(calls)).toHaveLength(0);
  expect(writes).toEqual([]);
});

test("a missing version blocks deletion and an unavailable limit leaves truthful copy", async ({ page }) => {
  const { writes } = await stubApi(page, { counts: emptyCounts, etag: null, meUnavailable: true });
  await page.goto(path);
  await expect(remove(page)).toBeDisabled();
  await expect(remove(page)).toHaveAccessibleDescription(/Refresh project settings.*ml is empty\./);
  await remove(page).focus();
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("Save submits one ETagged merge patch with only changed fields after reading the session", async ({ page }) => {
  const { fixture, calls, writes } = await stubApi(page);
  let finish;
  const response = new Promise(resolve => { finish = resolve; });
  fixture.patch = () => response;
  await page.goto(path);
  await expect(save(page)).toBeDisabled();
  await name(page).fill("observatory");
  await save(page).click();
  const saving = page.getByRole("button", { name: "Saving…" });
  await expect(saving).toHaveAttribute("aria-busy", "true");
  await page.keyboard.press("Enter");
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toEqual({ method: "PATCH", pathname: endpoint, etag: '"project-1"', csrf: "settings-test-token",
    contentType: "application/merge-patch+json", body: { name: "observatory" } });
  expect(calls.indexOf(sessionReads(calls)[0])).toBeLessThan(calls.findIndex(([method]) => method === "PATCH"));
  finish({ headers: { ETag: '"project-2"' }, json: { ...fixture.project, name: "observatory" } });
  await expect(page.getByText("Project settings saved.")).toBeVisible();
  await expect(save(page)).toBeDisabled();
  await expect(remove(page)).toHaveAccessibleDescription("observatory still has 6 Orbs and 3 VPCs.");
  expect(writes).toHaveLength(1);
  expect(sessionReads(calls)).toHaveLength(1);
});

test("422 places messages next to the rejected fields and focuses the first invalid field", async ({ page }) => {
  const violation = (field, message) => ({ field, message, code: "INVALID_ARGUMENT" });
  const { writes } = await stubApi(page, { patch: () => problem(422, [violation("/description", "Description is too long."),
    violation("/name", "Use lowercase letters for the project name.")]) });
  await page.goto(path);
  await name(page).fill("Bad Name");
  await description(page).fill("Keep this draft");
  await save(page).click();
  await expect(name(page)).toBeFocused();
  await expect(name(page)).toHaveAccessibleDescription(/Use lowercase letters for the project name/);
  await expect(description(page)).toHaveAccessibleDescription("Description is too long.");
  await expect(name(page)).toHaveValue("Bad Name");
  await expect(description(page)).toHaveValue("Keep this draft");
  await name(page).fill("valid-name");
  await expect(name(page)).not.toHaveAttribute("aria-invalid");
  await expect(description(page)).toHaveAttribute("aria-invalid", "true");
  expect(writes).toHaveLength(1);
});

for (const [status, message] of [[403, "You don’t have permission to save"], [409, "These changes conflict"]]) {
  test(`a ${status} save refusal leaves the draft editable`, async ({ page }) => {
    const { writes } = await stubApi(page, { patch: () => problem(status) });
    await page.goto(path);
    await description(page).fill("Draft description");
    await save(page).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(message);
    await expect(description(page)).toHaveValue("Draft description");
    await expect(description(page)).toBeEditable();
    await expect(save(page)).toBeEnabled();
    expect(writes).toHaveLength(1);
  });
}

test("a 412 keeps the edited field and refreshes the other values, counts and If-Match", async ({ page }) => {
  const { fixture, calls, writes } = await stubApi(page);
  fixture.patch = ({ body }) => {
    if (writes.length === 1) {
      fixture.project = { ...fixture.project, name: "other-name", description: "Updated elsewhere" };
      fixture.etag = '"project-2"';
      fixture.counts = emptyCounts;
      return problem(412);
    }
    return { headers: { ETag: '"project-3"' }, json: { ...fixture.project, ...body } };
  };
  await page.goto(path);
  await name(page).fill("my-draft");
  await save(page).click();
  await expect(page.getByText(/Project settings changed while you were editing/)).toBeVisible();
  await expect(name(page)).toHaveValue("my-draft");
  await expect(description(page)).toHaveValue("Updated elsewhere");
  await expect(remove(page)).toHaveAccessibleDescription("other-name is empty. Deleting it frees one of your 5 projects.");
  expect(calls.filter(([method, pathname]) => method === "GET" && pathname === endpoint)).toHaveLength(2);
  expect(writes).toHaveLength(1);
  await save(page).click();
  await expect(page.getByText("Project settings saved.")).toBeVisible();
  expect(writes.map(({ body, etag }) => [body, etag])).toEqual([
    [{ name: "my-draft" }, '"project-1"'], [{ name: "my-draft" }, '"project-2"'],
  ]);
  expect(sessionReads(calls)).toHaveLength(1);
});

test("only an explicit confirmation deletes an empty project and returns to Projects", async ({ page }) => {
  const { calls, writes } = await stubApi(page, { counts: emptyCounts });
  await page.goto(path);
  await expect(remove(page)).toHaveAccessibleDescription("ml is empty. Deleting it frees one of your 5 projects.");
  await remove(page).click();
  await expect(dialog(page)).toHaveAccessibleName("Delete ml?");
  await expect(dialog(page).getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.reload();
  await expect(dialog(page)).toHaveCount(0);
  await remove(page).click();
  await page.keyboard.press("Escape");
  await expect(remove(page)).toBeFocused();
  expect(writes).toEqual([]);
  await remove(page).click();
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await expect(remove(page)).toBeFocused();
  expect(writes).toEqual([]);
  expect(sessionReads(calls)).toHaveLength(0);
  await page.keyboard.press("Enter");
  const input = dialog(page).getByLabel("Type ml to confirm");
  const confirm = dialog(page).getByRole("button", { name: "Delete ml" });
  await expect(confirm).toBeDisabled();
  await input.fill("ML");
  await input.press("Enter");
  await expect(confirm).toBeDisabled();
  await input.fill("ml ");
  await expect(confirm).toBeDisabled();
  expect(writes).toEqual([]);
  await input.fill("ml");
  await expect(confirm).toBeEnabled();
  await input.press("Enter");
  await expect(page).toHaveURL("/projects/");
  expect(writes).toEqual([{ method: "DELETE", pathname: endpoint, etag: '"project-1"', csrf: "settings-test-token",
    contentType: undefined, body: null }]);
});

for (const [status, message] of [[403, "You don’t have permission to delete"], [404, "This project is no longer available"],
  [409, "The project can’t be deleted while it still has resources"], [412, "The project changed before it could be deleted"]]) {
  test(`a ${status} delete refusal stays visible in the dialog`, async ({ page }) => {
    const { fixture, calls, writes } = await stubApi(page, { counts: emptyCounts, delete: () => problem(status) });
    await page.goto(path);
    await remove(page).click();
    await dialog(page).getByLabel("Type ml to confirm").fill("ml");
    await dialog(page).getByRole("button", { name: "Delete ml" }).click();
    await expect(dialog(page).getByRole("alert")).toContainText(message);
    await expect(page).toHaveURL(path);
    expect(writes).toHaveLength(1);
    expect(fixture.projectStatus).toBe(200);
    if (status === 412) {
      expect(calls.filter(([method, pathname]) => method === "GET" && pathname === endpoint)).toHaveLength(2);
      await expect(dialog(page).getByRole("alert")).toContainText("Review the current project and resources");
    }
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(name(page)).toHaveValue("ml");
  });
}

test("a 412 with new resources keeps the confirmation error until dismissed", async ({ page }) => {
  const { fixture } = await stubApi(page, { counts: emptyCounts });
  fixture.delete = () => { fixture.counts = sampleCounts; return problem(412); };
  await page.goto(path);
  await remove(page).click();
  await dialog(page).getByLabel("Type ml to confirm").fill("ml");
  await dialog(page).getByRole("button", { name: "Delete ml" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("Review the current project and resources");
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await remove(page).click();
  await expect(dialog(page)).toHaveAccessibleName("Project still in use");
});

test("a non-owner sees the live values and both unavailable actions explain the permission", async ({ page }) => {
  const { fixture, writes } = await stubApi(page, { counts: emptyCounts });
  fixture.project = { ...fixture.project, name: "shared-lab", description: "Read-only values", my_role: "viewer" };
  await page.goto(path);
  await expect(name(page)).toHaveValue("shared-lab");
  await expect(description(page)).toHaveValue("Read-only values");
  await expect(name(page)).not.toBeEditable();
  await expect(description(page)).not.toBeEditable();
  await expect(page.getByText("Only owners can change these.")).toBeVisible();
  for (const button of [save(page), remove(page)]) {
    await expect(button).toBeDisabled();
    await expect(button).toHaveAccessibleDescription(/Only owners can change these\./);
    await button.focus();
    await page.keyboard.press("Enter");
  }
  await expect(dialog(page)).toHaveCount(0);
  expect(writes).toEqual([]);
});

for (const [scheme, background] of [["light", "rgb(255, 255, 255)"], ["dark", "rgb(28, 30, 33)"]]) {
  test(`the ${scheme} screen preserves order and fits at desktop and 320px`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await stubApi(page, { counts: emptyCounts });
    await page.goto(path);
    await expect(page.getByRole("region", { name: "General" })).toHaveCSS("background-color", background);
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(width);
      await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Project", exact: true }).focus();
      for (const control of [name(page), description(page), save(page), remove(page)]) {
        await page.keyboard.press("Tab");
        await expect(control).toBeFocused();
        await expect(control).toHaveCSS("outline-style", "solid");
      }
    }
    await page.keyboard.press("Enter");
    await expect(dialog(page)).toHaveCSS("background-color", background);
    await expect(dialog(page).getByRole("button", { name: "Delete ml" })).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(remove(page)).toBeFocused();
  });
}


test("capture delete confirmation states and responsive themes", async ({ page }) => {
  const output = process.env.O16_SCREENSHOT_DIR;
  if (output) await mkdir(output, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await stubApi(page, { counts: emptyCounts });
  await page.goto(path);
  await remove(page).click();
  const input = dialog(page).getByLabel("Type ml to confirm");
  const confirm = dialog(page).getByRole("button", { name: "Delete ml" });
  await expect(confirm).toBeDisabled();
  if (output) await page.screenshot({ path: `${output}/dialog-empty.png` });
  await input.fill("wrong");
  await expect(confirm).toBeDisabled();
  if (output) await page.screenshot({ path: `${output}/dialog-wrong.png` });
  await input.fill("ml");
  await expect(confirm).toBeEnabled();
  if (output) await page.screenshot({ path: `${output}/dialog-correct.png` });
  await page.emulateMedia({ colorScheme: "dark" });
  if (output) await page.screenshot({ path: `${output}/dialog-dark-1440.png` });
  await page.setViewportSize({ width: 320, height: 900 });
  await expect.poll(() => page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
  if (output) await page.screenshot({ path: `${output}/dialog-narrow-320.png` });
});


test("O30 compares available counts, restores focus and never writes", async ({ page }) => {
  const output = process.env.O30_SCREENSHOT_DIR;
  if (output) await mkdir(output, { recursive: true });
  const { fixture, writes } = await stubApi(page, { counts: { ...emptyCounts, orbs: { total: 6 },
    volumes: { total: 5 }, vpcs: { total: 4 }, backups: { total: 2 } } });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(path);
  await remove(page).focus();
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toHaveAccessibleName("Project still in use");
  await expect(dialog(page)).toHaveAccessibleDescription("Delete or move the project resources first. Deleting a project requires an empty project.");
  const rows = dialog(page).getByRole("listitem");
  await expect(rows).toHaveText(["Orbs6", "Volumes5", "VPCs4", "Backups2"]);
  const widths = await rows.locator(".still-in-use-track > span").evaluateAll(els => els.map(el => el.getBoundingClientRect().width));
  expect(widths[1] / widths[0]).toBeCloseTo(5 / 6, 2);
  expect(widths[2] / widths[0]).toBeCloseTo(4 / 6, 2);
  if (output) await page.screenshot({ path: `${output}/dialog-light-1440.png` });
  await page.emulateMedia({ colorScheme: "dark" });
  if (output) await page.screenshot({ path: `${output}/dialog-dark-1440.png` });
  await page.setViewportSize({ width: 320, height: 900 });
  await expect.poll(() => page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
  await expect(dialog(page).getByRole("button", { name: "Back to project settings" })).toBeInViewport();
  if (output) await page.screenshot({ path: `${output}/dialog-narrow-320.png` });
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expect(remove(page)).toBeFocused();
  fixture.counts = { ...fixture.counts, volumes: undefined };
  await page.reload();
  await remove(page).click();
  await expect(dialog(page).getByRole("listitem")).toHaveText(["Orbs6", "VPCs4", "Backups2"]);
  if (output) await page.screenshot({ path: `${output}/dialog-unavailable-count.png` });
  await dialog(page).getByRole("button", { name: "Back to project settings" }).click();
  await expect(remove(page)).toBeFocused();
  fixture.counts = {};
  await page.reload();
  await remove(page).click();
  await expect(dialog(page).getByText("Project resource counts are unavailable.")).toBeVisible();
  await expect(dialog(page).getByRole("listitem")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(remove(page)).toBeFocused();
  await page.reload();
  expect(writes).toEqual([]);
});
