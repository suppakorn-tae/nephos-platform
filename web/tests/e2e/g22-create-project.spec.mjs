// Exercises the G22 create-project drawer in a real browser: the component fixture states and
// the routed G3 directory against stubbed API reads, including the duplicate-name rejection.
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";

// Freeze the browser clock so relative readings do not depend on when CI runs.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-26T12:00:00Z") });
});

const DUPLICATE = "You already have a project named ml. Choose a different name.";

// The component fixture lives inside this spec: it mounts the drawer with synthetic inputs,
// records owner callbacks and exposes controls for the owner-mapped states.
const FIXTURE_SOURCE = [
  'import { useState } from "react";',
  'import { createRoot } from "react-dom/client";',
  'import { CreateProjectView } from "../../app/projects/create-project-view";',
  'import type { CreateProjectFailure, CreateProjectSubmit } from "../../app/projects/create-project-view";',
  "",
  "type RecordedEvent =",
  '  | { event: "cancel" }',
  '  | { event: "submit"; draft: CreateProjectSubmit };',
  "",
  "declare global {",
  "  interface Window {",
  "    g22Fixture: { createdProjects: number; maxProjects?: number | null; existingNames: string[] };",
  "    g22Events: RecordedEvent[];",
  "    g22Control: { set: (state: { pending?: boolean; failure?: CreateProjectFailure }) => void };",
  "  }",
  "}",
  "",
  "function Fixture() {",
  "  const initial = window.g22Fixture;",
  "  const [mutation, setMutation] = useState<{ pending: boolean; failure: CreateProjectFailure }>(",
  '    { pending: false, failure: null });',
  "  window.g22Control = {",
  "    set: state => setMutation(previous => ({ ...previous, ...state })),",
  "  };",
  "  const record = (event: RecordedEvent) => { window.g22Events.push(event); };",
  "  return <CreateProjectView",
  "    createdProjects={initial.createdProjects}",
  "    maxProjects={initial.maxProjects}",
  "    existingNames={initial.existingNames}",
  "    pending={mutation.pending}",
  "    failure={mutation.failure}",
  '    onCancel={() => record({ event: "cancel" })}',
  '    onSubmit={draft => record({ event: "submit", draft })}',
  "  />;",
  "}",
  "",
  "window.g22Events = window.g22Events ?? [];",
  'createRoot(document.getElementById("fixture")!).render(<Fixture />);',
].join("\n");

let assetsPromise;
function assets() {
  assetsPromise ??= (async () => {
    const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
    const links = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
    expect(links, "the dashboard export links its compiled styles").toBeTruthy();
    const bundle = await build({
      stdin: { contents: FIXTURE_SOURCE, resolveDir: fileURLToPath(new URL(".", import.meta.url)), loader: "tsx" },
      bundle: true,
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      write: false,
      outdir: "/virtual-g22-fixture",
    });
    const script = bundle.outputFiles.filter(file => file.path.endsWith(".js")).map(file => file.text).join("");
    const css = bundle.outputFiles.filter(file => file.path.endsWith(".css")).map(file => file.text).join("\n");
    return { styles: links.join(""), script, css };
  })();
  return assetsPromise;
}

async function openDrawer(page, fixture = { createdProjects: 4, maxProjects: 5, existingNames: ["ml", "web"] }) {
  const { styles, script, css } = await assets();
  await page.addInitScript(data => { globalThis.g22Fixture = data; }, fixture);
  await page.route("**/test-g22.js", route => route.fulfill({
    contentType: "text/javascript", body: script,
  }));
  await page.route("**/test-g22/", route => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">\n" +
      "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n" +
      "<title>Create project fixture</title>" + styles + "<style>" + css + "</style>\n" +
      "<script defer src=\"/test-g22.js\"></script></head><body><div id=\"fixture\"></div></body></html>",
  }));
  await page.goto("/test-g22/");
  const drawer = page.getByRole("dialog", { name: "Create project" });
  await expect(drawer).toBeVisible();
  return drawer;
}

