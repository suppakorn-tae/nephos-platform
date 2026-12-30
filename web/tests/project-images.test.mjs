// Verifies C32 renders current input values and permissions without invoking owner callbacks.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { build } from "esbuild";

test("U15-C32 renders the image catalog, selected identity and safe read states", async () => {
  const { outputFiles } = await build({
    stdin: {
      contents: `
        import { renderToStaticMarkup } from "react-dom/server";
        import { ProjectImagesView } from "../app/project/images/images-view";
        export const render = props => renderToStaticMarkup(<ProjectImagesView {...props} />);
      `,
      resolveDir: fileURLToPath(new URL(".", import.meta.url)), loader: "tsx",
    },
    bundle: true, jsx: "automatic", platform: "node", format: "cjs", write: false,
    loader: { ".css": "empty" },
  });
  const module = { exports: {} };
  new Function("module", "exports", "require", outputFiles[0].text)(module, module.exports, createRequire(import.meta.url));
  const { render } = module.exports;
  const action = () => assert.fail("render invoked an owner callback");
  const scope = { projectId: "project-edge", tab: "images" };
  const ready = {
    kind: "ready", total: 2, filter: "", sort: "ascending",
    visibleColumns: ["version", "defaultUser", "cachedOn", "orbCount"],
    page: { number: 1, first: 1, last: 2, size: 10, sizes: [10, 25] },
    rows: [
      { id: "first-release", name: "edge-1", family: "Edge", version: "1", default_user: "operator",
        cached_on: [{ id: "node-a", name: "relay-a" }], orbCount: 0 },
      { id: "second-release", name: "edge-2", family: "Edge", version: "2", default_user: null },
    ],
    onRefresh: action, onSelectImage: action, onSort: action, onFilter: action, onColumnChange: action, onPageSize: action,
  };
  const props = { scope, projectName: "Edge services", selectedImageId: "second-release", onBackToOrbs: action };
  const markup = render({ ...props, state: ready });
  assert.match(markup, /Orbs in Edge services/);
  assert.match(markup, /<code>operator<\/code>.*relay-a.*class="c32-count">0/s);
  assert.match(markup, /data-selected="true".*aria-current="true" aria-description="2"/s);
  assert.match(markup, /class="c32-count">—/);
  assert.match(markup, /aria-sort="ascending"/);
  assert.match(markup, /1–2 of 2/);
  assert.match(markup, /data-slot="select-trigger"[^>]*data-value="10"/);

  const limited = render({ ...props, projectName: "Other project", state: {
    ...ready, rows: [{ id: "custom", name: "Internal rescue" }], total: 1, onRefresh: undefined, onSelectImage: undefined,
  } });
  assert.match(limited, /Orbs in Other project/);
  assert.match(limited, /Refresh images"[^>]*aria-disabled="true"/);
  assert.match(limited, /Internal rescue<\/span>/);
  assert.doesNotMatch(limited, /relay-a|data-selected|aria-current="true"/);

  const empty = render({ ...props, state: { ...ready, rows: [], total: 0 } });
  assert.match(empty, /No images available/);
  assert.match(empty, /0 of 0/);
  assert.match(render({ ...props, state: { kind: "loading" } }), /Loading images…/);
  const failed = render({ ...props, state: { kind: "error", instruction: "Try again.", requestId: "read-42", onRetry: action } });
  assert.match(failed, /Couldn’t load images.*read-42.*Retry/s);
  const denied = render({ ...props, state: { kind: "denied", instruction: "Ask a project owner." } });
  assert.match(denied, /Ask a project owner.*Back to Orbs/s);
  assert.doesNotMatch(denied, /<table|Refresh images/);
});
