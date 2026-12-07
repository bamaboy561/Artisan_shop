import assert from "node:assert/strict";
import test from "node:test";

import { isEdgeBandProduct } from "../lib/calculator-edge-band";

test("isEdgeBandProduct: edge band is not a sheet material", () => {
  assert.ok(isEdgeBandProduct({ name: "Кромка ПВХ 22×0,4 Белый" }));
  assert.ok(isEdgeBandProduct({ name: "Белый", sku: "edge-22-04-white" }));
  assert.ok(
    isEdgeBandProduct({
      name: "Дуб сонома",
      category: { slug: "kromka", name: "Кромка" },
    }),
  );
  assert.equal(isEdgeBandProduct({ name: "ЛДСП 16 мм Белый" }), false);
  assert.equal(
    isEdgeBandProduct({
      name: "Egger Дуб Галифакс",
      sku: "H1180",
      category: { slug: "ldsp", name: "ЛДСП" },
    }),
    false,
  );
});