const eventsOf = page => page.evaluate(() => globalThis.g22Events);
const setG22 = (page, state) => page.evaluate(state => globalThis.g22Control.set(state), state);
const focusedLabel = page => page.evaluate(() => {
  const el = globalThis.document.activeElement;
  return el?.id || el?.getAttribute("aria-label") || el?.innerText || "";
});

// --- Component fixture: the drawer follows its typed props and emits owner callbacks. ---

test("the drawer renders its controls and limit copy from inputs in both themes", async ({ page }) => {
  const drawer = await openDrawer(page);
  await expect(drawer.getByText("You become its owner. You have created 4 of 5.")).toBeVisible();
  await expect(drawer.getByLabel("Project name")).toBeVisible();
  await expect(drawer.getByLabel("Description")).toHaveValue("");
  await expect(drawer.getByText("optional")).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Cancel" })).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Create project" })).toBeVisible();
  await page.evaluate(() => { globalThis.document.documentElement.dataset.theme = "light"; });
  const light = await drawer.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
  await page.evaluate(() => { globalThis.document.documentElement.dataset.theme = "dark"; });
  const dark = await drawer.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
  expect(light, "the drawer paints a theme surface").not.toBe(dark);
  expect(light).not.toBe("rgba(0, 0, 0, 0)");
});

test("the narrow layout keeps fields and actions reachable at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const drawer = await openDrawer(page);
  await expect(drawer.getByLabel("Project name")).toBeVisible();
  await expect(drawer.getByLabel("Description")).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Cancel" })).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Create project" })).toBeVisible();
  const overflow = await page.evaluate(() =>
    globalThis.document.documentElement.scrollWidth <= globalThis.document.documentElement.clientWidth + 1);
  expect(overflow, "the 320px layout does not scroll sideways").toBeTruthy();
});

test("focus lands on the name field, traps inside the drawer and Escape cancels", async ({ page }) => {
  await openDrawer(page);
  expect(await focusedLabel(page)).toBe("create-project-name");
  // The disabled primary action stays out of the trap while the draft is empty.
  await page.keyboard.press("Tab");
  expect(await focusedLabel(page)).toBe("create-project-description");
  await page.keyboard.press("Tab");
  expect(await focusedLabel(page)).toBe("Cancel");
  await page.keyboard.press("Tab");
  expect(await focusedLabel(page)).toBe("Close");
  await page.keyboard.press("Shift+Tab");
  expect(await focusedLabel(page)).toBe("Cancel");
  await page.keyboard.press("Escape");
  expect(await eventsOf(page)).toEqual([{ event: "cancel" }]);
});

test("a known duplicate name blocks the action beside the field and clears on edit", async ({ page }) => {
  const drawer = await openDrawer(page, { createdProjects: 4, maxProjects: 5, existingNames: ["ml"] });
  await drawer.getByLabel("Project name").fill("ml");
  await expect(drawer.getByText(DUPLICATE)).toBeVisible();
  await expect(drawer.getByLabel("Project name")).toHaveAttribute("aria-invalid", "true");
  await expect(drawer.getByRole("button", { name: "Create project" })).toHaveAttribute("aria-disabled", "true");
  await drawer.getByLabel("Project name").fill("ml ");
  await expect(drawer.getByText(DUPLICATE)).toBeVisible();
  await drawer.getByLabel("Project name").fill("atlas");
  await expect(drawer.getByText(DUPLICATE)).toBeHidden();
  await expect(drawer.getByRole("button", { name: "Create project" })).not.toHaveAttribute("aria-disabled", "true");
  await drawer.getByLabel("Description").fill("Edge services");
  await drawer.getByRole("button", { name: "Create project" }).click();
  expect(await eventsOf(page)).toEqual([{ event: "submit", draft: { name: "atlas", description: "Edge services" } }]);
});

