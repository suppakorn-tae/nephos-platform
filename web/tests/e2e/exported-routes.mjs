// Lists the exported dashboard pages, excluding Next.js error documents.
import { readdir } from "node:fs/promises";
import { URL } from "node:url";

export async function exportedPageFiles() {
  const files = await readdir(new URL("../../out/", import.meta.url), { recursive: true });
  return files.filter(path => path.endsWith(".html")
    && !["404.html", "404/index.html", "_not-found/index.html"].includes(path)).sort();
}
