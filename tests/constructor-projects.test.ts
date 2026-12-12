import assert from "node:assert/strict";
import test from "node:test";

import {
  cleanProjectName,
  CONSTRUCTOR_PROJECT_MAX_BYTES,
  parseProjectPayload,
} from "@/features/constructor/project-data";
import { CABINET_KINDS } from "@/features/services/cabinet-builder";
import { KITCHEN_DEFAULTS } from "@/features/services/kitchen-builder";

const wardrobe = {
  product: "wardrobe",
  spec: { kind: "wardrobe", ...CABINET_KINDS.wardrobe.defaults },
  bodyId: "body",
  facadeId: "facade",
};

test("проект шкафа и кухни читается, лишнее отбрасывается", () => {
  const parsed = parseProjectPayload({ ...wardrobe, extra: "x" });
  assert.ok(parsed);
  assert.deepEqual(Object.keys(parsed).sort(), [
    "bodyId",
    "facadeId",
    "product",
    "spec",
  ]);
  const kitchen = parseProjectPayload({
    product: "kitchen",
    spec: KITCHEN_DEFAULTS,
    bodyId: "a",
    facadeId: "a",
  });
  assert.equal(kitchen?.product, "kitchen");
});

test("чужое и испорченное не сохраняем", () => {
  assert.equal(parseProjectPayload(null), null);
  assert.equal(parseProjectPayload({ ...wardrobe, product: "sofa" }), null);
  assert.equal(
    parseProjectPayload({ ...wardrobe, spec: { kind: "wardrobe" } }),
    null,
  );
  assert.equal(
    parseProjectPayload({
      product: "kitchen",
      spec: {},
      bodyId: "a",
      facadeId: "a",
    }),
    null,
  );
  assert.equal(parseProjectPayload({ ...wardrobe, bodyId: 5 }), null);
  const huge = {
    ...wardrobe,
    spec: { ...wardrobe.spec, note: "x".repeat(CONSTRUCTOR_PROJECT_MAX_BYTES) },
  };
  assert.equal(parseProjectPayload(huge), null);
});

test("название проекта: пробелы, пустое и длина", () => {
  assert.equal(
    cleanProjectName("  Шкаф   в  прихожую ", "Шкаф"),
    "Шкаф в прихожую",
  );
  assert.equal(cleanProjectName("", "Кухня"), "Кухня");
  assert.equal(cleanProjectName(42, "Кухня"), "Кухня");
  assert.equal(cleanProjectName("я".repeat(300), "x").length, 120);
});
