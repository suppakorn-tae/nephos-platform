// Verifies C6 layout, scoped network choices, SSH modes and render-only create intents.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { chooseOption } from "../choose-option.mjs";
import { reference as refusal } from "./create-orb-errors-fixture.mjs";

const ref = (id, name = id) => ({ id, name });
const defaultVpc = ref("vpc-default", "default");
const labVpc = ref("vpc-lab", "lab");
const reference = {
  project: ref("project-ml", "ml"),
  vpcs: [defaultVpc, labVpc],
  subnets: [
    { ...ref("subnet-default-a", "default-a"), vpc_id: defaultVpc.id, cidr: "10.0.1.0/24" },
    { ...ref("subnet-lab-a", "lab-a"), vpc_id: labVpc.id, cidr: "10.2.0.0/24" },
  ],
  pools: [
    { ...ref("pool-home", "home-lan"), range_start: "10.10.40.100", range_end: "10.10.40.199", is_default: true },
    { ...ref("pool-edge", "edge-lan"), range_start: "192.0.2.32", range_end: "192.0.2.63", is_default: false },
  ],
  securityGroups: [
    { ...ref("group-default", "default"), vpc: defaultVpc },
    { ...ref("group-ssh", "ssh"), vpc: defaultVpc },
    { ...ref("group-lab", "lab-ssh"), vpc: labVpc },
  ],
  rulePresets: [ref("preset-web", "web"), ref("preset-ssh", "ssh")],
  savedKeys: [
    { ...ref("key-laptop", "laptop"), owner: "you", fingerprint: "SHA256:q3Vt…8fPz" },
    { ...ref("key-desktop", "desktop"), owner: "you", fingerprint: "SHA256:Lk2a…0QwE" },
    { ...ref("key-mai", "mai-laptop"), owner: "Mai", fingerprint: "SHA256:x9Pe…a2Qc" },
  ],
  draft: {
    vpcId: defaultVpc.id, subnetId: "subnet-default-a", publicIpEnabled: true, poolId: "pool-home",
    securityGroupIds: ["group-default", "group-ssh"], sshMode: null, savedKeyIds: [], passwordEnabled: false,
  },
  baseBody: { name: "orb-20260731-1950", image_id: "img-ubuntu", size: { size_id: "size-medium" }, root_disk_gib: 20 },
  summary: { image: "Ubuntu 24.04", size: "n1.medium · 2 vCPU · 4 GiB", rootDisk: "20 GiB · linked clone", node: "Automatic" },
  quotaBeforeNetwork: [
    { resource: "millivcpu", used: 14000, cap: 32000, source: "project" },
    { resource: "ram_mib", used: 26624, cap: 65536, source: "project" },
    { resource: "public_ip", used: 3, cap: 5, source: "project" },
  ],
  canCreate: true,
};

const path = "/test-create-orb-network-access/";
let assets;

test.beforeAll(async () => {
  const html = await readFile(new URL("../../out/index.html", import.meta.url), "utf8");
  const styles = html.match(/<link\b(?=[^>]*\brel="stylesheet")[^>]*>/g)?.join("");
  expect(styles).toBeTruthy();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("../fixtures/create-orb-network-access.tsx", import.meta.url))],
    bundle: true, jsx: "automatic", write: false, outdir: "/fixture-c6",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  assets = { styles, css: outputFiles.find(file => file.path.endsWith(".css")).text,
    script: outputFiles.find(file => file.path.endsWith(".js")).text };
});

async function mount(page, data) {
  const requests = [];
  await page.route("**/*", route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() !== "GET" || pathname.startsWith("/api/")) {
      requests.push([request.method(), pathname]);
      return route.abort();
    }
    if (pathname === path + "fixture.js") return route.fulfill({ contentType: "text/javascript", body: assets.script });
    if (pathname === path + "fixture.css") return route.fulfill({ contentType: "text/css", body: assets.css });
    if (pathname === path) return route.fulfill({ contentType: "text/html", body: `
      <!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>C6 Create Orb</title>${assets.styles}
      <link rel="stylesheet" href="${path}fixture.css"></head><body><div id="fixture"></div>
      <script>globalThis.c6Data = ${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
      <script defer src="${path}fixture.js"></script></body></html>` });
    return route.continue();
  });
  await page.goto(path);
  await openNetwork(page).press("Enter");
  return requests;
}

