// Checks the frame's route catalogue against the exported dashboard routes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";
import swc from "next/dist/build/swc/index.js";

await swc.loadBindings();
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/navigation") return nextResolve("next/navigation.js", context);
    try { return nextResolve(specifier, context); } catch (error) {
      if (specifier.startsWith(".") && !/\.(css|tsx|ts|js)$/.test(specifier)) {
        for (const suffix of [".tsx", ".ts"]) {
          try { return nextResolve(specifier + suffix, context); } catch { /* Try the next extension. */ }
        }
      }
      throw error;
    }
  },
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx") && !url.endsWith(".ts")) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
      jsc: { parser: { syntax: "typescript", tsx: url.endsWith(".tsx") }, transform: { react: { runtime: "automatic" } } },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { frameRailItems } = await import("../app/_chrome/app-frame.tsx");
hooks.deregister();

test("admin rail links the served administration routes and marks the current page", () => {
  const items = frameRailItems("/admin/users", "admin");
  assert.deepEqual(items.map(item => item.href).sort(), ["overview", "nodes", "pools", "settings", "placement", "sign-in", "users", "projects", "quota-defaults", "sizes", "images", "recipes", "devices", "network", "backups", "audit"].map(page => `/admin/${page}/`).sort());
  assert.deepEqual(items.filter(item => item.current).map(item => [item.label, item.current]), [["Users", "page"]]);
});

test("account rail contains only account routes and the projects directory", () => {
  const items = frameRailItems("/account/ssh-keys/", "account");
  assert.deepEqual(items.map(item => item.href), ["/account/profile/", "/account/ssh-keys/", "/projects/"]);
  assert.deepEqual(items.filter(item => item.current).map(item => item.label), ["SSH keys"]);
});