test("owner messages drive pending, the form alert and the field conflict", async ({ page }) => {
  const drawer = await openDrawer(page);
  await setG22(page, { pending: true });
  await expect(drawer.getByRole("button", { name: /^(Create project|Creating…)$/ })).toContainText("Creating…");
  await expect(drawer.getByRole("button", { name: /^(Create project|Creating…)$/ })).toHaveAttribute("aria-busy", "true");
  await expect(drawer.getByRole("button", { name: "Cancel" })).toHaveAttribute("aria-disabled", "true");
  await setG22(page, { pending: false, failure: { messages: ["Project creation is temporarily unavailable. Try again shortly."] } });
  await expect(drawer.getByRole("alert").filter({ hasText: "Project creation is temporarily unavailable." })).toBeVisible();
  // A name message waits for the draft it explains: an empty draft shows no conflict.
  await setG22(page, { failure: { name: [DUPLICATE] } });
  await expect(drawer.getByText(DUPLICATE)).toBeHidden();
  await setG22(page, { failure: null });
  await drawer.getByLabel("Project name").fill("web");
  await expect(drawer.getByText("You already have a project named web. Choose a different name.")).toBeVisible();
});

// --- Routed screen: the export mounts the owner layer against stubbed API reads. ---

const ACCOUNT = { id: "00000000-0000-4000-8000-000000000002", kind: "local", username: "tae", display_name: "Tae" };
const POLICY = {
  account: { ...ACCOUNT, is_admin: false, created_at: "2025-01-01T00:00:00Z" },
  project_limit: { max_projects: 5, created_projects: 4, over_limit: false },
  can_create_projects: true,
};
const ROWS = [
  { id: "00000000-0000-4000-8000-000000000001", name: "ml", description: "Model training",
    my_role: "owner", created_at: "2026-10-02T00:00:00Z", created_by: { id: ACCOUNT.id, name: "Tae" } },
  { id: "00000000-0000-4000-8000-000000000002", name: "web", description: "Sites and APIs",
    my_role: "owner", created_at: "2026-09-14T00:00:00Z", created_by: { id: ACCOUNT.id, name: "Tae" } },
];
const CREATED = { id: "00000000-0000-4000-8000-000000000003", name: "atlas", description: "Edge services",
  my_role: "owner", created_at: "2026-12-26T12:00:00Z", created_by: { id: ACCOUNT.id, name: "Tae" } };

// Stubs the API surface the routed owner layer calls and records every write.
async function stubApi(page, options = {}) {
  const state = {
    posts: [],
    rows: options.rows ?? ROWS,
    policy: options.policy ?? POLICY,
    problem: options.problem,
  };
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname === "/api/v1/auth/session") {
      return route.fulfill({ json: { account: ACCOUNT, is_admin: false, auth: "session", expires_at: "2030-01-01T00:00:00Z" } });
    }
    if (pathname === "/api/v1/me") return route.fulfill({ json: state.policy });
    if (pathname === "/api/v1/projects" && request.method() === "GET") {
      return route.fulfill({ json: { items: state.rows, total_size: state.rows.length } });
    }
    if (pathname === "/api/v1/projects" && request.method() === "POST") {
      state.posts.push({ body: JSON.parse(request.postData() ?? "{}"), headers: request.headers() });
      if (state.problem) {
        return route.fulfill({
          status: state.problem.status,
          headers: { "Content-Type": "application/problem+json", "X-Request-Id": "g22-conflict-1" },
          body: JSON.stringify(state.problem.body),
        });
      }
      state.rows = [CREATED, ...state.rows];
      return route.fulfill({ json: CREATED });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
  return state;
}

const trigger = page => page.locator(".panel-actions").getByRole("button", { name: "Create project" });
const drawerOf = page => page.getByRole("dialog", { name: "Create project" });

