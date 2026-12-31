// Checks U23-N30 controlled rendering and save availability with synthetic owners.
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
      import { VirtualIpsView } from "./app/project/virtual-ips/virtual-ips-view";
      export { reference, alternate } from "./tests/fixtures/allowed-orbs";
      const unexpected = () => { throw new Error("N30 emitted an action while rendering"); };
      export function render(data, overrides = {}, canUpdate = true) {
        const [row] = data.rows;
        return renderToStaticMarkup(<VirtualIpsView virtualIps={[{ ...row, canUpdate }]} canCreate={false} editor={null}
          allowedOrbsEditor={{ projectId: data.projectId, vipId: row.id, ifMatch: data.ifMatch, orbs: data.orbs,
            allowedOrbIds: row.allowed.map(orb => orb.id), onDraftChange: unexpected, onSave: unexpected, ...overrides }}
          onOpenCreate={unexpected} onSubnetChange={unexpected} onDraftChange={unexpected}
          onCreate={unexpected} onUpdate={unexpected} onDelete={unexpected} onCancel={unexpected} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, reference, alternate } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

test("U23-N30 distinguishes observed holder and the selected draft Orbs", () => {
  const drawer = render(reference, { allowedOrbIds: ["orb-lb-3"], failure: ["That version has changed."] }).split("<dialog")[1];
  assert.match(drawer, /<h2[^>]*>Allowed Orbs<\/h2>/);
  assert.match(drawer, /<dt>Virtual IP<\/dt><dd><code>10\.20\.1\.250<\/code><\/dd><dt>Subnet<\/dt><dd>train-a<\/dd>/);
  assert.match(drawer, /aria-expanded="false"[^>]*>.*>lb-3<\/span>/);
  assert.match(drawer, /allowed-orbs-holder"><span>Current holder<\/span><strong>lb-1<\/strong>/);
  assert.match(drawer, /<span>Allowed<\/span><strong>lb-3<\/strong>/);
  assert.doesNotMatch(drawer, /lb-2/);
  assert.match(drawer, /role="alert">That version has changed\./);
  assert.match(drawer, />Cancel<.*type="submit".*>Save changes</);
});

test("U23-N30 shows an unheld VIP and disables editing when access is removed", () => {
  const html = render(alternate, { allowedOrbIds: [] }, false);
  assert.doesNotMatch(html, /aria-label="Edit 172\.22\.2\.3"/);
  assert.match(html, /<dt>Current holder<\/dt><dd>nobody<\/dd>/);
  assert.match(html, /role="status">You don’t have permission to edit allowed Orbs\./);
  assert.match(html, /<button(?=[^>]*\bdisabled="")(?=[^>]*type="submit")[^>]*>.*>Save changes</);
  assert.doesNotMatch(html, /allowed-orbs-holder|10\.20\.1\.250/);
  assert.doesNotMatch(render(alternate, { vipId: "missing" }), /<dialog/);
});
