// Validates the dashboard destination carried through G1 after session expiry.
const projectsPath = "/projects/";

export function signInDestination({ origin, search }: Pick<Location, "origin" | "search">) {
  const destination = new URLSearchParams(search).get("return_to");
  if (!destination) return projectsPath;
  const [path] = destination.split(/[?#]/, 1);
  // Static dashboard pages use root-relative slugs and carry resource IDs in the query.
  if (!/^\/(?:projects|(?:account|admin|project)\/[a-z0-9-]+)\/?$/.test(path)) return projectsPath;
  const url = new URL(destination, origin);
  if (url.origin !== origin || url.pathname !== path) return projectsPath;
  return url.pathname + url.search;
}
