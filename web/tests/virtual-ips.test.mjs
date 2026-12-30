// Checks the U23-N10 list, permissions and controlled draft without triggering actions on render.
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
      export { referenceData, alternateData } from "./tests/fixtures/virtual-ips";
      const unexpected = () => { throw new Error("N10 emitted an action while rendering"); };
      export function render({ virtualIps, canCreate, editor }) {
        return renderToStaticMarkup(<VirtualIpsView virtualIps={virtualIps} canCreate={canCreate} editor={editor}
          onOpenCreate={unexpected} onSubnetChange={unexpected} onDraftChange={unexpected}
          onCreate={unexpected} onUpdate={unexpected} onDelete={unexpected} onCancel={unexpected} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, referenceData, alternateData } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

test("U23-N10 renders address order, holders, statuses and permitted actions", () => {
  const html = render({ virtualIps: referenceData.virtualIps, canCreate: true, editor: null });
  assert.match(html, /Virtual IPs <span>\(2\)/);
  assert.match(html, /aria-sort="descending"/);
  assert.match(html, /10\.20\.1\.250[\s\S]*10\.20\.1\.249/);
  assert.match(html, /train-a.*lb-1, lb-2.*<strong>lb-1<\/strong>.*>Held<.*>nobody<.*>Unheld</);
  assert.match(html, /aria-label="Edit 10\.20\.1\.250"/);
  assert.match(html, /aria-label="Delete 10\.20\.1\.249"/);
  assert.match(html, />Create virtual IP</);
  assert.doesNotMatch(html, /<dialog/);

  const alternate = render({ virtualIps: alternateData.virtualIps, canCreate: false, editor: null });
  assert.match(alternate, /Virtual IPs <span>\(1\)/);
  assert.match(alternate, /edge-a.*proxy-west.*aria-label="Delete 172\.22\.2\.3"/);
  assert.doesNotMatch(alternate, /Create virtual IP|aria-label="Edit |train-a/);
});

test("U23-N10 renders an owner rejection with the current draft and exit controls", () => {
  const { virtualIps, draft, subnets, orbs } = alternateData;
  const editor = { draft, subnets, orbs, failure: ["This address is already assigned."] };
  const html = render({ virtualIps, canCreate: true, editor });
  assert.match(html, /<dialog.*aria-labelledby=.*aria-describedby=/);
  assert.match(html, /edge-a · 172\.22\.2\.0\/24/);
  assert.match(html, /value="172\.22\.2\.6"/);
  assert.match(html, /role="checkbox"[^>]*aria-checked="false"[^>]*>.*?<\/button>(?:<input[^>]*>)?proxy-west/);
  assert.match(html, /role="alert">This address is already assigned\./);
  assert.match(html, /aria-label="Close create virtual IP"/);
  assert.match(html, />Cancel<.*type="submit"/);
  assert.doesNotMatch(render({ virtualIps, canCreate: false, editor }), /<dialog/);
  assert.match(render({ virtualIps: [], canCreate: false, editor: null }), /No virtual IPs\./);
});
