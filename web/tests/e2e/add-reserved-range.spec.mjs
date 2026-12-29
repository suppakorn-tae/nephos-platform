// Exercises A64 from the A19 entry point in the static export.
import { join } from "node:path";
import { env, stdout } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { alternateDraft, mockReservedRanges, referenceDraft } from "../fixtures/reserved-ranges.mjs";

const entry = page => page.getByRole("button", { name: "+ Add range", exact: true });
const drawer = page => page.getByRole("dialog", { name: "Add reserved range" });
const range = page => drawer(page).getByRole("textbox", { name: "Range", exact: true });
const label = page => drawer(page).getByRole("textbox", { name: "Label", exact: true });
const save = page => drawer(page).getByRole("button", { name: "Add range", exact: true });

async function open(page) {
  await expect(entry(page)).toBeEnabled();
  await entry(page).focus();
  await page.keyboard.press("Enter");
  await expect(range(page)).toBeFocused();
}

async function fill(page, draft) {
  await range(page).fill(draft.cidr);
  await label(page).fill(draft.label);
}

async function screenshot(page, file) {
  if (!env.A64_SCREENSHOTS) return;
  await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
  await page.screenshot({ path: join(env.A64_SCREENSHOTS, file + ".png"), animations: "disabled" });
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1444, height: 904 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
});

