// Checks U22-N26 rendering from typed owner data without invoking callbacks.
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
      import { AllocatePublicIp } from "./app/project/public-ips/allocate-public-ip";
      export { referenceData, alternateData } from "./tests/fixtures/allocate-public-ip";
      const unexpected = () => { throw new Error("N26 emitted a callback during render"); };
      export function render(props) {
        return renderToStaticMarkup(<AllocatePublicIp {...props}
          onDraftChange={unexpected} onSubmit={unexpected} onCancel={unexpected} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, referenceData, alternateData } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

test("U22-N26 renders the selected pool and unassigned draft with labeled controls and exits", () => {
  const html = render({ ...referenceData, canAllocate: true });
  assert.match(html, /^<dialog\b[^>]*aria-labelledby=/);
  assert.match(html, />Allocate pseudo public IP<\/h2>/);
  assert.match(html, />Pool<\/label>/);
  assert.match(html, /value="home" selected="">home-lan/);
  assert.match(html, />Attach to<\/label>/);
  assert.match(html, /value="" selected="">Leave unassigned/);
  assert.match(html, /<dt>Project<\/dt><dd>ml<\/dd>/);
  assert.match(html, /counts against the project quota/);
  assert.match(html, /aria-label="Close allocation"/);
  assert.match(html, /type="button"[^>]*><span[^>]*>Cancel/);
  assert.match(html, /type="submit"[^>]*><span[^>]*>Allocate/);
  assert.doesNotMatch(html, /role="alert"|aria-disabled="true"/);
});

test("U22-N26 renders the owner's changed choices, denial and preserved draft", () => {
  const html = render({
    ...alternateData, canAllocate: false, failure: ["Allocation permission changed."],
  });
  assert.match(html, /<dt>Project<\/dt><dd>edge-cache<\/dd>/);
  assert.match(html, /value="edge" selected="">edge-lan/);
  assert.match(html, /value="proxy" selected="">edge-proxy/);
  assert.match(html, /role="alert"[^>]*>Allocation permission changed/);
  assert.match(html, /<button(?=[^>]*type="submit")(?=[^>]*aria-disabled="true")/);
  assert.doesNotMatch(html, /home-lan|dev-1/);
});
