// G3 directory and G9 picker data shared by the local preview and browser tests.
export const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const account = { id: id(2), kind: "local", username: "tae", display_name: "Tae K" };
export const session = { account, is_admin: true, auth: "session", expires_at: "2099-01-01T00:00:00Z" };

const rows = [
  ["ml", "Model training", "10-02"],
  ["web", "Sites and APIs", "09-14"],
  ["lab", "Experiments", "09-01"],
  ["scratch", "Throwaway Orbs", "08-20"],
  ["scratch", "Team project", "08-05", "member", "Mai"],
  ["shared-dns", "Cluster services", "07-02", "viewer", "Pim"],
];

export function directory(params, scenario = "default") {
  const count = scenario === "empty" ? 0 : scenario === "paged" ? 56 : rows.length;
  const items = Array.from({ length: count }, (_, i) => {
    const [name, description, date, my_role = "owner", creator] = rows[i % rows.length];
    return {
      id: id(100 + i), name: i < rows.length ? name : `${name}-${i}`, description, my_role,
      created_at: `2026-${date}T00:00:00Z`,
      created_by: creator ? { id: id(creator === "Mai" ? 3 : 4), name: creator }
        : { id: account.id, name: account.display_name },
    };
  });
  const [key, direction] = (params.get("order_by") || "created_at desc").split(" ");
  const field = key === "name" ? "name" : "created_at";
  items.sort((a, b) => a[field].localeCompare(b[field]) * (direction === "asc" ? 1 : -1));
  const start = Number(params.get("page_token")) || 0;
  const end = start + (Number(params.get("page_size")) || 25);
  return { items: items.slice(start, end), total_size: count, next_page_token: end < count ? String(end) : undefined };
}
