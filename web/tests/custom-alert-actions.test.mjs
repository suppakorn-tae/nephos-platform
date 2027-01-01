// Verifies O20 renders the permitted custom row commands and protects built-in policies.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { build } from "esbuild";

const bundle = await build({
  stdin: {
    loader: "tsx",
    resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    contents: `
      import { renderToStaticMarkup } from "react-dom/server.edge";
      import { CustomAlertActions } from "./app/project/monitoring/custom-alert-actions";
      export { referencePolicies, alternatePolicies } from "./tests/fixtures/custom-alert-actions";
      const unexpected = () => { throw new Error("O20 emitted a command during render"); };
      export function render(policy, allowed) {
        return renderToStaticMarkup(<CustomAlertActions projectId="project-ml" policy={policy}
          allowedCommands={allowed} onCommand={unexpected} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, referencePolicies, alternatePolicies } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

const all = ["updateAlertPolicy", "previewAlertPolicy", "deleteAlertPolicy"];

test("O20 renders inline Edit and Preview plus the overflow trigger for a permitted custom row", () => {
  const policy = referencePolicies.find(row => row.name === "Quota near cap");
  const html = render(policy, all);
  assert.match(html, /class="custom-alert-actions"/);
  assert.match(html, /data-command="updateAlertPolicy"[^>]*aria-label="Edit Quota near cap"/);
  assert.match(html, /data-command="previewAlertPolicy"[^>]*aria-label="Preview Quota near cap"/);
  assert.match(html, /aria-label="More actions for Quota near cap"/);
  assert.match(html, />Edit<\/span>/);
  assert.match(html, />Preview<\/span>/);
  assert.doesNotMatch(html, /<input|<select|<dialog|role="combobox"/);
});

test("O20 protects built-in policies even when write commands are permitted", () => {
  for (const builtIn of referencePolicies.filter(row => row.built_in !== null)) {
    assert.equal(render(builtIn, all), "");
  }
});

test("O20 follows changed values and lost permissions", () => {
  const policy = alternatePolicies[0];
  const viewer = render(policy, ["previewAlertPolicy"]);
  assert.ok(viewer.includes('aria-label="Preview Disk pressure"'));
  assert.ok(!viewer.includes("Edit Disk pressure"));
  assert.ok(!viewer.includes("More actions for"));
  const editor = render(policy, ["updateAlertPolicy", "deleteAlertPolicy"]);
  assert.ok(editor.includes('aria-label="Edit Disk pressure"'));
  assert.ok(editor.includes('aria-label="More actions for Disk pressure"'));
  assert.ok(!editor.includes("Preview"));
  assert.equal(render(policy, []), "");
  assert.ok(!alternatePolicies.some(row => row.name === referencePolicies[0].name));
});
