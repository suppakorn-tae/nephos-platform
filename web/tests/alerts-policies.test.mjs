// U39-O6 render coverage for missing values, owner permissions and passive mount.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { build } from "esbuild";

const { outputFiles } = await build({
  stdin: {
    loader: "tsx",
    resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    contents: `
      import { renderToStaticMarkup } from "react-dom/server.edge";
      import { AlertsPoliciesPanel } from "./app/project/monitoring/alerts-policies";
      const unexpected = () => { throw new Error("O6 emitted an intent during render"); };
      export const render = state => renderToStaticMarkup(<AlertsPoliciesPanel projectId="lab" state={state}
        onAction={unexpected} onQueryChange={unexpected} onColumnChange={unexpected}
        onPage={unexpected} onRetry={unexpected} onExit={unexpected} />);
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

test("O6 renders the supplied policy state without inferring missing values or permissions", () => {
  const html = render({
    kind: "ready", query: { filter: "", order_by: "name", page_size: 50 },
    hiddenColumns: ["scope"], offset: 50, pageNumber: 2, previousPageToken: "previous",
    selectedPolicyId: "one", result: { total_size: 51, items: [{
      id: "one", name: "IO ceiling", enabled: false, built_in: null,
      allowedCommands: ["getAlertPolicy", "previewAlertPolicy"],
    }] },
  });
  assert.match(html, /Policies<span> \(51\)<\/span>/);
  assert.match(html, /aria-current="true"[^>]*>.*IO ceiling/);
  assert.match(html, /aria-checked="false"[^>]*disabled/);
  assert.match(html, /data-column="open" data-label="Open">—/);
  assert.match(html, /aria-label="Preview IO ceiling"/);
  assert.match(html, /51–51 of 51/);
  assert.doesNotMatch(html, /Edit IO ceiling|More actions|Applies to|Clear filters/);
});

test("O6 renders owner loading and denial states without policy rows", () => {
  assert.match(render({ kind: "loading" }), /Loading policies…/);
  const denied = render({ kind: "denied", instruction: "Project access was removed." });
  assert.match(denied, /Project access was removed/);
  assert.match(denied, /Back to incidents/);
  assert.doesNotMatch(denied, /role="table"/);
});
