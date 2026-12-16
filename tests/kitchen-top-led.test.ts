import assert from "node:assert/strict";
import test from "node:test";

import {
  cabinetAssembly,
  cabinetFittings,
  kitchenFittings,
} from "../features/constructor/assembly";
import { buildKitchenModel } from "../features/constructor/kitchen-model";
import { TONE_LED } from "../features/constructor/cabinet-model";
import {
  buildKitchen,
  KITCHEN_DEFAULTS,
} from "../features/services/kitchen-builder";

test("кухня: паз под подсветку сразу во всех навесных, кроме шкафа над вытяжкой", () => {
  const plain = buildKitchen(KITCHEN_DEFAULTS, 16);
  const lit = buildKitchen({ ...KITCHEN_DEFAULTS, topLed: true }, 16);
  const bottoms = lit.modules.filter((m) => m.row === "top");
  assert.ok(bottoms.length >= 4);
  for (const item of bottoms) {
    const bottom = item.result?.parts.find((p) => p.title.endsWith(": дно"));
    assert.ok(bottom, item.code);
    const grooves = bottom!.milling?.grooves ?? [];
    if (item.type === "hood") assert.equal(grooves.length, 0, item.code);
    else {
      assert.equal(grooves.length, 1, item.code);
      assert.deepEqual(
        { side: grooves[0].side, indent: grooves[0].indent, width: grooves[0].width, depth: grooves[0].depth },
        { side: "top", indent: 30, width: 10, depth: 10 },
      );
    }
  }
  // Нижние тумбы не трогаем.
  for (const item of lit.modules.filter((m) => m.row !== "top")) {
    for (const part of item.result?.parts ?? [])
      assert.equal(part.milling?.grooves?.length ?? 0, 0, part.title);
  }
  // Профиль и лента попадают в фурнитуру только с подсветкой.
  const keys = (result: typeof lit) =>
    kitchenFittings(result, 16).map((line) => line.key);
  assert.ok(!keys(plain).includes("ledProfile"));
  assert.ok(keys(lit).includes("ledProfile"));
  assert.ok(keys(lit).includes("ledStrip"));
  // В 3D светится полоса под дном.
  const options = { doorOpen: 0, bodyMaterial: "Дуб", facadeMaterial: "Белый" };
  const glow = (spec: typeof KITCHEN_DEFAULTS, result: typeof lit) =>
    buildKitchenModel(spec, 16, result, options).filter((b) => b.tone === TONE_LED).length;
  assert.equal(glow(KITCHEN_DEFAULTS, plain), 0);
  assert.equal(glow({ ...KITCHEN_DEFAULTS, topLed: true }, lit), bottoms.length - 1);
});

test("навесной шкаф с подсветкой под дном: шаг сборки про дно, а не про боковины", () => {
  const top = buildKitchen({ ...KITCHEN_DEFAULTS, topLed: true }, 16).modules.find(
    (m) => m.row === "top" && m.type === "doors",
  )!;
  assert.equal(top.spec!.led, "bottom");
  const fittings = cabinetFittings(top.spec!, top.result!, 16);
  const step = cabinetAssembly(top.spec!, top.result!, fittings).find(
    (s) => s.title === "Поставьте подсветку",
  );
  assert.ok(step);
  assert.match(step!.text, /снизу дна/);
});
