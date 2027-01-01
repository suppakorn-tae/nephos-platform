// Verifies S29 renders owner-supplied operation states without emitting actions.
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
      import { RollbackProgress } from "./app/project/volumes/rollback-progress";
      const inert = () => { throw new Error("Rendering S29 must not emit an action"); };
      export function render(operation) {
        const state = operation ? { operation, onViewOperation: inert } : {};
        return renderToStaticMarkup(<RollbackProgress state={state} returnFocus={{ current: null }} onClose={inert} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`);

const queued = {
  id: "0193e0a4-955c-79e5-9dd3-b08d6fe88d03",
  target: { type: "volume", id: "volume-a", name: "orbit-data" },
  state: "queued",
  steps: [],
};

test("S29 leaves queued progress unknown until steps are observed", () => {
  const markup = render(queued);
  assert.match(markup, /Rollback progress.*Restore orbit-data.*Queued.*Unknown/);
  assert.ok(markup.includes(queued.id));
  assert.match(markup, /No operation steps have been recorded.*You can close this panel.*View operation/);
});

test("S29 keeps the failure visible and displays a request ID only if supplied", () => {
  const failed = {
    ...queued, state: "failed", steps: [{ seq: 1, name: "Check target", state: "failed", error: "Disk state unknown" }],
    error: { detail: "Could not confirm disk state." },
  };
  const markup = render(failed);
  assert.match(markup, /aria-current="step".*Check target.*Disk state unknown.*Rollback failed.*Could not confirm disk state/);
  assert.doesNotMatch(markup, /Request ID|You can close this panel/);
  assert.match(render({ ...failed, error: { ...failed.error, request_id: "req-s29" } }), /Request ID <code>req-s29<\/code>/);
});

test("S29 withholds details and disables View operation without read access", () => {
  const markup = render();
  assert.match(markup, /You don’t have access to this operation/);
  assert.match(markup, /<button\b[^>]*aria-disabled="true"[^>]*><span class="button-label">View operation/);
  assert.doesNotMatch(markup, /Operation ID|orbit-data/);
});
