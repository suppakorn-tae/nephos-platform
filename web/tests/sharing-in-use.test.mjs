// Checks the U20-N20 drawer's typed inputs, recovery controls and render safety.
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
      import { SharingInUse } from "./app/project/vpcs/sharing-in-use";
      export { referenceSharing, alternateSharing } from "./tests/fixtures/sharing-in-use";
      const unexpected = () => { throw new Error("N20 emitted a callback during render"); };
      export function render({ vpc, share }) {
        return renderToStaticMarkup(<SharingInUse networkName={vpc.name}
          projectName={share.project.name} workloadCount={share.workload_count}
          onClose={unexpected} onBackToSharing={unexpected} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, referenceSharing, alternateSharing } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

test("U20-N20 renders the selected network, consuming project and constraint with exit controls", () => {
  const html = render(referenceSharing);
  assert.match(html, /<dialog[^>]+aria-labelledby=.*aria-describedby=/);
  assert.match(html, /<dt>Network<\/dt><dd><strong>train-net<\/strong><\/dd>/);
  assert.match(html, /<dt>Shared with<\/dt><dd>course-sen201<\/dd>/);
  assert.match(html, /<dt>Attached Orbs<\/dt><dd>3<\/dd>/);
  assert.match(html, /role="alert".*Peer project still uses this network/);
  assert.match(html, /role="group" aria-label="Workloads using the shared VPC".*3 attached Orbs/);
  assert.match(html, /aria-label="Close sharing in use"/);
  assert.match(html, />Close<\/span>/);
  assert.match(html, />Back to VPC sharing<\/span>/);
  assert.doesNotMatch(html, /<form|>Retry<|>Remove sharing</);
});

test("U20-N20 uses changed values and shows missing counts as unavailable", () => {
  const html = render(alternateSharing);
  assert.match(html, /edge-cache/);
  assert.match(html, /research-systems-consumer-west/);
  assert.match(html, />1 attached Orb</);
  assert.doesNotMatch(html, /train-net|course-sen201|3 attached Orbs/);

  const missing = render({ ...alternateSharing, share: { project: alternateSharing.share.project } });
  assert.match(missing, /<dt>Attached Orbs<\/dt><dd>Unavailable<\/dd>/);
  assert.match(missing, /Orb count unavailable/);
  assert.doesNotMatch(missing, />0 attached Orbs</);
});