test("the routed directory opens the drawer from Create project and writes nothing on load", async ({ page }) => {
  const state = await stubApi(page);
  await page.goto("/projects/");
  await expect(page.getByRole("heading", { name: "Projects (2)" })).toBeVisible();
  expect(state.posts).toEqual([]);
  await trigger(page).click();
  const drawer = drawerOf(page);
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText("You become its owner. You have created 4 of 5.")).toBeVisible();
  expect(state.posts, "opening the drawer performs no write").toEqual([]);
  // The directory keeps its rows behind the scrim.
  await expect(page.locator('ul[aria-label="Projects"]').getByRole("listitem", { includeHidden: true })).toHaveCount(2);
  await expect(page.getByRole("listitem")).toHaveCount(0);
  await page.emulateMedia({ colorScheme: "dark" });
  const dark = await drawer.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
  await page.emulateMedia({ colorScheme: "light" });
  const light = await drawer.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
  expect(dark, "the drawer paints a theme surface in both themes").not.toBe(light);
});

test("cancel closes the drawer, discards the draft and restores focus without a write", async ({ page }) => {
  const state = await stubApi(page);
  await page.goto("/projects/");
  await trigger(page).click();
  const drawer = drawerOf(page);
  await drawer.getByLabel("Project name").fill("ml");
  await expect(drawer.getByText(DUPLICATE)).toBeVisible();
  await drawer.getByRole("button", { name: "Cancel" }).click();
  await expect(drawer).toBeHidden();
  await expect(trigger(page)).toBeFocused();
  await trigger(page).click();
  await expect(drawer.getByLabel("Project name")).toHaveValue("");
  await expect(drawer.getByText(DUPLICATE)).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  expect(state.posts, "a cancelled drawer sends no write").toEqual([]);
});

test("a server conflict keeps the draft beside the field and returns focus to the name", async ({ page }) => {
  // The directory read does not carry "ml", so only the server can reject the name.
  const state = await stubApi(page, {
    rows: ROWS.slice(1),
    problem: {
      status: 409,
      body: {
        title: "Conflict", status: 409,
        violations: [{ field: "/name", message: DUPLICATE }],
      },
    },
  });
  await page.goto("/projects/");
  await trigger(page).click();
  const drawer = drawerOf(page);
  await drawer.getByLabel("Project name").fill("ml");
  await drawer.getByLabel("Description").fill("Model training");
  await drawer.getByRole("button", { name: "Create project" }).click();
  await expect(drawer.getByText(DUPLICATE)).toBeVisible();
  expect(await focusedLabel(page)).toBe("create-project-name");
  await expect(drawer.getByLabel("Description")).toHaveValue("Model training");
  expect(state.posts).toHaveLength(1);
  // Editing the name clears the stale rejection before the next write.
  await drawer.getByLabel("Project name").fill("atlas");
  await expect(drawer.getByText(DUPLICATE)).toBeHidden();
});

test("a committed project closes the drawer, toasts and refreshes the directory", async ({ page }) => {
  const state = await stubApi(page);
  await page.goto("/projects/");
  await trigger(page).click();
  const drawer = drawerOf(page);
  await drawer.getByLabel("Project name").fill("atlas");
  await drawer.getByLabel("Description").fill("Edge services");
  await drawer.getByRole("button", { name: "Create project" }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Project atlas created." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Projects (3)" })).toBeVisible();
  await expect(page.getByRole("listitem").first()).toContainText("atlas");
  expect(state.posts).toHaveLength(1);
  expect(state.posts[0].body).toEqual({ name: "atlas", description: "Edge services" });
  expect(state.posts[0].headers["idempotency-key"]).toBeTruthy();
});

test("a policy without create permission keeps the drawer closed", async ({ page }) => {
  await stubApi(page, {
    policy: { ...POLICY, can_create_projects: false, project_limit: { max_projects: 5, created_projects: 5, over_limit: true } },
  });
  await page.goto("/projects/");
  await expect(trigger(page)).toHaveAttribute("aria-disabled", "true");
  await trigger(page).click({ force: true });
  await expect(drawerOf(page)).toHaveCount(0);
});
