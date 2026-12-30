// Checks U22-N27 rendering from typed owner data without invoking callbacks.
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
      import { MovePublicIp } from "./app/project/public-ips/move-public-ip";
      export { referenceData, alternateData } from "./tests/fixtures/move-public-ip";
      const unexpected = () => { throw new Error("N27 emitted a callback during render"); };
      export function render(props) {
        return renderToStaticMarkup(<MovePublicIp {...props}
          onDestinationChange={unexpected} onSubmit={unexpected} onCancel={unexpected} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, referenceData, alternateData } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

test("N27 renders the address, current and proposed Orb, impact and explicit actions", () => {
  const html = render({ ...referenceData, destinationId: "orb-scratch", canMove: true });
  assert.match(html, /^<dialog\b[^>]*aria-labelledby=/);
  assert.match(html, />Move pseudo public IP<\/h2>/);
  assert.match(html, /<dt>Address<\/dt><dd><code>10\.10\.40\.113<\/code><\/dd>/);
  assert.match(html, /<dt>Current Orb<\/dt><dd>web-1 · hestia<\/dd>/);
  assert.match(html, />New Orb<\/label>/);
  assert.match(html, /data-value="orb-scratch"><span[^>]*>scratch-2 · hestia/);
  assert.match(html, /Existing connections to web-1 can drop/);
  assert.match(html, /<dt>Current Orb<\/dt><dd>web-1<\/dd>.*<dt>New Orb<\/dt><dd>scratch-2<\/dd>/);
  assert.match(html, /aria-label="Close move address"/);
  assert.match(html, /type="button"[^>]*><span[^>]*>Cancel/);
  assert.match(html, /type="submit"[^>]*><span[^>]*>Move address/);
  assert.doesNotMatch(html, /aria-disabled="true"/);
});

test("N27 preserves the alternate draft and explains an owner-supplied denial", () => {
  const html = render({
    ...alternateData, destinationId: "orb-backup", canMove: false, failure: ["Move permission changed."],
  });
  assert.match(html, /<code>192\.0\.2\.40<\/code>/);
  assert.match(html, /edge-proxy · relay/);
  assert.match(html, /edge-backup · bridge/);
  assert.match(html, /role="alert"[^>]*>Move permission changed/);
  assert.match(html, /<button(?=[^>]*type="submit")(?=[^>]*aria-disabled="true")/);
  assert.doesNotMatch(html, /web-1|scratch-2/);
});

test("N27 requires a different eligible Orb and a current ETag", () => {
  for (const props of [
    { destinationId: "" },
    { destinationId: "absent" },
    { destinationId: "orb-web", candidates: [referenceData.publicIp.currentOrb] },
    { destinationId: "orb-scratch", publicIp: { ...referenceData.publicIp, etag: "" } },
  ]) {
    const html = render({ ...referenceData, canMove: true, ...props });
    assert.match(html, /<button(?=[^>]*type="submit")(?=[^>]*aria-disabled="true")/);
    if (props.destinationId !== "orb-scratch") assert.doesNotMatch(html, /move-public-ip-preview/);
  }
});
