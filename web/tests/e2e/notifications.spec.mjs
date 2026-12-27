// Exercises G11 against the static export with synthetic API responses and event replay.
import { URL } from "node:url";
import { expect, test } from "@playwright/test";

const project = "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b07";
const now = new Date("2026-12-18T14:00:00Z");
const routePath = "/project/overview/?project=" + project;
const csrfToken = "notifications-csrf-fixture";

function notice(id, title, other = {}) {
  return {
    id, title, body: "A backup finished on the archive host.", project_id: project,
    created_at: "2026-12-18T09:00:00Z", read: false, ...other,
  };
}

function frame(type, data) {
  return `data: ${JSON.stringify({ type, at: now.toISOString(), data })}\n\n`;
}

async function stubNotifications(page, { rows = [], feeds = [], projectName = "orchard", failures = 0 } = {}) {
  await page.clock.setFixedTime(now);
  const reads = [];
  const writes = [];
  const sessionReads = [];
  const cursors = [];
  let through = 0;
  await page.route("**/api/v1/**", async route => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    if (pathname === "/api/v1/auth/session") {
      sessionReads.push(request.method());
      return route.fulfill({ json: {
        account: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b08", kind: "local", username: "orchard", display_name: "Orchard" },
        is_admin: false, expires_at: "2026-12-19T14:00:00Z", auth: "session", csrf_token: csrfToken,
      } });
    }
    if (pathname === "/api/v1/projects") {
      return route.fulfill({ json: { items: [{ id: project, name: projectName, created_at: now.toISOString() }], total_size: 1 } });
    }
    if (pathname === "/api/v1/notifications") {
      const unread = searchParams.get("unread");
      reads.push(unread);
      const items = rows.map(item => ({ ...item, read: item.read || item.id <= through }))
        .filter(item => !unread || !item.read);
      return route.fulfill({ json: { items, total_size: items.length } });
    }
    if (pathname === "/api/v1/notifications/read") {
      const body = request.postDataJSON();
      writes.push({ headers: request.headers(), body });
      if (writes.length <= failures) return route.fulfill({ status: 503 });
      through = Math.max(through, body.through_id);
      return route.fulfill({ status: 204 });
    }
    if (pathname === "/api/v1/events" && !searchParams.has("project")) {
      cursors.push(request.headers()["last-event-id"]);
      const body = await feeds[cursors.length - 1] ?? "";
      return route.fulfill({ contentType: "text/event-stream", body });
    }
    return route.fulfill({ status: 404 });
  });
  return { reads, writes, sessionReads, cursors };
}

const bellFor = page => page.getByRole("button", { name: "Notifications", exact: true });
const panelFor = page => page.getByRole("region", { name: "Notifications" });

test("marks visible unread notifications with the session CSRF token on a cold page", async ({ page }) => {
  const { writes, sessionReads } = await stubNotifications(page, { rows: [
    notice(41, "Backup finished"),
    notice(67, "Snapshot ready"),
    notice(85, "Restore completed", { read: true }),
  ] });
  await page.goto(routePath);
  await bellFor(page).click();
  const panel = panelFor(page);
  await expect(panel.getByRole("button", { name: "Unread 2" })).toBeVisible();
  expect(sessionReads).toEqual([]);
  await panel.getByRole("button", { name: "Mark all read" }).click();
  await expect(panel.getByText("No unread notifications.")).toBeVisible();
  expect(sessionReads).toEqual(["GET"]);
  expect(writes.map(write => write.body)).toEqual([{ through_id: 67 }]);
  expect(writes[0].headers["x-csrf-token"]).toBe(csrfToken);
});

