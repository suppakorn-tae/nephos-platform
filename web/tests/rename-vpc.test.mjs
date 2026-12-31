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
      import { RenameVpc } from "./app/project/vpcs/rename-vpc";
      export { alternate, reference } from "./tests/fixtures/rename-vpc";
      const unexpected = () => { throw new Error("N17 emitted a callback during render"); };
      export function render(props) {
        return renderToStaticMarkup(<RenameVpc {...props}
          onNameChange={unexpected} onSubmit={unexpected} onCancel={unexpected} />);
      }
    `,
  },
  bundle: true, format: "esm", jsx: "automatic", write: false, loader: { ".css": "empty" },
});
const { render, alternate, reference } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const input = { ...reference, canRename: true, draftName: "training" };
const submit = html => html.match(/<button[^>]*type="submit"[^>]*>/)?.[0];

test("N17 renders the supplied VPC, draft and scoped recovery", () => {
  const html = render({
    ...alternate, canRename: true, draftName: "edge-archive",
    failure: { kind: "review", instruction: "Check the current name.", requestId: "req-edge",
      actionLabel: "Retry", onRecover: assert.fail },
  });
  assert.match(html, /^<dialog[^>]+aria-labelledby=/);
  assert.match(html, /<dt>Current name<\/dt><dd>edge-cache<\/dd>/);
  assert.match(html, /<dt>Range<\/dt><dd><code>172\.22\.0\.0\/20<\/code>/);
  assert.match(html, /<input[^>]*value="edge-archive"/);
  assert.match(html, /Check the current name\./);
  assert.match(html, /Request ID <code>req-edge<\/code>/);
  assert.match(html, /Retry<\/span>/);
  assert.match(submit(html), /aria-disabled="true"/);
});

test("N17 gates save on a valid change, permission, ETag and request state", () => {
  assert.doesNotMatch(submit(render(input)), /aria-disabled/);
  assert.doesNotMatch(submit(render({ ...input, draftName: "🌐".repeat(63) })), /aria-disabled/);
  for (const override of [
    { draftName: reference.vpc.name }, { draftName: "" }, { draftName: " " }, { draftName: "🌐".repeat(64) },
    { canRename: false }, { etag: "" }, { pending: true },
  ]) {
    assert.match(submit(render({ ...input, ...override })), /aria-disabled="true"/);
  }
  assert.match(render({ ...input, canRename: false }), /<input[^>]*readOnly=""/);
  assert.match(submit(render({ ...input, pending: true })), /aria-busy="true"/);
});
