// Count control declarations in the syntax tree, ignoring comments, strings and type annotations.
import { parse } from "@babel/parser";

const tags = new Set(["button", "input", "select", "textarea", "dialog", "summary", "label"]);
const roles = new Set(["button", "switch", "combobox", "listbox", "menu", "dialog", "checkbox", "radio", "tab", "slider"]);

export function controlCounts(source, filename) {
  const tree = parse(source, { sourceType: "module", plugins: filename.endsWith(".ts") ? ["typescript"] : ["typescript", "jsx"] });
  const counts = {};
  function record(key) {
    counts[key] = (counts[key] ?? 0) + 1;
  }
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (node.type === "JSXOpeningElement") {
      const tag = node.name.name;
      if (tags.has(tag)) record(tag);
      if (typeof tag === "string" && /^[a-z]/.test(tag)) {
        for (const attribute of node.attributes) {
          if (attribute.name?.name === "popover") record("popover");
          const role = attribute.value?.expression?.value ?? attribute.value?.value;
          if (attribute.name?.name === "role" && roles.has(role)) record("role:" + role);
        }
      }
    }
    if (node.type === "CallExpression" && (node.callee.name ?? node.callee.property?.name) === "createElement") {
      const tag = node.arguments[0]?.value;
      if (tags.has(tag)) record(tag);
    }
    const specifier = node.source?.value ?? (node.type === "CallExpression" &&
      (node.callee.type === "Import" || node.callee.name === "require") && node.arguments[0]?.value);
    if (typeof specifier === "string" && /^(?:@radix-ui\/|radix-ui$|sonner$|cmdk$|@base-ui\/)/.test(specifier)) {
      record(specifier);
    }
    for (const child of Object.values(node)) visit(child);
  }
  visit(tree.program);
  return counts;
}
