// Exercises the A14 Projects screen rendering with typed fixtures and inert callbacks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";
import swc from "next/dist/build/swc/index.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Node loads the data modules directly. Compile JSX for screen tests using the web toolchain.
await swc.loadBindings();
const jsx = registerHooks({
  // The shell reuses ProjectScope, which reads Next router state; the markup test stubs it.
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/navigation") return { url: "stub:next-navigation", shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "stub:next-navigation") {
      return { format: "module", source: "export function useSearchParams() { return new URLSearchParams(); }\nexport function usePathname() { return \"/admin/projects/\"; }\n", shortCircuit: true };
    }
    // The screen imports its stylesheet; the markup test only needs the module graph.
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(new URL(url), "utf8"), {
      jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
const { ProjectsAdminView } = await import("../app/admin/projects/projects-view.tsx");
jsx.deregister();

function project(id, name, overrides = {}) {
  return {
    id,
    name,
    created_at: "2026-10-02T09:00:00Z",
    created_by: { id: "0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b01", name: "Tae" },
    caps: { millivcpu: 32000, ram_mib: 65536, disk_gib: null, public_ip: null },
    uses_defaults: false,
    ...overrides,
  };
}

const page = {
  items: [
    project("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b11", "ml"),
    project("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b12", "web", {
      caps: { millivcpu: null, ram_mib: null, disk_gib: null, public_ip: null }, uses_defaults: true,
    }),
    project("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b13", "lab", {
      created_by: null,
      caps: { millivcpu: 12000, ram_mib: null, disk_gib: null, public_ip: null }, uses_defaults: false,
    }),
  ],
  total_size: 3,
};
const settings = { projects: { allow_project_creation: true, default_max_projects: 5 }, etag: "settings-1" };
const quotaDefaults = { millivcpu: 16000, ram_mib: 32768, disk_gib: null, public_ip: 5, etag: "quotas-1" };
const navigation = { filter: "", number: 1, pageSize: 25, sort: "name-asc" };
const inert = () => assert.fail("Rendering A14 must not perform an action");

function render(props = {}) {
  return renderToStaticMarkup(createElement(ProjectsAdminView, {
    page, navigation, settings, quotaDefaults, isAdmin: true, loading: false,
    onSave: inert, onFilter: inert, onSortChange: inert, onPageSize: inert,
    onRefresh: inert, onPreviousPage: inert, onNextPage: inert, onDismissReview: inert,
    ...props,
  }));
}

test("the screen renders settings, quota defaults and scoped rows from its inputs", () => {
  const markup = render();
  assert.match(markup, /<h1>Projects<\/h1>/);
  assert.match(markup, /Every project in homelab, who can create them, and the default caps\./);
  assert.match(markup, /class="dashboard-button" data-variant="primary"><span class="button-label">Save<\/span>/);
  // The creation-policy selection follows the owner's settings.
  assert.match(markup, /<button[^>]*role="radio"[^>]*aria-checked="true"[^>]*id="projects-creation-anyone"/);
  assert.ok(!/<button[^>]*role="radio"[^>]*aria-checked="true"[^>]*id="projects-creation-admins"/.test(markup));
  assert.match(markup, /value="5"/);
  assert.match(markup, /Counts projects the user created\. Empty: no limit\./);
  // Quota defaults arrive in contract units; the draft shows display units.
  assert.match(markup, /<input[^>]*id="projects-quota-millivcpu"[^>]*value="16"/);
  assert.match(markup, /<input[^>]*id="projects-quota-ram_mib"[^>]*value="32"/);
  assert.match(markup, /<input[^>]*id="projects-quota-disk_gib"[^>]*value=""/);
  assert.match(markup, /<input[^>]*id="projects-quota-public_ip"[^>]*value="5"/);
  assert.match(markup, /Empty: no cap\. 0: none\./);
  // Scoped rows carry caps text, creator identity and an unavailable member count.
  assert.match(markup, /<h2[^>]*>Projects<span[^>]*> \(3\)<\/span>/);
  assert.match(markup, /vCPU 32, RAM 64 GiB/);
  assert.match(markup, /Defaults/);
  assert.match(markup, /vCPU 12/);
  assert.match(markup, /placeholder="Filter projects"/);
  assert.match(markup, /1–3 of 3/);
});

test("the admins-only policy and null caps render their unavailable states", () => {
  const markup = render({
    page: {
      items: [project("0193e0a4-7c1e-7b2a-9f61-3c2d8e4a1b14", "scratch", {
        caps: { millivcpu: null, ram_mib: null, disk_gib: null, public_ip: null }, uses_defaults: false,
      })],
      total_size: 1,
    },
    settings: { projects: { allow_project_creation: false, default_max_projects: null } },
    quotaDefaults: { millivcpu: null, ram_mib: null, disk_gib: null, public_ip: null },
  });
  assert.match(markup, /<button[^>]*role="radio"[^>]*aria-checked="true"[^>]*id="projects-creation-admins"/);
  assert.ok(!/<button[^>]*role="radio"[^>]*aria-checked="true"[^>]*id="projects-creation-anyone"/.test(markup));
  assert.match(markup, /value=""/);
  assert.match(markup, /No caps/);
});

test("a non-admin loses the collection and every mutation control", () => {
  const markup = render({ isAdmin: false });
  assert.match(markup, /Only administrators can manage projects/);
  assert.ok(!markup.includes(">Save<"));
  assert.ok(!markup.includes("aria-label=\"Projects\""));
  assert.ok(!markup.includes(">ml<"));
});

test("empty and filtered-empty states stay distinct and offer the permitted action", () => {
  const empty = render({ page: { items: [], total_size: 0 } });
  assert.match(empty, /No projects yet/);
  const filtered = render({
    page: { items: [], total_size: 3 }, navigation: { ...navigation, filter: "zz" },
  });
  assert.match(filtered, /No projects match/);
  assert.match(filtered, /Clear filters/);
});

test("loading, failure, pending and review states stay visible", () => {
  const loading = render({ loading: true, settings: undefined, quotaDefaults: undefined });
  assert.match(loading, /Loading projects/);
  const failed = render({
    failure: { title: "Couldn’t load projects.", instruction: "Retry shortly.", requestId: "req-7" },
  });
  assert.match(failed, /Couldn’t load projects\./);
  assert.match(failed, /req-7/);
  assert.match(failed, /Retry/);
  const pending = render({ pending: { action: "settings" } });
  assert.match(pending, /Saving project settings/);
  const review = render({ reviewNotice: true });
  assert.match(review, /changed since you loaded this page/);
  const rejected = render({
    mutationFailure: { action: "quotas", messages: ["Nephos rejected the default quotas."], fields: { millivcpu: ["Use 0 or more."] } },
  });
  assert.match(rejected, /Nephos rejected the default quotas\./);
  assert.match(rejected, /Use 0 or more\./);
});
