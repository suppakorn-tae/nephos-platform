// Checks N23's controlled markup and submit availability without browser state.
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
      import { RenameSecurityGroup } from "./app/project/security-groups/rename-security-group";
      export { alternate, reference } from "./tests/fixtures/rename-security-group";
      const unexpected = () => { throw new Error("N23 emitted a callback during render"); };
      export function render(props) {
        return renderToStaticMarkup(<RenameSecurityGroup {...props}
          onNameChange={unexpected} onSubmit={unexpected} onCancel={unexpected} />);
      }
    `,
  },
  bundle: true, format: "esm", jsx: "automatic", write: false, loader: { ".css": "empty" },
});
const { render, alternate, reference } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const props = (scope, draftName) => ({ ...scope, projectId: scope.project.id, draftName, canRename: true });
const submit = html => html.match(/<button[^>]*type="submit"[^>]*>/)?.[0];

test("U21-N23 uses the supplied group and VPC and preserves the rejected draft", () => {
  const html = render({ ...props(alternate, "archive-sync"), failure: ["That name is already in use."] });
  assert.match(html, /^<dialog[^>]+aria-labelledby=/);
  assert.match(html, /<dt>Group<\/dt><dd>archive-ingress<\/dd>/);
  assert.match(html, /<dt>VPC<\/dt><dd>backup-net<\/dd>/);
  assert.match(html, /New name<\/label>/);
  assert.match(html, /<input[^>]*value="archive-sync"/);
  assert.match(html, /role="alert">That name is already in use\./);
  assert.match(html, /Existing assignments and rules stay with this group\./);
  for (const control of ["Close rename security group", "Cancel</span>", "Save name</span>"]) {
    assert.ok(html.includes(control), control);
  }
  assert.doesNotMatch(submit(html), /aria-disabled/);
});

test("U21-N23 enables only a changed name with current permission and an ETag", () => {
  const changed = props(reference, "web-services");
  for (const input of [
    props(reference, reference.group.name), props(reference, "  "), props(reference, "a".repeat(64)),
    { ...changed, canRename: false }, { ...changed, etag: "" }, { ...changed, pending: true },
  ]) {
    assert.match(submit(render(input)), /aria-disabled="true"/);
  }
  assert.match(render({ ...changed, canRename: false }), /<input[^>]*readOnly=""/);
  assert.match(submit(render({ ...changed, pending: true })), /aria-busy="true"/);
});
