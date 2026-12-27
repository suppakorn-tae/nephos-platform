// Checks the G4 guidance and quota defaults in the shared create-project drawer.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { chromium, expect } from "@playwright/test";
import { build } from "esbuild";
import swc from "next/dist/build/swc/index.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const hint = "Lowercase letters, digits and dashes; starts with a letter. Unique per creator.";
const quotaLabels = ["vCPU", "RAM", "Disk", "Pseudo public IPs"];
const fixtures = [
  { createdProjects: 4, maxProjects: 5, existingNames: ["ml", "web"], limit: "4 of 5" },
  { createdProjects: 2, maxProjects: null, existingNames: ["atlas"], limit: "2" },
];

test("the name hint and quota defaults render for capped and uncapped accounts", async () => {
  await swc.loadBindings();
  const jsx = registerHooks({
    load(url, context, nextLoad) {
      if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
      if (!url.endsWith(".tsx")) return nextLoad(url, context);
      const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
        jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
      });
      return { format: "module", source: code, shortCircuit: true };
    },
  });
  const { CreateProjectView } = await import("../app/projects/create-project-view.tsx").finally(() => jsx.deregister());
  const inert = () => assert.fail("Rendering the drawer must not perform an action");

  for (const { limit, ...props } of fixtures) {
    const markup = renderToStaticMarkup(createElement(CreateProjectView, {
      ...props, pending: false, onCancel: inert, onSubmit: inert,
    }));
    assert.ok(markup.includes(`You become its owner. You have created ${limit}.`));
    assert.match(markup, /<input[^>]*id="create-project-name"[^>]*aria-describedby="create-project-name-hint"/);
    assert.ok(markup.includes(`<p id="create-project-name-hint" class="form-field-hint">${hint}</p>`));
    assert.doesNotMatch(markup, /aria-invalid|role="alert"/);
    const quotas = quotaLabels.map(label => `<dt>${label}</dt><dd>Cluster default</dd>`).join("");
    assert.ok(markup.includes(`<dl>${quotas}</dl><p>An owner can change these later on the Quotas page.</p>`));
    assert.match(markup, /<\/section><\/div><footer class="create-project-drawer-footer">/);
  }
});

test("the drawer keeps the guidance through conflict, pending and failure in both layouts", { timeout: 20000 }, async t => {
  // The Node suite runs before the browser installation in CI. Mark the browser-only case
  // skipped when Chromium is absent so the markup check still runs on a fresh install.
  const browser = await chromium.launch().catch(error => {
    if (!error.message.includes("Executable doesn't exist")) throw error;
    t.skip("Playwright Chromium is not installed");
  });
  if (!browser) return;
  t.after(() => browser.close());

  const bundle = await build({
    stdin: {
      contents: `
        import { useState } from "react";
        import { createRoot } from "react-dom/client";
        import { CreateProjectView } from "../app/projects/create-project-view";
        import "../app/dashboard.css";
        function Fixture() {
          const [open, setOpen] = useState(false);
          const [mutation, setMutation] = useState({ pending: false, failure: null });
          globalThis.rejectDraft = () => setMutation({ pending: false, failure: {
            messages: ["Project creation is temporarily unavailable. Try again shortly."],
          }});
          return <>
            <button onClick={() => setOpen(true)}>Open drawer</button>
            {open && <CreateProjectView {...globalThis.fixture} {...mutation}
              onCancel={() => setOpen(false)} onSubmit={() => setMutation({ pending: true, failure: null })} />}
          </>;
        }
        createRoot(document.getElementById("fixture")).render(<Fixture />);
      `,
      resolveDir: fileURLToPath(new URL(".", import.meta.url)),
      loader: "tsx",
    },
    bundle: true, jsx: "automatic", external: ["/fonts/*"], write: false, outdir: "/virtual-g4-fixture",
    define: { "process.env.NODE_ENV": '"production"' },
  });

  for (const [index, fixture] of fixtures.entries()) {
    const width = index === 0 ? 1440 : 320;
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><div id="fixture"></div>');
    await page.evaluate(data => { globalThis.fixture = data; }, fixture);
    await page.addStyleTag({ content: bundle.outputFiles.find(file => file.path.endsWith(".css")).text });
    await page.addScriptTag({ content: bundle.outputFiles.find(file => file.path.endsWith(".js")).text });

    const entry = page.getByRole("button", { name: "Open drawer" });
    const drawer = page.getByRole("dialog", { name: "Create project" });
    await entry.click();
    const name = drawer.getByRole("textbox", { name: "Project name" });
    const description = drawer.getByRole("textbox", { name: "Description" });
    const submit = drawer.getByRole("button", { name: "Create project" });
    const quotas = drawer.getByRole("region", { name: "Quotas" });
    await expect(name).toBeFocused();
    await expect(name).toHaveAccessibleDescription(hint);
    await expect(drawer.getByText(`You become its owner. You have created ${fixture.limit}.`)).toBeVisible();
    await expect(quotas.locator("dt")).toHaveText(quotaLabels);
    await expect(quotas.locator("dd")).toHaveText(quotaLabels.map(() => "Cluster default"));

    await page.emulateMedia({ colorScheme: "light" });
    const light = await drawer.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
    await page.emulateMedia({ colorScheme: "dark" });
    const dark = await drawer.evaluate(el => globalThis.getComputedStyle(el).backgroundColor);
    assert.notEqual(light, dark);
    assert.equal(await drawer.evaluate(el => el.scrollWidth <= el.clientWidth &&
      el.getBoundingClientRect().left >= 0), true);
    await expect(quotas).toBeInViewport({ ratio: 1 });
    await expect(submit).toBeInViewport({ ratio: 1 });

    const duplicate = fixture.existingNames[0];
    await description.fill("Keep this description");
    await name.fill(duplicate);
    const conflict = `You already have a project named ${duplicate}. Choose a different name.`;
    await expect(name).toHaveAccessibleDescription(`${hint} ${conflict}`);
    await expect(name).toHaveAttribute("aria-invalid", "true");
    await expect(submit).toBeDisabled();
    await name.fill("robotics");
    await expect(name).toHaveAccessibleDescription(hint);
    await submit.click();
    const creating = drawer.getByRole("button", { name: "Creating…" });
    await expect(creating).toBeDisabled();
    await expect(creating).toHaveAttribute("aria-busy", "true");
    await page.evaluate(() => globalThis.rejectDraft());
    await expect(drawer.getByRole("alert")).toHaveText("Project creation is temporarily unavailable. Try again shortly.");
    await expect(name).toHaveValue("robotics");
    await expect(description).toHaveValue("Keep this description");
    await expect(submit).toBeEnabled();

    await name.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(entry).toBeFocused();
    await page.close();
  }
});
