// The web CI job runs this guard on every dashboard PR.
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { controlCounts } from "../scripts/ui-controls.mjs";
import baseline from "./legacy-controls.json" with { type: "json" };

test("feature controls use the shared shadcn layer", () => {
  const violations = [];
  for (const file of globSync("{app,components,lib,data}/**/*.{tsx,jsx,ts,js,mjs}")) {
    if (file.startsWith("components/ui/")) continue;
    const counts = controlCounts(readFileSync(file, "utf8"), file);
    for (const [kind, count] of Object.entries(counts)) {
      const previous = baseline[file]?.[kind] ?? 0;
      if (count > previous) violations.push(`${file}: ${kind} (${previous} → ${count})`);
    }
  }
  assert.equal(violations.length, 0, "Use shared shadcn controls. See web/AGENTS.md.\n" + violations.join("\n"));
});

test("detect native elements, role substitutes, factories and primitive imports", () => {
  const sample = `import { Select } from "radix-ui";
    const view = <><Button /><input /><div role={"combobox"} /><div popover="auto" /></>;
    React.createElement("button"); // <select />
    const example = "<dialog />";`;
  assert.deepEqual(controlCounts(sample, "example.tsx"),
    { "radix-ui": 1, input: 1, "role:combobox": 1, popover: 1, button: 1 });
});
