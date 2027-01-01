// Verifies C6 layout, scoped network choices, SSH modes and render-only create intents.
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import { chooseOption } from "../choose-option.mjs";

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
    securityGroupIds: ["group-default", "group-ssh"], sshMode: "saved", savedKeyIds: ["key-laptop", "key-desktop"],
    pastedKeys: "", consolePassword: "",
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
const publicIp = page => page.getByRole("switch", { name: "Pseudo public IP" });
const summaryValue = (page, term) => page.locator(".create-orb-summary-lines > div")
  .filter({ has: page.locator("dt").filter({ hasText: new RegExp(`^${term}$`) }) }).locator("dd");

for (const [capture, colorScheme, width] of [["light", "light", 1440], ["dark", "dark", 1440], ["320", "light", 320]]) {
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
    await expect(sshMode(page, "Saved keys")).toBeChecked();
    await expect(page.getByRole("checkbox", { name: "laptop", exact: true })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: "desktop", exact: true })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: "mai-laptop" })).not.toBeChecked();
    await expect(page.getByLabel(/^Console password/)).toHaveValue("");
    await expect(summaryValue(page, "Name")).toHaveText(reference.baseBody.name);
    await expect(summaryValue(page, "Network")).toHaveText("default / default-a");
    await expect(summaryValue(page, "SSH keys")).toHaveText("laptop, desktop");
    await expect(summaryValue(page, "Console password")).toHaveText("Not set");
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
    if (width === 320) {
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
    expect(requests).toEqual([]);
  });
}

test("C6 submits scoped network IDs and the selected SSH mode as an intent", async ({ page }) => {
  const requests = await mount(page, reference);

  await page.getByRole("button", { name: "Remove ssh" }).click();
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

  await sshMode(page, "Generate a key").focus();
  await page.keyboard.press("ArrowRight");
  await expect(sshMode(page, "Paste a key")).toBeChecked();
  await expect(create(page)).toBeDisabled();
  await page.getByLabel("Public keys", { exact: true }).fill("  ssh-ed25519 AAAA fixture-one\n\nssh-ed25519 BBBB fixture-two ");
  const password = page.getByLabel(/^Console password/);
  await password.fill("short");
  await expect(page.getByText("Use at least 8 characters.")).toBeVisible();
  await expect(create(page)).toBeDisabled();
  await password.fill("fixture-password");
  await expect(summaryValue(page, "Console password")).toHaveText("Set");
  await expect(page.getByText("fixture-password", { exact: true })).toHaveCount(0);
  await create(page).press("Enter");
  expect((await actions(page))[2][1].body).toEqual({
    ...reference.baseBody, network, ssh: { pasted_keys: ["ssh-ed25519 AAAA fixture-one", "ssh-ed25519 BBBB fixture-two"] },
    console_password: "fixture-password",
  });

  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(openNetwork(page)).toBeVisible();
  expect((await actions(page)).at(-1)).toEqual(["cancel", { project: reference.project.id }]);
  await page.reload();
  await expect(openNetwork(page)).toBeVisible();
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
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
  await expect(page.getByText("No saved SSH keys are available.")).toBeVisible();
  await expect(page.getByText("2 · no cap")).toBeVisible();
  await publicIp(page).press("Space");
  await expect(select(page, "Pool")).toHaveText("No pools available");
  await expect(select(page, "Pool")).toBeDisabled();
  await expect(create(page)).toHaveAttribute("aria-description", "Requires a project member or owner.");
  await create(page).press("Enter");
  expect(await actions(page)).toEqual([]);
  expect(requests).toEqual([]);
});
