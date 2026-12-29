// Verifies A65 renders the owner's observed conflict read and its access states.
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
      import { RangeConflict } from "./app/admin/network/range-conflict";
      import {
        referenceConflict, referenceProjects, alternateConflict, alternateProjects,
      } from "./tests/fixtures/range-conflict";
      const unexpected = () => { throw new Error("A65 invoked a callback during render"); };
      export { referenceConflict, referenceProjects, alternateConflict, alternateProjects };
      export function render(state) {
        return renderToStaticMarkup(<RangeConflict state={state} onClose={unexpected} onRetry={unexpected} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, referenceConflict, referenceProjects, alternateConflict, alternateProjects } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

test("A65 renders the observed range, label and affected VPC with owner-supplied projects", () => {
  const ready = render({ kind: "ready", range: referenceConflict, projects: referenceProjects });
  assert.match(ready, /<dialog.*aria-labelledby=/);
  assert.match(ready, /<dt>Range<\/dt><dd><code>192\.168\.50\.0\/24<\/code><\/dd>/);
  assert.match(ready, /<dt>Label<\/dt><dd>Old lab LAN<\/dd>/);
  assert.match(ready, /<dt>Affected VPC<\/dt><dd>lab-legacy<\/dd>/);
  assert.match(ready, /<dt>Project<\/dt><dd>ml<\/dd>/);
  assert.match(ready, /<h3>Next step<\/h3>/);
  assert.match(ready, /The VPC continues running\. Review the reservation before adding another network in this range\./);
  assert.match(ready, /aria-label="Close range conflict"/);
  assert.doesNotMatch(ready, /<form|>Retry<|Add range|Remove/);

  const alternate = render({ kind: "ready", range: alternateConflict, projects: alternateProjects });
  assert.match(alternate, /172\.22\.0\.0\/20/);
  assert.match(alternate, /Training network/);
  assert.match(alternate, /gpu-farm/);
  assert.match(alternate, /edge-cache/);
  assert.match(alternate, /<dd>compute<\/dd>/);
  assert.match(alternate, /<dd>edge<\/dd>/);
  assert.doesNotMatch(alternate, /lab-legacy|Old lab LAN|192\.168\.50\.0/);

  const unresolved = render({ kind: "ready", range: referenceConflict });
  assert.match(unresolved, /<dt>Project<\/dt><dd>Unavailable<\/dd>/);
});

test("A65 separates loading, failed reads and denied access without firing callbacks", () => {
  assert.match(render({ kind: "loading", name: referenceConflict.cidr }),
    /role="status">Loading conflict for 192\.168\.50\.0\/24/);
  const failed = render({ kind: "error", message: "503 · detail · Request ID a65-read" });
  assert.match(failed, /role="alert"/);
  assert.match(failed, /Could not load the range conflict/);
  assert.match(failed, /Request ID a65-read/);
  assert.match(failed, />Retry</);
  const denied = render({ kind: "denied" });
  assert.match(denied, /Range conflict access unavailable/);
  assert.doesNotMatch(denied, />Retry<|<dt>Range<|lab-legacy/);
});
