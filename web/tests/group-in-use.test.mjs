import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { compileFunction } from "node:vm";
import { build } from "esbuild";

test("N25 renders the owner's conflict, attachments and permission without dispatching commands", async () => {
  const { outputFiles } = await build({
    stdin: {
      contents: `
        import { renderToStaticMarkup } from "react-dom/server";
        import { GroupInUse } from "./app/project/security-groups/group-in-use";
        export { alternateGroup, conflict, referenceGroup } from "./tests/fixtures/group-in-use";
        export const render = props => renderToStaticMarkup(<GroupInUse {...props} />);
      `,
      loader: "tsx", resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    },
    bundle: true, format: "cjs", platform: "node", jsx: "automatic", loader: { ".css": "empty" }, write: false,
  });
  const fixture = { exports: {} };
  compileFunction(outputFiles[0].text, ["module", "require"])(fixture, createRequire(import.meta.url));
  const { render, alternateGroup, conflict, referenceGroup } = fixture.exports;
  const never = () => assert.fail("Rendering must never send a command");

  const reference = render({ group: referenceGroup, problem: conflict, onClose: never, onBackToDetails: never });
  assert.match(reference, /Group in use/);
  assert.match(reference, /<dt>VPC<\/dt><dd>default<\/dd>/);
  assert.match(reference, /<dt>Attached to<\/dt><dd>web-1, dev-1<\/dd>/);
  assert.match(reference, /Remove the group from both Orbs before deleting it/);
  assert.deepEqual([...reference.matchAll(/<li><span>Attached Orb<\/span><strong>([^<]+)/g)].map(match => match[1]),
    ["web-1", "dev-1"]);
  assert.match(reference, /<button[^>]*><span class="button-label">Back to group details<\/span><\/button>/);
  assert.doesNotMatch(reference, /disabled|Request ID/);

  const denied = render({ group: alternateGroup, problem: { ...conflict, request_id: "request-9" }, onClose: never });
  assert.match(denied, /research-net/);
  assert.match(denied, /weather-collector-at-the-north-field-station/);
  assert.match(denied, /An attached Orb blocks deletion/);
  assert.match(denied, /Request ID <code>request-9<\/code>/);
  assert.match(denied, /<button[^>]*disabled[^>]*><span class="button-label">Back to group details<\/span><\/button>/);
  assert.doesNotMatch(denied, /web-1|dev-1/);

  const unavailable = render({ group: { ...alternateGroup, members: undefined }, problem: conflict, onClose: never });
  assert.match(unavailable, /<dt>Attached to<\/dt><dd>Unavailable<\/dd>/);
  assert.doesNotMatch(unavailable, /Security group attachments|weather-collector/);
});
