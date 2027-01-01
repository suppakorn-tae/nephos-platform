// Checks O21's read-only render for built-in identity, permissions and pending state.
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
      import { BuiltInAlertActions } from "./app/project/monitoring/built-in-alert-actions";
      const unexpected = () => { throw new Error("O21 emitted a command during render"); };
      export const render = props => renderToStaticMarkup(<BuiltInAlertActions projectId="media" onCommand={unexpected} {...props} />);
    `,
  },
  bundle: true, jsx: "automatic", format: "esm", write: false, loader: { ".css": "empty" },
});
const { render } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);
const policy = { id: "pool", name: "Media pool full", built_in: "pool_block", enabled: false };
const allowedCommands = ["listIncidents", "updateAlertPolicy"];

test("O21 renders the permitted commands with a pending toggle on a disabled built-in", () => {
  const html = render({ policy, allowedCommands, togglePending: true });
  assert.match(html, /aria-label="Incidents for Media pool full"/);
  assert.match(html, /aria-label="Turn on Media pool full"[^>]*aria-busy="true" aria-disabled="true"/);
  assert.doesNotMatch(html, /Edit|Preview|Delete/);
});

test("O21 offers no commands on custom policies or when the owner denies access", () => {
  assert.equal(render({ policy: { ...policy, built_in: null }, allowedCommands }), "");
  assert.equal(render({ policy, allowedCommands: [] }), "");
});
