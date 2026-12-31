// Checks which listOrbs responses can render the first-Orb state.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import { build } from "esbuild";

test("T8 renders a confirmed empty collection and only offers the permitted first action", async () => {
  const { outputFiles } = await build({
    stdin: {
      contents: `
        import { renderToString } from "react-dom/server";
        import { OrbsListFrame } from "./app/project/orbs/orbs-list";
        export function render(projectName, request, page, canCreate) {
          const onAction = () => { throw new Error("render invoked a callback"); };
          return renderToString(<OrbsListFrame projectName={projectName} request={request}
            rowSlots={6} state={{ kind: "ready", page, renderCells: onAction }}
            onFilter={onAction} onBackToProject={onAction} onReadGuide={onAction}
            onCreateOrb={canCreate ? onAction : undefined} />);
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
  const request = { project: "primary" };
  const empty = { items: [], total_size: 0, next_page_token: null };
  const member = render("scratch", { ...request, order_by: "name", state: [], label: [] }, empty, true);
  const viewer = render("Research recovery", { project: "alternate" }, empty, false);

  assert.match(member, /class="read-state-title">No Orbs in scratch yet/);
  assert.match(member, /data-variant="primary"[^>]*>.*Create Orb/);
  assert.equal((member.match(/Create Orb/g) ?? []).length, 1);
  assert.match(viewer, /class="read-state-title">No Orbs in Research recovery yet/);
  assert.doesNotMatch(viewer, /Create Orb|scratch/);
  for (const markup of [member, viewer]) {
    assert.match(markup, /Read the guide/);
    assert.match(markup, /role="status">An Orb is a virtual machine/);
    assert.doesNotMatch(markup, /role="table"|type="search"/);
  }

  for (const [query, page] of [
    [{ q: "missing" }, empty], [{ state: ["failed"] }, empty], [{ node: "node" }, empty],
    [{ label: ["env=dev"] }, empty], [{ page_token: "cursor" }, empty],
    [{}, { ...empty, total_size: 2 }], [{}, { ...empty, next_page_token: "cursor" }],
  ]) {
    const markup = render("scratch", { ...request, ...query }, page, true);
    assert.doesNotMatch(markup, /No Orbs in scratch yet/);
    assert.match(markup, /role="table"/);
  }
});
