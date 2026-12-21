import type { Product } from "./batch-types";
import { test } from "node:test";
import assert from "node:assert/strict";
import index from "./batch-index.json";
import { inspectProduct } from "./batch";
import { fill } from "./batch-types";
test("only fills empty fields once, never uses samples as product images", () => {
  for (const ref of index) {
    const { name, brand, category, slug, sku, format } = ref;
    const x: Product = {
      name,
      brand,
      category,
      slug,
      sku,
      format,
      image: ref.imageCheck,
      attributes: { Заметка: "сохранить" },
    };
    const row = inspectProduct(x),
      out = fill(row);
    assert.equal(out.attributes["Заметка"], "сохранить");
    assert.equal(inspectProduct(out).changes.length, 0, sku);
    if (row.issues.length) assert.deepEqual(out, x);
    if (row.sample) assert.equal(out.image, "");
    for (const c of row.changes)
      assert.equal(
        c.type === "spec"
          ? out.attributes[c.key]
          : c.type === "brand"
            ? out.brand
            : out.image,
        c.value,
      );
    assert.equal(inspectProduct({ ...x, name: "Иное" }).changes.length, 0);
    assert.equal(inspectProduct({ ...x, brand: "Albero" }).changes.length, 0);
    assert.equal(fill(inspectProduct({ ...x, image: "old" })).image, "old");
  }
});
test("existing dimensions with different spacing and conflicts", () => {
  const r = index.find(
    (r) => r.local["Толщина"] === "16 мм" && !r.issues.length,
  )!;
  const x = { ...r, image: r.imageCheck, attributes: { Толщина: "16мм" } };
  assert.equal(inspectProduct(x).issues.length, 0);
  assert.equal(
    inspectProduct({ ...x, attributes: { Толщина: "18мм" } }).changes.length,
    0,
  );
});
