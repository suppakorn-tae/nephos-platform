// Verifies the A40 component follows typed values and permissions without invoking actions.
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
      import { NodeSettings } from "./app/admin/nodes/node-settings";
      import { inherited, overridden } from "./tests/fixtures/node-settings";
      export function render(editable) {
        const node = editable ? inherited : overridden;
        const unexpected = () => { throw new Error("A40 invoked an action during render"); };
        return renderToStaticMarkup(<NodeSettings node={node}
          draft={{ preferred_control: node.preferred_control, leader_rank: editable ? "9" : "0",
            cpu_overcommit: editable ? "" : "2.75" }}
          editable={editable} changed={{ control: true, cpu: false }} fields={{}}
          onEdit={unexpected} onSave={unexpected} onClose={unexpected} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`);

test("A40 renders two independently submitted forms, the owner's draft and actual inheritance", () => {
  const html = render(true);
  assert.match(html, /<dialog[^>]+aria-labelledby="node-settings-title"/);
  assert.match(html, /<dt>Node<\/dt><dd>birch<\/dd>/);
  assert.match(html, /<form aria-label="Control preferences">.*Save preferences.*<\/form>/);
  assert.match(html, /<form aria-label="CPU overcommit">.*Save CPU.*<\/form>/);
  assert.match(html, /<option value="true" selected="">Yes<\/option>/);
  assert.match(html, /<input[^>]+id="node-leader_rank"[^>]+value="9"/);
  assert.match(html, /Current ratio: 1\.5× \(inherited\)/);
});

test("A40 reflects different saved values and disables either write when access is unavailable", () => {
  const html = render(false);
  assert.match(html, /<dt>Node<\/dt><dd>maple<\/dd>/);
  assert.match(html, /<select[^>]+disabled=""><option value="true">Yes<\/option><option value="false" selected="">No<\/option>/);
  assert.match(html, /<input[^>]+id="node-leader_rank"[^>]+readOnly=""[^>]+value="0"/);
  assert.match(html, /<input[^>]+id="node-cpu_overcommit"[^>]+readOnly=""[^>]+value="2\.75"/);
  assert.match(html, /Current ratio: 2\.75× \(node override\)/);
  assert.match(html, /aria-disabled="true"[^>]*><span class="button-label">Save preferences/);
  assert.match(html, /aria-disabled="true"[^>]*><span class="button-label">Save CPU/);
});
