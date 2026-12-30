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
      import { RemovalProgress } from "./app/admin/nodes/removal-progress";
      export { removalNode, runningOperation, failedOperation } from "./tests/fixtures/removal-operations";
      const unexpected = () => { throw new Error("A43 invoked an action during render"); };
      export function render(state, canViewOperation = true) {
        return renderToStaticMarkup(<RemovalProgress state={state} canViewOperation={canViewOperation}
          onClose={unexpected} onViewOperation={unexpected} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render, removalNode, runningOperation, failedOperation } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

test("A43 shows the operation ID and orders only the observed steps", () => {
  const html = render({ kind: "observed", operation: runningOperation });
  assert.match(html, /Remove willow/);
  assert.match(html, new RegExp(runningOperation.id));
  assert.match(html, /Steps completed<\/dt><dd>1 of 4/);
  assert.match(html, /Check quorum and membership.*Commit removal and revocation.*Update control roles.*Refresh node inventory/);
  assert.match(html, /data-state="running" aria-current="step"/);
  assert.match(html, />View operation</);
  assert.match(html, />Close</);
  assert.doesNotMatch(html, /aria-disabled/);
});

test("A43 pending shows unknown progress and disables viewing until there is an ID", () => {
  const pending = { kind: "pending", node: removalNode };
  const html = render(pending);
  assert.match(html, /Waiting for operation progress/);
  assert.match(html, /Steps completed<\/dt><dd>Unknown/);
  assert.match(html, /aria-disabled="true"[^>]*><span[^>]*>View operation/);
  assert.match(html, /^<dialog[^>]*data-state="open"/);
  assert.doesNotMatch(html.replace(/^<dialog[^>]*>/, ""), /data-state=|<form/);
  assert.doesNotMatch(render({ ...pending, operationId: runningOperation.id }), /aria-disabled/);
});

test("A43 follows changed targets, failure details and action permissions", () => {
  const state = { kind: "observed", operation: failedOperation };
  const html = render(state, false);
  assert.match(html, /Remove north-storage-recovery-17/);
  assert.match(html, /Steps completed<\/dt><dd>0 of 2/);
  assert.match(html, /Recheck voting members.*Refresh storage inventory/);
  assert.match(html, /role="alert".*Removal failed.*could not reach quorum/);
  assert.match(html, /Request ID <code>fixture-remove-quorum-17<\/code>/);
  assert.match(html, new RegExp(failedOperation.id));
  assert.match(html, /aria-disabled="true"[^>]*><span[^>]*>View operation/);
  assert.doesNotMatch(html, new RegExp(runningOperation.id));
  assert.doesNotMatch(render({ ...state, operation: { ...failedOperation, error: null } }), /Request ID/);
});
