// Кромка иногда лежит в категории плит (или названа «ЛДСП … кромка»):
// в выборе листового материала ей не место.
const EDGE_BAND_PATTERN = /кромк|\bedge\b|\bпвх\b|\babs\b|лента/i;

export function isEdgeBandProduct(row: {
  name: string;
  sku?: string | null;
  format?: string | null;
  category?: { slug: string; name: string } | null;
}) {
  return [row.name, row.sku, row.category?.name, row.category?.slug].some(
    (value) =>
      Boolean(value) &&
      (EDGE_BAND_PATTERN.test(value as string) ||
        /(^|[-_])(edge|kromka)/i.test(value as string)),
  );
}
