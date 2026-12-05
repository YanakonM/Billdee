const lower = v => String(v ?? '').toLowerCase();

// Saved customers whose name, shop name or phone contains the query
// (case-insensitive), at most `limit` of them. Empty query → none.
export function matchCustomers(customers = [], query = '', limit = 10) {
  const q = lower(query).trim();
  if (!q) return [];
  return (Array.isArray(customers) ? customers : []).filter(c =>
    lower(c?.name).includes(q) || lower(c?.shopName).includes(q) || lower(c?.phone).includes(q),
  ).slice(0, limit);
}
