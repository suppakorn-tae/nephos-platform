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
      import { SubnetInUse } from "./app/project/vpcs/subnet-in-use";
      export { reference, alternate } from "./tests/fixtures/subnet-in-use";
      export const render = props => renderToStaticMarkup(<SubnetInUse {...props} />);
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, reference, alternate } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);
const unexpected = () => assert.fail("N16 emitted a callback during render");

test("N16 maps the selected subnet and observed count into the blocked delete drawer", () => {
  const html = render({ subnet: reference, orbCount: reference.orbCount, onClose: unexpected, onBackToDetails: unexpected });
  assert.match(html, /<dialog[^>]+aria-labelledby="[^"]+"[^>]+aria-describedby="[^"]+"/);
  assert.match(html, /Subnet in use/);
  assert.match(html, /<strong>train-a<\/strong>/);
  assert.match(html, /<code>10\.20\.1\.0\/24<\/code>/);
  assert.match(html, /<dt>Orbs<\/dt><dd>2<\/dd>/);
  assert.match(html, /role="alert".*Attached Orbs block deletion/);
  assert.match(html, /<strong>2 Orbs<\/strong>/);
  assert.match(html, /<button(?![^>]*aria-disabled)[^>]*data-variant="primary"[^>]*>.*Back to subnet details/);
});

test("N16 handles changed values, unavailable attachment counts and denied recovery", () => {
  const html = render({ subnet: alternate, orbCount: alternate.orbCount, onClose: unexpected });
  assert.match(html, /research-edge-west/);
  assert.match(html, /172\.22\.4\.0\/22/);
  assert.match(html, /An attached Orb blocks deletion/);
  assert.match(html, /<strong>1 Orb<\/strong>/);
  assert.match(html, /<button(?=[^>]*data-variant="primary")(?=[^>]*aria-disabled="true")[^>]*><span[^>]*>Back to subnet details<\/span>/);
  assert.doesNotMatch(html, /train-a|2 Orbs/);

  const missing = render({ subnet: alternate, onClose: unexpected });
  assert.match(missing, /<dt>Orbs<\/dt><dd>Unavailable<\/dd>/);
  assert.match(missing, /<strong>Orb count unavailable<\/strong>/);
});
