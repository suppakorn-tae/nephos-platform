// Exercises the G16 Add SSH key drawer over the routed G15 screen against stubbed API reads
// and a controllable createSshKey response.
import { URL } from "node:url";
import { expect, test } from "@playwright/test";

// Freeze the browser clock so relative list labels do not depend on when CI runs.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-26T12:00:00Z") });
});

const KEYS = [
  {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", name: "laptop",
    public_key: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIK7v9mQ2 tae@laptop",
    fingerprint: "SHA256:q3Vt…8fPz", type: "ed25519",
    created_at: "2026-10-02T09:00:00Z", last_used_at: "2026-12-26T09:00:00Z", etag: '"key-1"',
  },
  {
    id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b02", name: "desktop",
    public_key: "ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABgQD tae@desktop",
    fingerprint: "SHA256:Lk2a…0QwE", type: "rsa 4096",
    created_at: "2026-09-14T09:00:00Z", last_used_at: "2026-12-25T10:00:00Z", etag: '"key-2"',
  },
];
const TABLET_KEY = {
  name: "tablet",
  public_key: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIK7v9mQ2 xR4pLw8sYtN3bH0cZfVgJ1uEoX5aD6kQ tae@tablet",
};

const focusedLabel = page => page.evaluate(() => {
  const el = globalThis.document.activeElement;
  return el?.id || el?.getAttribute("aria-label") || el?.innerText || "";
});
const rowOf = (page, name) => page.getByRole("list", { name: "SSH keys" }).getByRole("listitem")
  .filter({ hasText: name });

// Stubs the reads the G15 owner makes and records every create; the create response is controllable
// so the drawer can be proven to follow refusals, failures and acceptance.
async function openRoutedSshKeys(page, { rows = KEYS, create = { status: 201 } } = {}) {
  const control = { create };
  const state = { rows: rows.map(row => ({ ...row })), posts: [] };
  await page.route("**/api/**", route => {
    const request = route.request();
    const url = new URL(request.url());
    const { pathname } = url;
    if (pathname === "/api/v1/me/ssh-keys" && request.method() === "GET") {
      const sorted = [...state.rows].sort((a, b) => a.name.localeCompare(b.name));
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ items: sorted, total_size: sorted.length, next_page_token: null }),
      });
    }
    if (pathname === "/api/v1/me/ssh-keys" && request.method() === "POST") {
      const body = request.postDataJSON();
      state.posts.push({ body, headers: request.headers() });
      if (control.create.status !== 201) {
        return route.fulfill({
          status: control.create.status,
          headers: {
            "Content-Type": "application/problem+json",
            "X-Request-Id": "req-g16",
          },
          body: JSON.stringify(control.create.body ?? {
            type: "about:blank", title: "Error", status: control.create.status, code: "ERROR",
          }),
        });
      }
      const created = {
        id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b09", name: body.name, public_key: body.public_key,
        fingerprint: "SHA256:new0…abcd", type: body.public_key.split(" ")[0],
        created_at: "2026-12-26T08:00:00Z", last_used_at: null, etag: '"key-9"',
      };
      state.rows = [...state.rows, created];
      return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(created) });
    }
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
  await page.goto("/account/ssh-keys/");
  await expect(page.getByRole("heading", { name: "SSH keys", exact: true, level: 1 })).toBeVisible();
  return { state, control };
}

