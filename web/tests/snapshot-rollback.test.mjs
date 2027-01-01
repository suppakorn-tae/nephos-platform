// Checks the U33-S7 render contract independently of browser focus and layout.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { build } from "esbuild";

const webDirectory = fileURLToPath(new URL("../", import.meta.url));
const { outputFiles } = await build({
  stdin: {
    loader: "tsx",
    resolveDir: webDirectory,
    contents: `
      import { renderToStaticMarkup } from "react-dom/server.edge";
      import { SnapshotRollback } from "./app/project/volumes/snapshot-rollback";
      export function render(props) {
        return renderToStaticMarkup(<SnapshotRollback {...props} />);
      }
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
  plugins: [{
    name: "render-alert-dialog-inline",
    setup(build) {
      // The real portal mounts only in a browser. Keep the real dialog and controls.
      build.onResolve({ filter: /^\.\.\/\.\.\/\.\.\/components\/ui\/alert-dialog$/ }, () => ({
        path: "alert-dialog", namespace: "inline-dialog",
      }));
      build.onLoad({ filter: /^alert-dialog$/, namespace: "inline-dialog" }, () => ({
        resolveDir: webDirectory,
        contents: `
          export * from "./components/ui/alert-dialog";
          export function Portal({ children }) { return children; }
        `,
      }));
    },
  }],
});
const { render } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

const onIntent = () => assert.fail("Rendering must leave actions to the user");
const props = {
  project: "project-training",
  snapshot: { id: "snapshot-1", name: "checkpoint", volume: { id: "disk-1", name: "archive" }, state: "ready" },
  takenLabel: "9 Dec, 03:00",
  impact: { newerSnapshots: "Two newer snapshots are affected." },
  etag: '"snapshot-1"',
  idempotencyKey: "intent-1",
  canRollback: true,
  returnFocus: { current: null },
  onCancel: onIntent,
  onRollback: onIntent,
};
const disabledRollback = /<button[^>]*aria-disabled="true"[^>]*><span[^>]*>Roll back<\/span>/;

test("renders the reviewed target and blocks rollback when the owner lacks a current review", () => {
  const ready = render(props);
  assert.match(ready, /Roll back archive\?/);
  assert.match(ready, /archive goes back to checkpoint \(9 Dec, 03:00\)/);
  assert.match(ready, /Two newer snapshots are affected/);
  assert.doesNotMatch(ready, disabledRollback);

  for (const change of [{ canRollback: false }, { impact: undefined }, { etag: 'W/"snapshot-1"' }, { idempotencyKey: "" }]) {
    assert.match(render({ ...props, ...change }), disabledRollback);
  }
});
