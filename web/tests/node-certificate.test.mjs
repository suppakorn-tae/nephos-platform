// Verifies A41 renders the owner's result without firing action callbacks.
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
      import { NodeCertificate } from "./app/admin/nodes/node-certificate";
      import { certificateClock, validNode, expiredNode } from "./tests/fixtures/node-certificate";
      const checkedAt = Date.parse(certificateClock);
      const unexpected = () => { throw new Error("A41 invoked a callback during render"); };
      export { checkedAt, validNode, expiredNode };
      export function render(state) {
        return renderToStaticMarkup(<NodeCertificate state={state} onClose={unexpected} onRetry={unexpected} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, checkedAt, validNode, expiredNode } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

test("A41 renders node identity, UTC renewal and status from the certificate read", () => {
  const valid = render({ kind: "ready", node: validNode, checkedAt });
  assert.match(valid, /<dialog.*aria-labelledby=/);
  assert.match(valid, /<dt>Node<\/dt><dd><strong>cedar-control<\/strong>/);
  assert.match(valid, /<dt>Issuer<\/dt><dd>Strata cluster CA<\/dd>/);
  assert.match(valid, /<dt>Status<\/dt><dd>Valid<\/dd>/);
  assert.match(valid, /<time dateTime="2027-02-03T10:00:00Z">3 Feb 2027<\/time>/i);
  assert.match(valid, /Strata renews the certificate automatically/);
  assert.match(valid, /aria-label="Close node certificate"/);
  assert.doesNotMatch(valid, /<form|>Retry</);

  const atExpiration = render({ kind: "ready", node: expiredNode, checkedAt: Date.parse(expiredNode.certificate.not_after) });
  assert.match(atExpiration, /willow-edge-recovery/);
  assert.match(atExpiration, /Expired/);
  assert.match(atExpiration, /16 Dec 2026/);
  assert.match(atExpiration, /23 Dec 2026/);
  assert.doesNotMatch(atExpiration, />Valid</);

  const partial = render({ kind: "ready", node: { ...validNode, certificate: { serial: "TEST" } }, checkedAt });
  assert.match(partial, /<dt>Status<\/dt><dd>Unknown<\/dd>/);
  assert.match(partial, /<dt>Renewal<\/dt><dd>Unknown<\/dd>/);
});

test("A41 exposes Retry only for a failed read with continued access", () => {
  assert.match(render({ kind: "loading", name: validNode.name }), /role="status">Loading certificate for cedar-control/);
  assert.match(render({ kind: "unavailable", name: validNode.name }), /Certificate details are unavailable for cedar-control/);
  const failed = render({ kind: "error", requestId: "a41-error" });
  assert.match(failed, /role="alert"/);
  assert.match(failed, /<code>a41-error<\/code>/);
  assert.match(failed, />Retry</);
  const denied = render({ kind: "denied" });
  assert.match(denied, /Only administrators can view node certificates/);
  assert.doesNotMatch(denied, />Retry<|<dt>Node<|Strata cluster CA/);
});
