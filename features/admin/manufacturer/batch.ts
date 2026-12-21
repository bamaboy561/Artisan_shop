import index from "./batch-index.json";
import type { Product, Row, Change } from "./batch-types";
const refs = new Map(index.map((r) => [r.sku, r]));
const normal = (v: string) =>
  v
    .trim()
    .toLowerCase()
    .replaceAll("ё", "е")
    .replace(/ по каталогу|,?\s*мм$| расстояние$/g, "")
    .replace(/\s+/g, " ")
    .replace(",", ".");
export function inspectProduct(x: Product): Row {
  const ref = refs.get(x.sku),
    manual = normal(x.brand) === "albero";
  const changes: Change[] = [],
    issues: string[] = [];
  const row = { ...x, manual, changes, issues, kind: "", url: "", sample: "" };
  if (manual) return row;
  if (!ref) return row;
  if (
    ref.slug !== x.slug ||
    ref.name !== x.name ||
    ref.category !== x.category ||
    (normal(x.brand) !== normal(ref.brand) &&
      (!ref.proposed || normal(ref.proposed) !== normal(x.brand)))
  ) {
    issues.push("Данные карточки изменились. Сверьте с источником повторно.");
    return row;
  }
  issues.push(...ref.issues);
  if (ref.imageCheck && ref.imageCheck !== x.image) return row;
  row.kind = ref.kind;
  row.url = ref.url;
  const known = new Map(
    Object.entries(x.attributes)
      .filter(([, v]) => v.trim())
      .map(([k, v]) => [normal(k), normal(v)]),
  );
  if (ref.proposed && !x.brand.trim()) {
    if (known.has("бренд") && known.get("бренд") !== normal(ref.proposed))
      issues.push("Другой бренд в характеристиках");
    else
      changes.push({
        type: "brand",
        key: "Бренд",
        value: ref.proposed,
        source: ref.kind,
      });
  }
  if (!x.image && ref.photo.startsWith("https://")) {
    if (ref.kind === "Артикул")
      changes.push({
        type: "photo",
        key: "Фото",
        value: ref.photo,
        source: ref.kind,
      });
    else row.sample = ref.photo;
  }
  function add(fields: Record<string, string | undefined>, source: string) {
    for (const [k, v] of Object.entries(fields)) {
      if (!v?.trim()) continue;
      const key = normal(k);
      if (known.has(key)) {
        if (known.get(key) !== normal(v))
          issues.push(
            k + " — расхождение с карточкой или другим источником (" + v + ")",
          );
        continue;
      }
      known.set(key, normal(v));
      changes.push({
        type: "spec",
        key: k === "Межосевое" ? "Межосевое расстояние" : k,
        value: v,
        source,
      });
    }
  }
  add(ref.specs, ref.kind);
  if ((x.format || "") === ref.format) add(ref.local, "Карточка");
  if (issues.length) {
    changes.length = 0;
    row.sample = "";
  }
  return row;
}
