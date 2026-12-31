// Checks N28's render-only contract with distinct selected allocations.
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
      import { UnassignAddress, UnassignAddressAction } from "./app/project/public-ips/unassign-address";
      export { alternate, reference } from "./tests/fixtures/unassign-address";
      const unexpected = () => { throw new Error("N28 emitted a callback during render"); };
      export const render = props =>
        renderToStaticMarkup(<UnassignAddress {...props} onUnassign={unexpected} onCancel={unexpected} />);
      export const entry = props => renderToStaticMarkup(<UnassignAddressAction {...props} onReview={unexpected} />);
    `,
  },
  bundle: true, format: "esm", jsx: "automatic", write: false, loader: { ".css": "empty" },
});
const { render, entry, alternate, reference } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);
const confirm = html => html.match(/<button[^>]*data-variant="destructive"[^>]*>/)?.[0];

test("N28 shows the reviewed mapping and retained project allocation", () => {
  const html = render({ ...reference, canUnassign: true });
  assert.match(html, /Unassign 10\.10\.40\.113 from web-1\?/);
  assert.match(html, /The address stays allocated to ml\./);
  assert.match(html, /Now · web-1<\/dt><dd><code>10\.10\.40\.113<\/code>/);
  assert.match(html, /After · project ml<\/dt><dd>Unassigned/);
  assert.match(html, /aria-label="Close"/);
  assert.match(html, />Cancel<\/span>/);
  assert.doesNotMatch(confirm(html), /aria-disabled/);

  const second = render({ ...alternate, canUnassign: true });
  assert.match(second, /Unassign 192\.0\.2\.40 from edge-proxy\?/);
  assert.match(second, /After · project edge-cache<\/dt><dd>Unassigned/);
  assert.doesNotMatch(second, /web-1|10\.10\.40\.113/);
});

test("N28 gates entry and confirmation, and exposes owner-supplied error recovery", () => {
  const props = { ...alternate, canUnassign: true };
  assert.match(entry(props), /aria-haspopup="dialog"/);
  assert.equal(entry({ ...props, canUnassign: false }), "");
  assert.equal(entry({ ...props, publicIp: { ...props.publicIp, currentOrb: null } }), "");

  const failure = { message: "Review the current allocation.", requestId: "request-28" };
  for (const patch of [{ canUnassign: false }, { publicIp: { ...props.publicIp, etag: undefined } },
    { pending: true }, { failure }]) {
    assert.match(confirm(render({ ...props, ...patch })), /aria-disabled="true"/);
  }
  const failed = render({ ...props, failure });
  assert.match(failed, /role="alert"/);
  assert.match(failed, /Review the current allocation\./);
  assert.match(failed, /Request ID <code>request-28<\/code>/);
  assert.doesNotMatch(failed, />Retry<\/span>/);
  assert.match(render({ ...props, failure: { ...failure, onRetry() {} } }), />Retry<\/span>/);
});