const openDrawer = async page => {
  await page.getByRole("button", { name: "+ Add SSH key" }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  return drawer;
};

test("the entry opens the drawer with the form, helper copy and focus on Name", async ({ page }) => {
  const { state } = await openRoutedSshKeys(page);
  const drawer = await openDrawer(page);
  await expect(drawer.getByRole("heading", { name: "Add SSH key" })).toBeVisible();
  await expect(drawer.getByText("It's saved to your account and offered in Create Orb.")).toBeVisible();
  await expect(drawer.getByLabel("Name")).toBeVisible();
  await expect(drawer.getByLabel("Public key")).toBeVisible();
  await expect(drawer.getByText("Starts with ssh-ed25519, ssh-rsa or ecdsa-sha2.")).toBeVisible();
  await expect(drawer.getByText("Need a key for one Orb only?")).toBeVisible();
  await expect(drawer.getByText("Add it in Create Orb instead; it isn't saved here.")).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Cancel" })).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Add key" })).toBeVisible();
  await expect.poll(() => focusedLabel(page)).toBe("ssh-key-add-name");
  expect(state.posts).toEqual([]);
});

test("cancel and Escape close without a write, reset the draft and never mutate on reload",
  async ({ page }) => {
    const { state } = await openRoutedSshKeys(page);
    let drawer = await openDrawer(page);
    await drawer.getByLabel("Name").fill("tablet");
    await drawer.getByLabel("Public key").fill(TABLET_KEY.public_key);
    await drawer.getByRole("button", { name: "Cancel" }).click();
    await expect(drawer).toBeHidden();
    await expect.poll(() => focusedLabel(page)).toBe("+ Add SSH key");
    drawer = await openDrawer(page);
    await expect(drawer.getByLabel("Name")).toHaveValue("");
    await expect(drawer.getByLabel("Public key")).toHaveValue("");
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect.poll(() => focusedLabel(page)).toBe("+ Add SSH key");
    expect(state.posts).toEqual([]);
    await page.reload();
    await expect(page.getByRole("heading", { name: "SSH keys", exact: true, level: 1 })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(state.posts).toEqual([]);
  });

test("an unsupported prefix stays local, focuses the field and clears on a supported key",
  async ({ page }) => {
    const { state } = await openRoutedSshKeys(page);
    const drawer = await openDrawer(page);
    await drawer.getByLabel("Name").fill("old-laptop");
    await drawer.getByLabel("Public key").fill("ssh-dss AAAAB3NzaC1kc3MAAABgQ tae@old");
    await drawer.getByRole("button", { name: "Add key" }).click();
    await expect(drawer.getByText("The public key must start with ssh-ed25519, ssh-rsa or ecdsa-sha2."))
      .toBeVisible();
    await expect.poll(() => focusedLabel(page)).toBe("ssh-key-add-public-key");
    expect(state.posts).toEqual([]);
    await drawer.getByLabel("Name").fill("");
    await drawer.getByRole("button", { name: "Add key" }).click();
    await expect(drawer.getByText("Enter a name for the key.")).toBeVisible();
    await expect.poll(() => focusedLabel(page)).toBe("ssh-key-add-name");
    await drawer.getByLabel("Public key").fill("ecdsa-sha2-nistp256 AAAAE2VjZHNhLXNoYTItbmlzdHAyNTY tae@old");
    await expect(drawer.getByText("The public key must start with ssh-ed25519, ssh-rsa or ecdsa-sha2."))
      .toBeHidden();
    expect(state.posts).toEqual([]);
  });

test("a duplicate key is refused beside the field and keeps the draft and the list",
  async ({ page }) => {
    const { state } = await openRoutedSshKeys(page, {
      create: {
        status: 409,
        body: {
          type: "about:blank", title: "Conflict", status: 409, code: "ALREADY_EXISTS",
          violations: [{
            field: "/public_key", code: "ALREADY_EXISTS",
            message: "This public key is already saved to your account.",
          }],
        },
      },
    });
    const drawer = await openDrawer(page);
    await drawer.getByLabel("Name").fill("laptop-copy");
    await drawer.getByLabel("Public key").fill(KEYS[0].public_key);
    await drawer.getByRole("button", { name: "Add key" }).click();
    await expect(drawer.getByText("This public key is already saved to your account.")).toBeVisible();
    await expect(drawer).toBeVisible();
    await expect(drawer.getByLabel("Name")).toHaveValue("laptop-copy");
    expect(state.posts).toHaveLength(1);
    await expect(page.getByRole("heading", { name: /SSH keys \(2\)/ })).toHaveCount(0);
    await expect(page.getByRole("heading", { includeHidden: true }).filter({ hasText: /SSH keys \(2\)/ })).toBeVisible();
    await drawer.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("heading", { name: /SSH keys \(2\)/ })).toBeVisible();
  });

