// Exercises the N12 drawer through N11's existing add callback against the exported styles.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { chooseOption } from "../choose-option.mjs";

const web = fileURLToPath(new URL("../../", import.meta.url));
const fixturePath = "/test-n12/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(join(web, "out/index.html"), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g);
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [join(web, "tests/fixtures/add-dns-record.tsx")],
    bundle: true, jsx: "automatic", outdir: "/fixture-n12", write: false,
    define: { "process.env.NODE_ENV": '"production"', process: '{"env":{}}' },
  });
  assets = {
    styles: styles.join(""),
    css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text,
  };
});

async function mount(page, query = "") {
  await page.route("**/test-n12/fixture.js", route => route.fulfill({
    contentType: "text/javascript", body: assets.script,
  }));
  await page.route("**/test-n12/fixture.css", route => route.fulfill({
    contentType: "text/css", body: assets.css,
  }));
  await page.route(url => url.pathname === fixturePath, route => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>U23-N12 Add DNS record fixture</title>${assets.styles}
      <link rel="stylesheet" href="${fixturePath}fixture.css">
      <script defer src="${fixturePath}fixture.js"></script>
      </head><body><div id="n12-fixture"></div></body></html>`,
  }));
  await page.goto(fixturePath + query);
}

const drawer = page => page.getByRole("dialog", { name: "Add DNS record" });
const add = scope => scope.getByRole("button", { name: "Add record", exact: true });
const name = scope => scope.getByRole("textbox", { name: "Name" });
const type = scope => scope.getByRole("combobox", { name: "Type" });
const value = scope => scope.getByRole("textbox", { name: "Value" });
const ttl = scope => scope.getByRole("spinbutton", { name: "TTL in seconds" });

test("N12 opens by keyboard, blocks unsupported types, and restores the N11 entry on exit", async ({ page }) => {
  const attempts = [];
  await page.exposeFunction("observeDnsCreate", attempt => attempts.push(attempt));
  await mount(page);
  await page.getByRole("searchbox", { name: "Filter records" }).fill("api");
  await add(page).press("Enter");
  const form = drawer(page);
  await expect(name(form)).toBeFocused();
  await expect(name(form)).toHaveAccessibleDescription(".train-net");
  await expect(type(form)).toHaveAttribute("aria-invalid", "true");
  await expect(type(form)).toHaveAccessibleDescription("MX and NS aren’t supported.");
  await expect(add(form)).toBeDisabled();
  await name(form).press("Enter");
  expect(attempts).toEqual([]);
  await page.keyboard.press("Tab");
  await expect(type(form)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(form).toBeVisible();
  await expect(type(form)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(form).toHaveCount(0);
  await expect(add(page)).toBeFocused();
  await expect(page.getByRole("searchbox", { name: "Filter records" })).toHaveValue("api");

  await add(page).press("Enter");
  await form.getByRole("button", { name: "Cancel", exact: true }).press("Enter");
  await expect(add(page)).toBeFocused();
  await add(page).press("Enter");
  await form.getByRole("button", { name: "Close add DNS record" }).press("Enter");
  await expect(add(page)).toBeFocused();

  await add(page).press("Enter");
  await chooseOption(type(form), "A");
  await expect(type(form)).not.toHaveAttribute("aria-invalid");
  await ttl(form).fill("1");
  await expect(form.getByRole("button", { name: "Decrease TTL" })).toBeDisabled();
  await add(form).press("Enter");
  await expect.poll(() => attempts).toEqual([{
    kind: "create",
    request: { projectId: "project-ml", vpcId: "vpc-train", body: { name: "mail", type: "A", value: "10.20.1.30", ttl: 1 } },
  }]);
  await expect(form).toHaveCount(0);
});

test("N12 emits scoped create and deliberate retry with alternate data and preserves the rejected draft", async ({ page }) => {
  const attempts = [];
  const requests = [];
  await page.exposeFunction("observeDnsCreate", attempt => attempts.push(attempt));
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) requests.push(request.url());
  });
  await mount(page, "?alternate&failure");
  await add(page).click();
  const form = drawer(page);
  await expect(form).toHaveAccessibleDescription("In edge-net. Supported: A, AAAA, CNAME, TXT, SRV.");
  await expect(name(form)).toHaveValue("cache");
  await expect(type(form)).toHaveText("AAAA");
  await expect(value(form)).toHaveValue("2001:db8::8");
  await expect(ttl(form)).toHaveValue("900");
  await form.getByRole("button", { name: "Increase TTL" }).click();
  await expect(ttl(form)).toHaveValue("901");
  await form.getByRole("button", { name: "Decrease TTL" }).click();
  await expect(ttl(form)).toHaveValue("900");
  await ttl(form).fill("86401");
  await expect(ttl(form)).toHaveAccessibleDescription("Enter a whole number from 1 to 86400 seconds.");
  await expect(add(form)).toBeDisabled();
  await ttl(form).fill("");
  await chooseOption(type(form), "TXT");
  await name(form).fill("tracking");
  await value(form).fill("region=east");
  await add(form).press("Enter");
  const request = { projectId: "project-edge", vpcId: "vpc-edge", body: { name: "tracking", type: "TXT", value: "region=east" } };
  await expect.poll(() => attempts).toEqual([{ kind: "create", request }]);
  await expect(form.getByRole("alert")).toContainText("dns-create-test");
  await expect(name(form)).toHaveValue("tracking");
  await expect(value(form)).toHaveValue("region=east");
  await expect(ttl(form)).toHaveValue("");
  await form.getByRole("button", { name: "Retry", exact: true }).press("Enter");
  await expect.poll(() => attempts).toEqual([{ kind: "create", request }, { kind: "retry", request }]);
  await expect(form).toHaveCount(0);
  await expect(page.getByRole("table", { name: "DNS records" })).toContainText("tracking.edge-net");
  await expect(add(page)).toBeFocused();

  await add(page).press("Enter");
  await expect(form).toBeVisible();
  await page.reload();
  await expect(form).toHaveCount(0);
  await expect(add(page)).toBeVisible();
  await page.goto(fixturePath + "?alternate&viewer");
  await expect(page.getByRole("table", { name: "DNS records" })).toContainText("proxy.edge-net");
  await expect(add(page)).toHaveCount(0);
  expect(attempts).toHaveLength(2);
  expect(requests).toEqual([]);
});

for (const [width, height, scheme] of [[1440, 900, "light"], [1440, 900, "dark"], [320, 640, "light"]]) {
  test(`N12 fits ${width}px in ${scheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await mount(page);
    await add(page).click();
    const form = drawer(page);
    await expect(form).toBeVisible();
    await expect(name(form)).toBeVisible();
    await expect(type(form)).toBeVisible();
    await expect(value(form)).toBeVisible();
    await expect(ttl(form)).toBeVisible();
    await expect(add(form)).toBeInViewport();
    const drawerWidth = Math.min(width, 520);
    expect(await form.boundingBox()).toEqual({ x: width - drawerWidth, y: 48, width: drawerWidth, height: height - 48 });
    expect(await form.evaluate(element => element.scrollWidth === element.clientWidth)).toBe(true);
    const nameField = await form.locator(".add-dns-record-name").boundingBox();
    const valueField = await value(form).boundingBox();
    expect(valueField.x).toBe(nameField.x);
    expect(valueField.width).toBe(nameField.width);
    await expect(form).toHaveCSS("background-color", scheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)");

    await page.evaluate(() => globalThis.document.fonts.ready);
    const session = await page.context().newCDPSession(page);
    try {
      await session.send("DOM.enable");
      await session.send("CSS.enable");
      const { root } = await session.send("DOM.getDocument");
      for (const [selector, family] of [[".add-dns-record-drawer h2", "Inter"], [".dns-panel tbody th code", "IBM Plex Mono"]]) {
        const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.some(font => font.familyName.startsWith(family) && font.isCustomFont && font.glyphCount > 0)).toBe(true);
      }
    } finally {
      await session.detach();
    }
    if (env.U23_N12_SCREENSHOTS) {
      await mkdir(env.U23_N12_SCREENSHOTS, { recursive: true });
      await name(form).evaluate(element => element.blur());
      await page.mouse.move(0, 0);
      await page.screenshot({ path: join(env.U23_N12_SCREENSHOTS, `U23-N12-${width}-${scheme}.png`) });
    }
  });
}
