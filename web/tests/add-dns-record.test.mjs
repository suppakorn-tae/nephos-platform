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
      import { AddDnsRecord } from "./app/project/dns/add-dns-record";
      export { referenceDraft, alternateDraft, writeFailure } from "./tests/fixtures/add-dns-record";
      const unexpected = () => { throw new Error("N12 emitted a callback while rendering"); };
      export function render(draft, canAdd, failure, zoneName = "train-net") {
        return renderToStaticMarkup(<AddDnsRecord scope={{ projectId: "project", vpcId: "vpc" }}
          zoneName={zoneName} draft={draft} canAdd={canAdd}
          failure={failure && { ...failure, onRetry: unexpected }}
          onDraftChange={unexpected} onCreate={unexpected} onCancel={unexpected} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, referenceDraft, alternateDraft, writeFailure } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

test("N12 renders the name suffix, unsupported type and contract TTL bounds", () => {
  const html = render(referenceDraft, true);
  assert.match(html, /Add DNS record<\/h2>.*In train-net\. Supported: A, AAAA, CNAME, TXT, SRV\./);
  assert.match(html, /value="mail".*\.train-net<\/span>/);
  assert.match(html, /aria-invalid="true"[^>]*data-value="MX"/);
  assert.match(html, /MX and NS aren’t supported/);
  assert.match(html, /value="10\.20\.1\.30"/);
  assert.match(html, /min="1" max="86400" step="1"[^>]*value="300"/);
  assert.match(html, /<button(?=[^>]*type="submit")[^>]*aria-disabled="true"/);
});

test("N12 retains a rejected draft and disables create and retry when permission is lost", () => {
  const rejected = render(alternateDraft, true, writeFailure, "edge-net");
  assert.match(rejected, /role="alert".*temporarily unavailable.*dns-create-test.*>Retry</);
  assert.match(rejected, /data-value="AAAA".*value="2001:db8::8".*value="900"/);
  assert.match(rejected, /<button(?=[^>]*type="submit")(?![^>]*aria-disabled)[^>]*>/);
  assert.doesNotMatch(rejected, /train-net|aren’t supported/);

  const denied = render(alternateDraft, false, writeFailure, "edge-net");
  assert.match(denied, /don’t have permission/);
  assert.match(denied, /<button(?=[^>]*type="submit")[^>]*aria-disabled="true"/);
  assert.doesNotMatch(denied, />Retry</);
  assert.match(denied, />Cancel</);
});
