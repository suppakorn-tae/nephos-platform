// Checks U21-N22 controlled fields, rejection and unavailable VPCs during rendering.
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
      import { CreateSecurityGroup } from "./app/project/security-groups/create-security-group";
      export { referenceForm, alternateForm } from "./tests/fixtures/create-security-group";
      const unexpected = () => { throw new Error("N22 emitted a callback during render"); };
      export function render(props) {
        return renderToStaticMarkup(<CreateSecurityGroup {...props}
          onDraftChange={unexpected} onSubmit={unexpected} onCancel={unexpected} />);
      }
    `,
  },
  bundle: true, format: "esm", jsx: "automatic", write: false, loader: { ".css": "empty" },
});
const { render, referenceForm, alternateForm } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

test("U21-N22 renders the supplied name, VPC selection, description and exit controls", () => {
  const html = render(referenceForm);
  assert.match(html, /^<dialog[^>]+aria-labelledby=/);
  for (const value of ["Create security group", "Networking / Create group", "Name</label>", "VPC</label>",
    "Description</label>", "Close create security group", "Cancel</span>", "Create group</span>",
    "The group belongs to one VPC.", referenceForm.draft.name, referenceForm.draft.description]) {
    assert.ok(html.includes(value), value);
  }
  assert.match(html, /value="vpc-1" selected="">default<\/option>/);
  assert.doesNotMatch(html, /role="alert"/);
});

test("U21-N22 renders alternate data, preserves rejected values and disables submission without a VPC", () => {
  const message = "A group already uses that name.";
  const html = render({ ...alternateForm, failure: [message] });
  assert.ok(html.includes(alternateForm.draft.name));
  assert.ok(html.includes(alternateForm.draft.description));
  assert.match(html, /value="archive" selected="">archive<\/option>/);
  assert.match(html, /role="alert">A group already uses that name\./);
  assert.ok(!html.includes(referenceForm.draft.description));

  const unavailable = render({ ...alternateForm, vpcs: [], draft: { ...alternateForm.draft, name: "" } });
  assert.match(unavailable, /No VPCs available/);
  assert.match(unavailable, /A name will be assigned/);
  assert.match(unavailable, /<button disabled="" type="submit"/);
});
