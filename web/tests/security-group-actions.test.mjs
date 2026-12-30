// Checks U21-N21 markup against the supplied scope, group data and permitted callbacks.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { compileFunction } from "node:vm";
import { build } from "esbuild";

test("U21-N21 renders group summaries and only permitted actions without invoking callbacks", async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import { renderToStaticMarkup } from "react-dom/server";
        import { SecurityGroupActions } from "./app/project/security-groups/security-group-actions";
        export { reference, alternate } from "./tests/fixtures/security-group-actions";
        export const render = props => renderToStaticMarkup(<SecurityGroupActions {...props} />);
      `,
      loader: "tsx",
      resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    },
    bundle: true, format: "cjs", platform: "node", jsx: "automatic", loader: { ".css": "empty" }, write: false,
  });
  const fixture = { exports: {} };
  compileFunction(bundle.outputFiles[0].text, ["module", "require"])(fixture, createRequire(import.meta.url));
  const { render, reference, alternate } = fixture.exports;
  const never = () => assert.fail("Rendering must never send a command");
  const groups = reference.groups.map(group => ({
    ...group, commands: { details: never, ...(group.name === "web" && { rename: never, addRule: never, reviewDelete: never }) },
  }));
  const full = render({ ...reference, groups, onCreate: never });
  for (const text of ["Create group", "Filter groups", "Choose columns", "Rename web", "Add rule to web",
    "More actions for web", "Delete group", "All open", "1–4 of 4", "web-1, dev-1"]) {
    assert.ok(full.includes(text), text);
  }
  assert.match(full, /data-column="inbound" data-label="Inbound rules">3</);
  assert.doesNotMatch(full, /Rename default|More actions for default/);

  const limited = render(alternate);
  for (const text of ["field-station", "research-net", "weather-orb", "Unavailable", "metrics", "1–2 of 2"]) {
    assert.ok(limited.includes(text), text);
  }
  assert.match(limited, /data-column="outbound" data-label="Outbound">1</);
  assert.doesNotMatch(limited, /Create group|More actions for|All open|web-1/);
  assert.match(render({ ...alternate, groups: [] }), /No security groups in this project/);
});
