import assert from "node:assert/strict";
import test from "node:test";

import { buildKitchenModel } from "../features/constructor/kitchen-model";
import { buildKitchen, KITCHEN_DEFAULTS } from "../features/services/kitchen-builder";

const spec = {
  ...KITCHEN_DEFAULTS,
  hardware: { drawers: "samet-smart" as const, hinges: "hettich-sensys" as const },
};
const result = buildKitchen(spec, 16);
const options = { doorOpen: 0, bodyMaterial: "Дуб", facadeMaterial: "Белый" };
const model = (frontOpen: Record<string, number> = {}) =>
  buildKitchenModel(spec, 16, result, { ...options, frontOpen });

test("кухня: фасады каждого блока открываются по отдельности, как у шкафа", () => {
  const closed = model();
  const keys = [...new Set(closed.map((b) => b.motionKey).filter(Boolean))];
  // Ключи разных блоков не совпадают: у каждого свой код в начале.
  const codes = new Set(keys.map((key) => key!.split("/")[0]));
  assert.ok(codes.size >= 5, `блоков с фасадами: ${codes.size}`);
  const door = keys.find((key) => key!.includes("/door/"))!;
  const dishwasher = keys.find((key) => key!.includes("/dishwasher/"))!;
  assert.ok(door && dishwasher);
  const moved = model({ [door]: 1, [dishwasher]: 1 });
  moved.forEach((box, i) => {
    if (box.motionKey === door || box.motionKey === dishwasher) {
      assert.notDeepEqual(box.matrix, closed[i].matrix);
    } else assert.deepEqual(box.matrix, closed[i].matrix);
  });
});

test("кухня: присадка, петли и направляющие видны в 3D «Внутри»", () => {
  const boxes = model();
  const holes = boxes.reduce((sum, b) => sum + (b.info?.drillHoles?.length ?? 0), 0);
  assert.ok(holes > 0);
  assert.ok(boxes.some((b) => b.hinge));
  assert.ok(boxes.some((b) => b.runner?.recess === 12));
});