test("A64 opens by keyboard, keeps controls in view and exits without writing", async ({ page }) => {
  const state = await mockReservedRanges(page);
  await open(page);
  await expect(range(page)).toHaveValue("");
  await expect(label(page)).toHaveValue("");
  await expect(save(page)).toBeDisabled();
  await expect(drawer(page).getByText("Administration / Add range")).toBeVisible();
  await expect(label(page)).toHaveAccessibleDescription(/Existing overlapping VPCs are marked as conflicts/);
  await page.keyboard.press("Tab");
  await expect(label(page)).toBeFocused();
  await screenshot(page, "draft-empty");

  await fill(page, referenceDraft);
  await expect(save(page)).toBeEnabled();
  if (env.A64_SCREENSHOTS) {
    await page.evaluate(() => globalThis.document.fonts.ready.then(() => undefined));
    const devtools = await page.context().newCDPSession(page);
    await devtools.send("DOM.enable");
    await devtools.send("CSS.enable");
    const { root } = await devtools.send("DOM.getDocument");
    for (const [selector, expected] of [
      [".add-reserved-range-address", "IBM Plex Mono"], [".add-reserved-range-header h2", "Inter Variable"],
    ]) {
      const { nodeId } = await devtools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
      const { fonts } = await devtools.send("CSS.getPlatformFontsForNode", { nodeId });
      expect(fonts.map(font => font.familyName)).toContain(expected);
      stdout.write(`${selector} rendered with ${expected}\n`);
    }
    await devtools.detach();
  }
  await drawer(page).getByText("Administration / Add range").click();
  await screenshot(page, "light-draft");
  const background = () => drawer(page).evaluate(element => globalThis.getComputedStyle(element).backgroundColor);
  const light = await background();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(background).not.toBe(light);
  await screenshot(page, "dark-draft");

  await page.setViewportSize({ width: 320, height: 680 });
  expect(await drawer(page).boundingBox()).toEqual({ x: 0, y: 0, width: 320, height: 680 });
  expect(await drawer(page).evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(320);
  await expect(range(page)).toBeInViewport();
  await expect(label(page)).toBeInViewport();
  await expect(save(page)).toBeInViewport();
  await screenshot(page, "narrow-320-dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(background).toBe(light);
  await screenshot(page, "narrow-320-light");

  await page.keyboard.press("Escape");
  await expect(entry(page)).toBeFocused();
  await open(page);
  await expect(range(page)).toHaveValue("");
  await drawer(page).getByRole("button", { name: "Cancel" }).click();
  await expect(entry(page)).toBeFocused();
  await open(page);
  await drawer(page).getByRole("button", { name: "Close", exact: true }).click();
  await expect(entry(page)).toBeFocused();
  await open(page);
  await fill(page, alternateDraft);
  await page.reload();
  await expect(entry(page)).toBeEnabled();
  await expect(drawer(page)).toHaveCount(0);
  expect(state.writes).toEqual([]);
});

test("A64 keeps invalid CIDRs in the drawer and sends a keyed write after correction", async ({ page }) => {
  const state = await mockReservedRanges(page);
  const alert = drawer(page).getByRole("alert");

  async function reject(cidr) {
    await open(page);
    await fill(page, { ...alternateDraft, cidr });
    await save(page).click();
    await expect(alert).toHaveText("Enter an IPv4 range in CIDR format, such as 10.20.0.0/16.");
    await expect(range(page)).toHaveValue(cidr);
    await expect(label(page)).toHaveValue(alternateDraft.label);
    expect(state.writes).toEqual([]);
  }

  for (const cidr of ["192.168.60.0", "192.168.256.0/24", "192.168.60.0/33", "2001:db8::/32"]) {
    await reject(cidr);
    await drawer(page).getByRole("button", { name: "Cancel" }).click();
  }
  await reject("not-a-cidr");
  await screenshot(page, "invalid-input");

  await range(page).fill(` ${alternateDraft.cidr} `);
  await save(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(page.getByRole("cell", { name: alternateDraft.label })).toBeVisible();
  expect(state.writes).toEqual([{ body: alternateDraft, key: expect.stringMatching(/\S/) }]);
});

test("A64 owner rejects blank fields when called directly", async ({ page }) => {
  // Call the owner without the drawer's disabled submit button.
  const bundle = await build({
    stdin: {
      contents: `
        import { createRoot } from "react-dom/client";
        import { useNetworkSettings } from "./app/admin/network/use-network-settings";
        function Fixture() {
          const owner = useNetworkSettings();
          return <>
            <button disabled={!owner.lists || owner.busy} onClick={() => owner.open({ kind: "add-range" })}>Open</button>
            <button disabled={!owner.editor?.detail || owner.busy}
              onClick={() => owner.submit({ cidr: "   ", label: "Training" })}>Submit blank range</button>
            <button disabled={!owner.editor?.detail || owner.busy}
              onClick={() => owner.submit({ cidr: "172.22.0.0/20", label: "   " })}>Submit blank label</button>
            {owner.editor?.problem && <p role="alert">{owner.editor.problem}</p>}
          </>;
        }
        createRoot(document.getElementById("fixture")).render(<Fixture />);
      `,
      loader: "jsx",
      resolveDir: fileURLToPath(new URL("../../", import.meta.url)),
    },
    bundle: true, jsx: "automatic", write: false,
  });
  await page.route("**/test-a64-owner.js", route => route.fulfill({
    contentType: "text/javascript", body: bundle.outputFiles[0].text,
  }));
  await page.route("**/admin/network/", route => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><div id="fixture"></div><script defer src="/test-a64-owner.js"></script>',
  }));
  const state = await mockReservedRanges(page);
  await page.getByRole("button", { name: "Open" }).click();
  await page.getByRole("button", { name: "Submit blank range" }).click();
  await expect(page.getByRole("alert")).toHaveText("Enter a range.");
  await page.getByRole("button", { name: "Submit blank label" }).click();
  await expect(page.getByRole("alert")).toHaveText("Enter a label.");
  expect(state.writes).toEqual([]);
});

test("A64 keeps rejected values and retries with a key scoped to the submitted body", async ({ page }) => {
  const state = await mockReservedRanges(page);
  state.rejection = "This range conflicts with an existing reservation.";
  await open(page);
  await fill(page, referenceDraft);
  await save(page).click();
  const alert = drawer(page).getByRole("alert");
  await expect(alert).toContainText(state.rejection);
  await expect(alert).toContainText("Request ID a64-request");
  await expect(drawer(page).locator("div[tabindex='-1']").filter({ has: page.getByRole("alert") })).toBeFocused();
  await expect(range(page)).toHaveValue(referenceDraft.cidr);
  await expect(label(page)).toHaveValue(referenceDraft.label);
  await screenshot(page, "rejection");
  await save(page).click();
  await expect(alert).toContainText(state.rejection);
  expect(state.writes).toHaveLength(2);
  expect(state.writes[0]).toEqual({ body: referenceDraft, key: expect.any(String) });
  expect(state.writes[0].key).toBeTruthy();
  expect(state.writes[1]).toEqual(state.writes[0]);

  state.rejection = undefined;
  await fill(page, { ...alternateDraft, label: ` ${alternateDraft.label} ` });
  await save(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(page.getByRole("cell", { name: alternateDraft.label })).toBeVisible();
  expect(state.writes[2]).toEqual({ body: alternateDraft, key: expect.any(String) });
  expect(state.writes[2].key).not.toBe(state.writes[0].key);
  expect(state.reads).toBe(2);
});

test("A64 rechecks admin access before creating and closes after revocation", async ({ page }) => {
  const state = await mockReservedRanges(page);
  await open(page);
  await fill(page, alternateDraft);
  state.admin = false;
  await save(page).click();
  const denial = page.getByRole("alert").filter({ hasText: "Only administrators can manage network settings." });
  await expect(denial).toBeVisible();
  await expect(entry(page)).toHaveCount(0);
  await expect(drawer(page)).toHaveCount(0);
  await screenshot(page, "permission");
  await page.reload();
  await expect(denial).toBeVisible();
  await expect(entry(page)).toHaveCount(0);
  expect(state.reads).toBe(1);
  expect(state.writes).toEqual([]);
});