const openNetwork = page => page.getByRole("button", { name: "Network and access", exact: true });
const create = page => page.getByRole("button", { name: "Create Orb", exact: true });
const actions = page => page.evaluate(() => globalThis.c6Actions);
const select = (page, name) => page.getByRole("combobox", { name, exact: true });
const sshMode = (page, name) => page.getByRole("radio", { name, exact: true });
const method = (page, name) => page.getByRole("checkbox", { name, exact: true });
const passwordInput = page => page.getByLabel("SSH password", { exact: true });
const publicKeys = page => page.getByLabel("Public keys", { exact: true });
const pastedKey = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8g fixture";
const passwordOnlySudo = "With only a password, enter your SSH password for sudo.";
const keySudo = "Adding a key gives this account passwordless sudo, even with a password.";
const publicIp = page => page.getByRole("switch", { name: "Pseudo public IP" });
const summaryValue = (page, term) => page.locator(".create-orb-summary-lines > div")
  .filter({ has: page.locator("dt").filter({ hasText: new RegExp(`^${term}$`) }) }).locator("dd");

for (const [capture, colorScheme, width] of [
  ["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320], ["390-dark", "dark", 390],
]) {
  test(`C6 renders the network and access screen in the ${capture} layout`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const requests = await mount(page, reference);

    await expect(page.getByRole("heading", { name: "Create Orb", level: 1 })).toBeVisible();
    await expect(page.locator('[aria-current="step"]')).toHaveText("3Network and access");
    await expect(select(page, "VPC")).toHaveText("default");
    await expect(select(page, "Subnet")).toHaveText("default-a · 10.0.1.0/24");
    await expect(publicIp(page)).toBeChecked();
    await expect(select(page, "Pool")).toHaveText("home-lan · 10.10.40.100–199 · default");
    await expect(page.getByRole("button", { name: "Remove default" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove ssh" })).toBeVisible();
    await method(page, "Key").click();
    await expect(sshMode(page, "Saved keys")).toBeChecked();
    await method(page, "laptop").click();
    await method(page, "desktop").click();
    await expect(method(page, "mai-laptop")).not.toBeChecked();
    await expect(passwordInput(page)).toHaveCount(0);
    await expect(summaryValue(page, "Name")).toHaveText(reference.baseBody.name);
    await expect(summaryValue(page, "Network")).toHaveText("default / default-a");
    await expect(summaryValue(page, "SSH keys")).toHaveText("laptop, desktop");
    await expect(summaryValue(page, "SSH password")).toHaveText("Not set");
    await expect(page.getByText("14 of 32")).toBeVisible();
    await expect(page.getByText("26 of 64 GiB")).toBeVisible();
    await expect(page.getByText("4 of 5")).toBeVisible();

    const panel = page.getByRole("region", { name: "Network and access" });
    const summary = page.getByRole("complementary", { name: "Summary" });
    expect(await panel.evaluate(element => ({
      overflow: element.scrollWidth > element.clientWidth,
      background: globalThis.getComputedStyle(element).backgroundColor,
    }))).toEqual({ overflow: false, background: colorScheme === "dark" ? "rgb(28, 30, 33)" : "rgb(255, 255, 255)" });
    const panelBox = await panel.boundingBox();
    const summaryBox = await summary.boundingBox();
    if (width < 768) {
      expect(summaryBox.y).toBeGreaterThan(panelBox.y + panelBox.height);
      expect(summaryBox.x + summaryBox.width).toBeLessThanOrEqual(width);
      expect((await create(page).boundingBox()).height).toBeGreaterThanOrEqual(44);
    } else {
      expect(summaryBox.y).toBe(panelBox.y);
      expect(summaryBox.x).toBeGreaterThan(panelBox.x + panelBox.width);
    }

    await page.evaluate(() => globalThis.document.fonts.ready);
    if (capture === "light") {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument");
      for (const [selector, family] of [[".create-orb h1", /Inter/], [".orb-access-saved code", /^IBM Plex Mono$/]]) {
        const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
        expect(fonts.map(font => font.familyName)).toEqual(expect.arrayContaining([expect.stringMatching(family)]));
      }
      await cdp.detach();
    }
    const evidence = process.env.C6_EVIDENCE_DIR ?? testInfo.outputDir;
    await mkdir(evidence, { recursive: true });
    const screenshot = await page.screenshot({ path: join(evidence, `C6-${capture}.png`), fullPage: true, animations: "disabled" });
    await testInfo.attach(`C6-${capture}`, { body: screenshot, contentType: "image/png" });

    await select(page, "VPC").focus();
    await page.keyboard.press("Tab");
    await expect(select(page, "Subnet")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(publicIp(page)).toBeFocused();
    await page.keyboard.press("Space");
    await expect(publicIp(page)).not.toBeChecked();
    await expect(select(page, "Pool")).toHaveCount(0);
    await expect(page.getByText("3 of 5")).toBeVisible();
    await method(page, "Password").click();
    await passwordInput(page).fill("fixture-password");
    await expect(page.getByText(keySudo)).toBeVisible();
    await expect(create(page)).toBeEnabled();
    expect(await panel.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(false);
    expect(requests).toEqual([]);
  });
}

test("C6 emits scoped network IDs with saved keys or a generated key", async ({ page }) => {
  const requests = await mount(page, reference);

  await page.getByRole("button", { name: "Remove ssh" }).click();
  await method(page, "Key").click();
  await method(page, "laptop").click();
  await method(page, "desktop").click();
  await page.getByRole("checkbox", { name: "mai-laptop" }).press("Space");
  await expect(summaryValue(page, "SSH keys")).toHaveText("laptop, desktop, mai-laptop");
  await create(page).press("Enter");
  expect((await actions(page))[0]).toEqual(["createOrb", {
    target: { project: reference.project.id },
    body: { ...reference.baseBody,
      network: { subnet_id: "subnet-default-a", security_group_ids: ["group-default"],
        public_ip: { enabled: true, pool_id: "pool-home" } },
      ssh: { key_ids: ["key-laptop", "key-desktop", "key-mai"] },
    },
  }]);

  await chooseOption(select(page, "VPC"), { label: "lab" });
  await expect(create(page)).toBeDisabled();
  await expect(page.getByRole("button", { name: "Remove default" })).toHaveCount(0);
  await chooseOption(select(page, "Subnet"), { label: "lab-a · 10.2.0.0/24" });
  await expect(summaryValue(page, "Network")).toHaveText("lab / lab-a");

  const groupPicker = page.getByRole("button", { name: "Security groups", exact: true });
  await groupPicker.press("Enter");
  await expect(page.getByRole("menuitemcheckbox", { name: "ssh", exact: true })).toHaveCount(0);
  await page.getByRole("menuitemcheckbox", { name: "lab-ssh" }).press("Enter");
  await page.keyboard.press("Escape");
  await expect(groupPicker).toBeFocused();
  await expect(page.getByRole("button", { name: "Remove lab-ssh" })).toBeVisible();

  await chooseOption(select(page, "Pool"), { label: "edge-lan · 192.0.2.32–63" });
  await expect(summaryValue(page, "Pseudo public IP")).toHaveText("On · edge-lan");
  await publicIp(page).press("Space");
  await expect(summaryValue(page, "Pseudo public IP")).toHaveText("Off");

  await sshMode(page, "Saved keys").focus();
  await page.keyboard.press("ArrowRight");
  await expect(sshMode(page, "Generate a key")).toBeChecked();
  await expect(page.getByRole("table", { name: "Saved SSH keys" })).toHaveCount(0);
  await expect(summaryValue(page, "SSH keys")).toHaveText("Generate a key");
  await create(page).press("Enter");
  const network = { subnet_id: "subnet-lab-a", security_group_ids: ["group-lab"], public_ip: { enabled: false } };
  expect((await actions(page))[1][1].body).toEqual({ ...reference.baseBody, network, ssh: { generate: true } });

  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(openNetwork(page)).toBeVisible();
  expect((await actions(page)).at(-1)).toEqual(["cancel", { project: reference.project.id }]);
  await page.reload();
  await expect(openNetwork(page)).toBeVisible();
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
});

test("C6 blocks empty SSH access and removal of the final saved key", async ({ page }) => {
  await mount(page, reference);
  const key = method(page, "Key");
  const password = method(page, "Password");
  await expect(key).not.toBeChecked();
  await expect(password).not.toBeChecked();
  await expect(page.getByRole("radiogroup", { name: "SSH key source" })).toHaveCount(0);
  await expect(passwordInput(page)).toHaveCount(0);
  await expect(page.getByText("Choose a key, a password or both.")).toBeVisible();
  await expect(create(page)).toBeDisabled();
  await create(page).press("Enter");

  await key.focus();
  await page.keyboard.press("Space");
  await expect(key).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(password).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(sshMode(page, "Saved keys")).toBeFocused();
  await expect(page.getByText("Select at least one saved key.")).toBeVisible();
  const laptop = method(page, "laptop");
  await laptop.press("Space");
  await expect(create(page)).toBeEnabled();
  await password.press("Space");
  await passwordInput(page).fill("fixture-password");
  await expect(create(page)).toBeEnabled();
  await laptop.press("Space");
  await expect(create(page)).toBeDisabled();
  await expect(page.getByText("Select at least one saved key.")).toBeVisible();
  await expect(summaryValue(page, "SSH keys")).toHaveText("None selected");
  await key.press("Space");
  await expect(create(page)).toBeEnabled();
  await expect(page.getByText(passwordOnlySudo)).toBeVisible();
  await password.press("Space");
  await expect(page.getByText("Choose a key, a password or both.")).toBeVisible();
  expect(await actions(page)).toEqual([]);
});

test("C6 accepts only an SSH password when the project has no saved keys", async ({ page }) => {
  const requests = await mount(page, { ...reference, savedKeys: [] });
  await method(page, "Password").press("Space");
  const password = passwordInput(page);
  await expect(password).toHaveAttribute("type", "password");
  await expect(page.getByText("Enter an SSH password.")).toBeVisible();
  await expect(create(page)).toBeDisabled();
  await password.fill("short");
  await expect(password).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Use at least 8 characters.", { exact: true })).toBeVisible();
  await password.fill("        ");
  await expect(page.getByText("Enter an SSH password.")).toBeVisible();
  await expect(create(page)).toBeDisabled();
  await password.fill(" fixture-password ");
  await expect(page.getByText(passwordOnlySudo)).toBeVisible();
  await expect(summaryValue(page, "SSH password")).toHaveText("Set");
  await expect(page.getByRole("complementary", { name: "Summary" })).not.toContainText("fixture-password");
  await expect(page.getByText(/Console password/i)).toHaveCount(0);
  await expect(summaryValue(page, "SSH keys")).toHaveCount(0);

  await method(page, "Key").click();
  await expect(page.getByText("No saved SSH keys are available.")).toBeVisible();
  await expect(create(page)).toBeDisabled();
  await method(page, "Key").click();
  await expect(create(page)).toBeEnabled();
  await create(page).press("Enter");
  expect((await actions(page))[0][1].body.ssh).toEqual({ password: true });
  await expect(password).toHaveValue("");
  expect(requests).toEqual([]);
});

test("C6 validates pasted public keys and emits key-only access", async ({ page }) => {
  await mount(page, reference);
  await method(page, "Key").click();
  await page.getByText("Paste a key", { exact: true }).click();
  await expect(page.getByText("Paste at least one public key.")).toBeVisible();
  await expect(create(page)).toBeDisabled();
  await publicKeys(page).fill(`${pastedKey}\nssh-ed25519 AAAA`);
  await expect(page.getByText("Enter a valid OpenSSH public key on each line.")).toBeVisible();
  await expect(publicKeys(page)).toHaveAttribute("aria-invalid", "true");
  await expect(create(page)).toBeDisabled();
  await create(page).press("Enter");
  expect(await actions(page)).toEqual([]);
  const secondKey = pastedKey.replace("GxwdHh8g fixture", "GxwdHh8h alternate");
  await publicKeys(page).fill(`  ${pastedKey}\n\n${secondKey}  `);
  await expect(summaryValue(page, "SSH keys")).toHaveText("2 pasted");
  await create(page).press("Enter");
  expect((await actions(page))[0][1].body.ssh).toEqual({ pasted_keys: [pastedKey, secondKey] });
});

for (const [source, keyAccess] of [
  ["Saved keys", { key_ids: ["key-laptop"] }],
  ["Generate a key", { generate: true }],
  ["Paste a key", { pasted_keys: [pastedKey] }],
]) {
  test(`C6 combines ${source.toLowerCase()} with an SSH password`, async ({ page }) => {
    await mount(page, reference);
    await method(page, "Key").click();
    if (source !== "Saved keys") await page.getByText(source, { exact: true }).click();
    if (source === "Saved keys") await method(page, "laptop").click();
    if (source === "Paste a key") await publicKeys(page).fill(pastedKey);
    await expect(create(page)).toBeEnabled();

    await method(page, "Password").click();
    await expect(create(page)).toBeDisabled();
    await expect(page.getByText("Enter an SSH password.")).toBeVisible();
    await passwordInput(page).fill("fixture-password");
    await expect(page.getByText(keySudo)).toBeVisible();
    await expect(summaryValue(page, "SSH password")).toHaveText("Set");
    await create(page).press("Enter");
    const [[operation, request]] = await actions(page);
    expect(operation).toBe("createOrb");
    expect(request.body.ssh).toEqual({ ...keyAccess, password: true });
    expect(request.body).not.toHaveProperty("console_password");
  });
}

test("C6 clears discarded credentials when switching methods or cancelling", async ({ page }) => {
  await mount(page, reference);
  await method(page, "Key").click();
  await page.getByText("Paste a key", { exact: true }).click();
  await publicKeys(page).fill(pastedKey);
  await method(page, "Password").click();
  await passwordInput(page).fill("discard-this-password");

  await method(page, "Password").press("Space");
  await expect(passwordInput(page)).toHaveCount(0);
  await expect(summaryValue(page, "SSH password")).toHaveText("Not set");
  await method(page, "Password").press("Space");
  await expect(passwordInput(page)).toHaveValue("");
  await passwordInput(page).fill("fixture-password");
  await sshMode(page, "Paste a key").press("ArrowLeft");
  await expect(sshMode(page, "Generate a key")).toBeChecked();
  await sshMode(page, "Generate a key").press("ArrowRight");
  await expect(publicKeys(page)).toHaveValue("");
  await expect(create(page)).toBeDisabled();

  await publicKeys(page).fill(pastedKey);
  await method(page, "Key").press("Space");
  await expect(publicKeys(page)).toHaveCount(0);
  await expect(page.getByText(passwordOnlySudo)).toBeVisible();
  await method(page, "Key").press("Space");
  await page.getByText("Paste a key", { exact: true }).click();
  await expect(publicKeys(page)).toHaveValue("");
  await publicKeys(page).fill(pastedKey);
  await method(page, "Password").press("Space");
  await create(page).press("Enter");
  expect((await actions(page))[0][1].body.ssh).toEqual({ pasted_keys: [pastedKey] });

  await method(page, "Password").click();
  await passwordInput(page).fill("discard-on-cancel");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await openNetwork(page).press("Enter");
  await expect(method(page, "Key")).not.toBeChecked();
  await expect(method(page, "Password")).not.toBeChecked();
  await method(page, "Password").click();
  await expect(passwordInput(page)).toHaveValue("");
});

test("C6 uses alternate input and withholds create without project permission", async ({ page }) => {
  const requests = await mount(page, {
    ...reference, project: ref("project-ops", "ops"), vpcs: [labVpc], pools: [], savedKeys: [],
    draft: { ...reference.draft, vpcId: labVpc.id, subnetId: "subnet-lab-a", publicIpEnabled: false,
      securityGroupIds: [], savedKeyIds: [] },
    baseBody: { image_id: "img-debian", size: { millivcpu: 8000, ram_mib: 16384 }, root_disk_gib: 40 },
    summary: { image: "Debian 12", size: "8 vCPU · 16 GiB", rootDisk: "40 GiB · linked clone", node: "west" },
    quotaBeforeNetwork: [{ resource: "public_ip", used: 2, cap: null, source: "project" }],
    canCreate: false,
    failure: ["The previous placement attempt ran out of capacity."],
  });
  await expect(page.getByRole("alert")).toContainText("ran out of capacity");
  await expect(summaryValue(page, "Name")).toHaveText("Generated on create");
  await expect(summaryValue(page, "Image")).toHaveText("Debian 12");
  await expect(summaryValue(page, "Network")).toHaveText("lab / lab-a");
  await expect(summaryValue(page, "Node")).toHaveText("west");
  await method(page, "Key").click();
  await expect(page.getByText("No saved SSH keys are available.")).toBeVisible();
  await page.getByText("Generate a key", { exact: true }).click();
  await expect(page.getByText("2 · no cap")).toBeVisible();
  await publicIp(page).press("Space");
  await expect(select(page, "Pool")).toHaveText("No pools available");
  await expect(select(page, "Pool")).toBeDisabled();
  await expect(create(page)).toHaveAttribute("aria-description", "Requires a project member or owner.");
  await create(page).press("Enter");
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
});

test("C6 and C9 keep selected SSH methods through a refusal and back navigation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  const requests = await mount(page, {
    ...reference, refusal, baseBody: refusal.baseBody,
    summary: { ...reference.summary, size: refusal.summary.size, node: refusal.summary.node },
    quotaBeforeNetwork: refusal.quotaAfter.map(line => line.resource === "public_ip"
      ? { ...line, used: line.used - 1 } : line),
  });
  const password = "temporary-fixture-password";
  const summary = page.getByRole("complementary", { name: "Summary" });

  await method(page, "Key").click();
  await method(page, "laptop").click();
  await method(page, "Password").click();
  await passwordInput(page).fill(password);
  await create(page).click();

  await expect(page.getByRole("alert")).toContainText("Fix the 2 problems below.");
  await expect(summaryValue(page, "SSH keys")).toHaveText("laptop");
  await expect(summaryValue(page, "SSH password")).toHaveText("Set");
  await expect(summary).not.toContainText(password);
  await expect(passwordInput(page)).toHaveCount(0);
  expect((await actions(page))[0][1].body.ssh).toEqual({ key_ids: ["key-laptop"], password: true });

  await page.getByRole("button", { name: "Back to network and access" }).click();
  await expect(sshMode(page, "Saved keys")).toBeChecked();
  await expect(method(page, "laptop")).toBeChecked();
  await expect(method(page, "Password")).toBeChecked();
  await expect(passwordInput(page)).toHaveValue(password);
  await expect(summaryValue(page, "SSH password")).toHaveText("Set");
  expect(await page.evaluate(() => JSON.stringify([
    globalThis.location.href, { ...globalThis.localStorage }, { ...globalThis.sessionStorage },
    globalThis.c6Actions,
  ]))).not.toContain(password);

  await page.getByRole("button", { name: "Orbs", exact: true }).click();
  await openNetwork(page).click();
  await expect(method(page, "Key")).not.toBeChecked();
  await expect(method(page, "Password")).not.toBeChecked();
  await expect(summaryValue(page, "SSH password")).toHaveText("Not set");
  expect(requests).toEqual([]);
});
