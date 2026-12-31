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
      import { VpcInUse } from "./app/project/vpcs/vpc-in-use";
      import { resourceInUse } from "./tests/fixtures/vpc-in-use";
      export { referenceVpc, alternateVpc } from "./tests/fixtures/vpc-in-use";
      const unexpected = () => { throw new Error("N18 emitted an action during render"); };
      export function render(vpc, allowed = true) {
        return renderToStaticMarkup(<VpcInUse vpc={vpc} problem={resourceInUse}
          onClose={unexpected} onBackToDetails={allowed ? unexpected : undefined} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, referenceVpc, alternateVpc } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

test("N18 distinguishes containment from sharing and exposes recovery controls", () => {
  const html = render(referenceVpc);
  assert.match(html, /<dt>Network<\/dt><dd><strong>train-net<\/strong><\/dd>/);
  assert.match(html, /<dt>Subnets<\/dt><dd>2<\/dd>/);
  assert.match(html, /role="alert".*Resources block deletion/);
  assert.match(html, /<span>Contains<\/span><strong>2 subnets<\/strong>/);
  assert.match(html, /<span>Shared with<\/span><strong>course-sen201<\/strong>/);
  assert.match(html, /aria-label="Close VPC in use"/);
  assert.match(html, />Back to VPC details<\/span>/);
  assert.doesNotMatch(html, /<form|<button[^>]*disabled/);
});

test("N18 follows supplied counts, projects and access and distinguishes empty reads", () => {
  const html = render(alternateVpc, false);
  assert.match(html, /camera-ingest/);
  assert.match(html, />1 subnet</);
  assert.match(html, /research-systems-consumer-west, qa/);
  assert.match(html, /<button[^>]*disabled[^>]*>.*Back to VPC details/);
  assert.doesNotMatch(html, /train-net|course-sen201/);

  const missing = render({ ...alternateVpc, subnetCount: undefined, sharedWith: undefined });
  assert.match(missing, /<dt>Shared with<\/dt><dd>Unavailable<\/dd>/);
  assert.match(missing, />Subnet count unavailable</);
  const empty = render({ ...alternateVpc, subnetCount: 0, sharedWith: [] });
  assert.match(empty, /<dt>Shared with<\/dt><dd>None<\/dd>/);
  assert.match(empty, />0 subnets</);
});
