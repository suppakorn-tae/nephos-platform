import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import { build } from "esbuild";

test("T9 requires an applied listOrbs criterion and a zero-row response", async () => {
  const { outputFiles } = await build({
    stdin: {
      contents: `
        import { renderToString } from "react-dom/server";
        import { OrbsListFrame } from "./app/project/orbs/orbs-list";
        export function render(request, page) {
          const unexpected = () => { throw new Error("render invoked an action"); };
          return renderToString(<OrbsListFrame projectName="Studio" request={request} rowSlots={2}
            onFilter={unexpected} onBackToProject={unexpected}
            state={{ kind: "ready", page, renderCells: () => ({ name: "Available Orb" }) }} />);
        }
      `,
      resolveDir: import.meta.dirname + "/..",
      loader: "tsx",
    },
    bundle: true, platform: "node", format: "esm", jsx: "automatic", loader: { ".css": "empty" }, write: false,
    banner: { js: `import { createRequire } from "node:module";
      const require = createRequire(${JSON.stringify(import.meta.url)});` },
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const { render } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);
  const scope = { project: "studio", page_size: 12, order_by: "name" };
  const empty = { items: [], total_size: 0, next_page_token: null };
  for (const [criteria, visible] of [
    [{ q: "blue widget", state: ["stopped"] }, /Nothing named “blue widget” has the status Stopped/],
    [{ q: "blue widget" }, /value="blue widget"/],
    [{ state: ["failed", "running"] }, /Status: Failed, Running/],
    [{ node: "node-id" }, /Node: node-id/],
    [{ label: ["env:dev"] }, /Labels: env:dev/],
    [{ page_token: "cursor" }, /Clear the applied filters to see the Orbs in this project/],
  ]) {
    const markup = render({ ...scope, ...criteria }, empty);
    assert.match(markup, /class="read-state-title">No Orbs match these filters/);
    assert.match(markup, visible);
    assert.match(markup, /class="read-state"[\s\S]*>Clear filters</);
    assert.match(markup, /role="table"/);
    assert.doesNotMatch(markup, /No Orbs in Studio yet|Read the guide/);
  }

  assert.match(render({ ...scope, q: "blue widget" }, { ...empty, total_size: 5 }), /No Orbs match these filters/);
  const first = render({ ...scope, state: [], label: [] }, empty);
  assert.match(first, /No Orbs in Studio yet/);
  assert.doesNotMatch(first, /Clear filters/);
  const matches = render({ ...scope, q: "available" }, { ...empty, items: [{ id: "match" }], total_size: 1 });
  assert.match(matches, /Available Orb/);
  assert.doesNotMatch(matches, /No Orbs match these filters|Clear filters/);
});