test("server failures keep the drawer open with mapped guidance as the stub changes",
  async ({ page }) => {
    const { control } = await openRoutedSshKeys(page);
    control.create = { status: 500 };
    const drawer = await openDrawer(page);
    await drawer.getByLabel("Name").fill("tablet");
    await drawer.getByLabel("Public key").fill(TABLET_KEY.public_key);
    await drawer.getByRole("button", { name: "Add key" }).click();
    await expect(drawer.getByText("The SSH key could not be saved.")).toBeVisible();
    // The session loses its write permission mid-task: the refusal copy follows the stub.
    control.create = { status: 403 };
    await drawer.getByRole("button", { name: "Add key" }).click();
    await expect(drawer.getByText("Nephos rejected the SSH key request.")).toBeVisible();
    await expect(drawer).toBeVisible();
    await expect(drawer.getByLabel("Public key")).toHaveValue(TABLET_KEY.public_key);
  });

test("a successful add closes the drawer, announces and refreshes the directory",
  async ({ page }) => {
    const { state } = await openRoutedSshKeys(page);
    const drawer = await openDrawer(page);
    await drawer.getByLabel("Name").fill(TABLET_KEY.name);
    await drawer.getByLabel("Public key").fill(TABLET_KEY.public_key);
    await drawer.getByRole("button", { name: "Add key" }).click();
    await expect(drawer).toBeHidden();
    await expect(page.getByRole("status").filter({ hasText: "SSH key added." })).toBeVisible();
    await expect(page.getByRole("heading", { name: /SSH keys \(3\)/ })).toBeVisible();
    await expect(rowOf(page, "tablet")).toBeVisible();
    expect(state.posts).toHaveLength(1);
    expect(state.posts[0].body).toEqual({ name: TABLET_KEY.name, public_key: TABLET_KEY.public_key });
    expect(state.posts[0].headers["idempotency-key"]).toBeTruthy();
  });

test("Tab traps inside the drawer and Escape restores the entry", async ({ page }) => {
  await openRoutedSshKeys(page);
  const drawer = await openDrawer(page);
  await expect.poll(() => focusedLabel(page)).toBe("ssh-key-add-name");
  await page.keyboard.press("Tab");
  await expect.poll(() => focusedLabel(page)).toBe("ssh-key-add-public-key");
  await page.keyboard.press("Tab");
  await expect.poll(() => focusedLabel(page)).toBe("Cancel");
  await page.keyboard.press("Tab");
  await expect.poll(() => focusedLabel(page)).toBe("Add key");
  await page.keyboard.press("Tab");
  await expect.poll(() => focusedLabel(page)).toBe("Close");
  await page.keyboard.press("Shift+Tab");
  await expect.poll(() => focusedLabel(page)).toBe("Add key");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect.poll(() => focusedLabel(page)).toBe("+ Add SSH key");
});

for (const scheme of ["light", "dark"]) {
  test("the drawer renders in the " + scheme + " theme at 1440 and 320 without overflow",
    async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await openRoutedSshKeys(page);
      const drawer = await openDrawer(page);
      const background = await drawer.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
      expect(background).toBe(scheme === "light" ? "rgb(255, 255, 255)" : "rgb(28, 30, 33)");
      await page.setViewportSize({ width: 1440, height: 900 });
      expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(1440);
      await page.setViewportSize({ width: 320, height: 640 });
      expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(320);
      const bounds = await drawer.boundingBox();
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
      await expect(drawer.getByRole("button", { name: "Add key" })).toBeVisible();
    });
}
