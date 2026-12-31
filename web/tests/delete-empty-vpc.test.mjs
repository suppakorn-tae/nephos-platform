// Verifies N19 renders its selected VPC and owner-supplied action availability.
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
      import { DeleteEmptyVpc } from "./app/project/vpcs/delete-empty-vpc";
      export { referenceVpc, alternateVpc } from "./tests/fixtures/delete-empty-vpc";
      const unexpected = () => { throw new Error("N19 emitted an action during render"); };
      export function render(vpc, allowed) {
        return renderToStaticMarkup(<DeleteEmptyVpc vpc={vpc} onClose={unexpected}
          onConfirm={allowed ? unexpected : undefined} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, referenceVpc, alternateVpc } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

test("N19 names the selected VPC and renders an explicit destructive action", () => {
  const html = render(referenceVpc, true);
  assert.match(html, /role="alertdialog"/);
  assert.ok(html.includes(`Delete ${referenceVpc.name}?</h2>`));
  assert.match(html, /Remove all attached resources before deleting this VPC\./);
  assert.match(html, /aria-label="Close"/);
  assert.match(html, />Cancel<\/span>/);
  assert.match(html, /data-variant="destructive"[^>]*><span[^>]*>Delete VPC<\/span>/);
  assert.doesNotMatch(html, /<form|<button[^>]*disabled/);
});

test("N19 follows the changed target and disables confirmation when permission is lost", () => {
  const html = render(alternateVpc, false);
  assert.ok(html.includes(`Delete ${alternateVpc.name}?</h2>`));
  assert.ok(!html.includes(referenceVpc.name));
  assert.match(html, /You no longer have permission to delete this VPC\./);
  assert.match(html, /<button[^>]*disabled[^>]*><span[^>]*>Delete VPC<\/span>/);
  assert.doesNotMatch(html, /<button[^>]*disabled[^>]*><span[^>]*>Cancel<\/span>/);
});