test("opens from the bell, gives keyboard focus to G11 and marks the highest visible ID", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const { reads, writes, sessionReads } = await stubNotifications(page, { failures: 1, rows: [
    notice(18, "Backup finished"),
    notice(47, "Database is unknown", { body: "The host lost contact.", created_at: "2026-12-18T10:00:00Z" }),
    notice(12, "Restore completed", { read: true }),
  ] });
  await page.goto(routePath);
  const bell = bellFor(page);
  await expect(bell).toBeVisible();
  await bell.hover();
  await expect(bell).toHaveCSS("background-color", "rgb(43, 58, 93)");
  await bell.focus();
  await page.keyboard.press("Enter");

  const panel = panelFor(page);
  await expect(panel).toBeFocused();
  await expect(panel.getByRole("heading", { name: "Notifications" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Unread 2" })).toHaveAttribute("aria-pressed", "true");
  await expect(panel.getByRole("button", { name: "All", exact: true })).toBeVisible();
  await expect(panel.getByText("The host lost contact.")).toBeVisible();
  await expect(panel.getByText("Project · orchard").first()).toBeVisible();
  await expect(panel.getByText("4 h")).toHaveAttribute("datetime", "2026-12-18T10:00:00Z");
  await expect(panel.getByText("Restore completed")).toHaveCount(0);
  await expect(panel.getByRole("link", { name: "View all alerts" })).toHaveAttribute("href", "/project/alerts/?project=" + project);
  await expect(panel).toHaveCSS("width", "384px");
  await expect(panel).toHaveCSS("background-color", "rgb(255, 255, 255)");
  expect(writes).toEqual([]);

  const mark = panel.getByRole("button", { name: "Mark all read" });
  await page.keyboard.press("Tab");
  await expect(mark).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(panel.getByRole("alert")).toHaveText("Couldn't mark notifications as read. Try again.");
  await expect(panel.getByText("Database is unknown")).toBeVisible();
  expect(writes.map(write => write.body)).toEqual([{ through_id: 47 }]);

  await page.keyboard.press("Enter");
  await expect(panel.getByText("No unread notifications.")).toBeVisible();
  await expect(mark).toBeDisabled();
  await expect(mark).toBeFocused();
  expect(writes.map(write => write.body)).toEqual([{ through_id: 47 }, { through_id: 47 }]);
  expect(writes.map(write => write.headers["x-csrf-token"])).toEqual([csrfToken, csrfToken]);
  expect(sessionReads).toEqual(["GET"]);

  await panel.getByRole("button", { name: "All", exact: true }).click();
  await expect(panel.getByText("Restore completed")).toBeVisible();
  await expect(panel.locator("[data-unread]")).toHaveCount(0);
  expect(reads).toEqual(["true", "true", null]);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(bell).toBeFocused();

  await page.reload();
  await expect(panel).toBeHidden();
  await bell.click();
  await expect(panel.getByText("No unread notifications.")).toBeVisible();
  expect(writes).toHaveLength(2);
});

test("replays after the last seen ID, prepends new rows, deduplicates and resyncs", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  const seed = notice(70, "Storage expanded", { body: "The online volume grew by 16 GiB." });
  const live = notice(81, "Snapshot ready", { body: "The snapshot is ready for a restore." });
  const replay = notice(92, "Snapshot copied", {
    body: "The snapshot is now in the offsite repository.",
    created_at: "2026-12-18T13:41:00Z",
  });
  const rows = [seed];
  const resumeReplay = Promise.withResolvers();
  const resumeResync = Promise.withResolvers();
  const { reads, writes, cursors } = await stubNotifications(page, {
    rows, projectName: "offsite-research-project", feeds: [
      frame("hello", {}) + frame("notification.created", live),
      resumeReplay.promise.then(() => frame("notification.created", live)
        + frame("notification.created", replay) + frame("hello", { replayed: 1 })),
      resumeResync.promise.then(() => frame("resync", { reason: "too_old" })),
    ],
  });

  await page.goto(routePath);
  await bellFor(page).click();
  const panel = panelFor(page);
  const list = panel.getByRole("list", { name: "Notifications" });
  await expect(list.getByRole("listitem").first()).toContainText("Snapshot ready");
  resumeReplay.resolve();
  await expect(list.getByRole("listitem").first()).toContainText("Snapshot copied");
  await expect(list.getByRole("listitem").first()).toContainText("19 min");
  await expect(list.getByRole("listitem").first()).toContainText("Project · offsite-research-project");
  await expect(list.getByText("Snapshot ready")).toHaveCount(1);
  expect(cursors.slice(0, 2)).toEqual(["70", "81"]);
  await expect(panel).toHaveCSS("width", "288px");
  await expect(panel).toHaveCSS("background-color", "rgb(28, 30, 33)");
  await expect.poll(() => panel.evaluate(element => element.scrollWidth === element.clientWidth
    && element.getBoundingClientRect().right <= globalThis.innerWidth)).toBe(true);

  rows.splice(0, rows.length);
  resumeResync.resolve();
  await expect(panel.getByText("No unread notifications.")).toBeVisible();
  expect(cursors.slice(0, 3)).toEqual(["70", "81", "92"]);
  expect(reads).toEqual(["true", "true"]);
  await panel.getByRole("button", { name: "All", exact: true }).click();
  await expect(panel.getByText("No notifications yet.")).toBeVisible();
  expect(writes).toEqual([]);
});
