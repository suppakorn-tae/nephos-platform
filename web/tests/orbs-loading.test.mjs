import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";
import { build } from "esbuild";

test("T7 uses the requested filter and row capacity and leaves actions to the owner", async () => {
  const { outputFiles } = await build({
    stdin: {
      contents: `
        import { renderToString } from "react-dom/server";
        import { OrbsListFrame } from "./app/project/orbs/orbs-list";
        export function loading(projectName, rowSlots, filter, canCreate) {
          const onAction = () => { throw new Error("render invoked a callback"); };
          return renderToString(<OrbsListFrame projectName={projectName} rowSlots={rowSlots}
            request={{ project: "test-project", q: filter }} state={{ kind: "loading" }}
            onFilter={onAction} onBackToProject={onAction} onCreateOrb={canCreate ? onAction : undefined} />);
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
  const { loading } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);
  const member = loading("Render farm", 6, "", true);
  const viewer = loading("Archive", 2, "gpu", false);
  for (const [markup, slots, name] of [[member, 6, "Render farm"], [viewer, 2, "Archive"]]) {
    assert.ok(markup.includes(name));
    assert.equal((markup.match(/class="orbs-list-placeholder" aria-hidden="true"/g) ?? []).length, slots * 8);
    assert.equal((markup.match(/role="status"/g) ?? []).length, 1);
    assert.match(markup, /aria-label="Orbs" aria-busy="true"/);
    assert.match(markup, /<tbody aria-hidden="true">/);
  }
  assert.doesNotMatch(member, /aria-disabled="true"/);
  assert.match(viewer, /aria-disabled="true"[^>]+aria-description="Requires a project member or owner\."/);
  assert.match(viewer, /value="gpu"/);
});
