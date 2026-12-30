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
      import { DnsRecordsView } from "./app/project/dns/dns-records-view";
      export { reference, alternate } from "./tests/fixtures/dns-records";
      const unexpected = () => { throw new Error("N11 emitted a callback while rendering"); };
      export function render(data, state, canAdd = true) {
        return renderToStaticMarkup(<DnsRecordsView projectName={data.projectName} vpcs={data.vpcs} query={data.query}
          pageSizes={[1, 25, 50]} canAdd={canAdd} onList={unexpected} onAction={unexpected}
          state={state ?? { kind: "ready", rows: data.rows, total: data.rows.length, page: { number: 1, offset: 0 } }} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, reference, alternate } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

test("N11 shows supplied DNS values and restricts automatic records to Copy", () => {
  const html = render(reference);
  assert.match(html, /Records <span>\(5\)<\/span>/);
  assert.match(html, /11\.1\.20\.10\.in-addr\.arpa.*>PTR<.*lb-1\.train-net.*>60<.*>Automatic</);
  assert.match(html, /aria-label="Copy lb-1\.train-net"/);
  assert.doesNotMatch(html, /aria-label="(?:Edit|Delete) (?:lb-1|11\.1\.20\.10)/);
  assert.match(html, /aria-label="Edit api\.train-net"/);
  assert.match(html, /aria-label="Delete api\.train-net"/);
  assert.match(html, /aria-label="Add record"|> Add record</);
});

test("N11 shows independent update and delete capabilities with alternate data", () => {
  const html = render(alternate, undefined, false);
  assert.match(html, /proxy\.edge-net.*>AAAA<.*2001:db8::5.*>900<.*>Jo</);
  assert.match(html, /aria-label="Delete proxy\.edge-net"/);
  assert.match(html, /aria-label="Edit owner\.edge-net"/);
  assert.doesNotMatch(html, /Edit proxy\.edge-net|Delete owner\.edge-net|Add record|train-net/);
  assert.match(html, />Manual</);
});

test("N11 renders pending, empty, and failed reads with scoped retry", () => {
  assert.match(render(reference, { kind: "loading" }), /aria-busy="true".*Loading DNS records/);
  assert.match(render({ ...reference, rows: [] }), /No DNS records/);
  const failed = render(reference, { kind: "error", instruction: "Try again.", requestId: "dns-request" });
  assert.match(failed, /role="alert".*Try again\..*dns-request/);
  assert.match(failed, />Retry</);
  assert.doesNotMatch(failed, /aria-label="(?:Edit|Delete) /);
});
