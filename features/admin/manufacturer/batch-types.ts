export type Product = {
  sku: string;
  slug: string;
  brand: string;
  category: string;
  name: string;
  image: string;
  format: string;
  attributes: Record<string, string>;
};
export type Change = {
  type: "photo" | "brand" | "spec";
  key: string;
  value: string;
  source: string;
};
export type Row = Product & {
  id?: string;
  stamp?: string;
  manual: boolean;
  changes: Change[];
  issues: string[];
  kind: string;
  url: string;
  sample: string;
};
export function fill(row: Row): Product {
  const { sku, name, slug, category, brand, image, format } = row;
  const product = {
    sku,
    name,
    slug,
    category,
    brand,
    image,
    format,
    attributes: { ...row.attributes },
  };
  if (!row.manual && !row.issues.length)
    for (const { type, key, value } of row.changes) {
      if (type === "spec") {
        if (!product.attributes[key]?.trim()) product.attributes[key] = value;
      } else {
        const target = type === "photo" ? "image" : "brand";
        if (!product[target].trim()) product[target] = value;
      }
    }
  return product;
}

export type HistoryEntry = {
  key: string;
  at: string;
  count: number;
  fields: number;
  undone: boolean;
  skus: string[];
};
export type Command =
  | { undo: string }
  | { items: { id: string; stamp: string }[]; field: string };
export type Commit = (command: Command) => Promise<{ error?: string }>;
