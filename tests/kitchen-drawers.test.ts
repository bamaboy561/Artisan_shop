import assert from "node:assert/strict";
import test from "node:test";
import { kitchenFittings } from "../features/constructor/assembly";
import { matchFittings } from "../features/constructor/assembly-panel";
import { buildKitchenModel } from "../features/constructor/kitchen-model";
import {
  buildKitchen,
  KITCHEN_DEFAULTS,
  type KitchenSpec,
  type DrawerOptions,
} from "../features/services/kitchen-builder";
import { parseProjectPayload } from "../features/constructor/project-data";

function kitchen(options: DrawerOptions = {}): KitchenSpec {
  return {
    ...KITCHEN_DEFAULTS,
    walls: [
      {
        length: 1200,
        base: [
          { type: "hob", width: 600, ...options },
          { type: "drawers", width: 600 },
        ],
        top: [],
      },
    ],
  };
}
function match(options: DrawerOptions, names: string[], brand = "") {
  const lines = kitchenFittings(buildKitchen(kitchen(options), 16), 16, "Н1");
  return matchFittings(
    lines,
    names.map((name) => ({
      slug: name,
      name,
      price: 100,
      brand: name.startsWith("Wing") ? "Hettich" : null,
      imageUrl: null,
      category: "Направляющие шариковые 550 мм, конфирмат",
    })),
    brand,
  );
}

test("No WingLine, mounting plates, wrong screw sizes, or unmatched handles in the cart", () => {
  const wrong = [
    "WingLine L, Комплект фурнитуры heavy, направляющие шариковые 550 мм",
    "Монтажная планка для Sensys с евровинтами 7×50",
    "Конфирмат 7×70",
    "Направляющие шариковые 500 мм",
    "Направляющие шариковые",
    "Ручка COSTA AKS:064MM",
    "Саморез 4×35",
  ];
  assert.equal(match({}, wrong, "Hettich").total, 0);
  const right = [
    "Направляющие шариковые 550 мм",
    "Евровинт 7х50 мм",
    "Ручка 128 мм",
  ];
  const result = match({}, wrong.concat(right), "Hettich");
  assert.deepEqual(
    result.matched.flatMap((m) => (m.product ? [m.product.name] : [])).sort(),
    right.sort(),
  );
  assert.equal(result.total, (32 + 3 + 3) * 100);
});
test("Drawer settings change only one block, including 3D geometry, parts, and saved projects", () => {
  const spec = kitchen({
    drawers: 4,
    drawerSystem: "hettich-actro-you",
    slideLength: 450,
    boxHeight: 120,
  });
  const data = parseProjectPayload(
    JSON.parse(
      JSON.stringify({ product: "kitchen", spec, bodyId: "", facadeId: "" }),
    ),
  );
  assert.ok(data?.product === "kitchen");
  const result = buildKitchen(data.spec, 16);
  assert.deepEqual(result.problems, []);
  const [hob, next] = result.modules;
  const box = hob.result!.drawers!;
  assert.deepEqual(
    [
      box.count,
      box.frontWidth,
      box.frontHeight,
      box.boxWidth,
      box.boxLength,
      box.boxHeight,
    ],
    [4, 594, 177, 558, 440, 120],
  );
  assert.deepEqual(box.bottoms, []);
  assert.equal(next.result!.drawers!.slide, 550);
  const model = buildKitchenModel(spec, 16, result, {
    doorOpen: 0,
    bodyMaterial: "Дуб",
    facadeMaterial: "Белый",
  });
  assert.equal(
    model.filter((b) => b.runner?.recess === 13 && b.runner.length === 450)
      .length,
    8,
  );
  const lines = kitchenFittings(result, 16);
  assert.deepEqual(
    lines.filter((l) => l.key === "slide").map((l) => [l.slideLength, l.count]),
    [
      [450, 4],
      [550, 3],
    ],
  );
  assert.equal(lines.find((l) => l.key === "slideRight")?.count, 4);
  assert.equal(
    kitchenFittings(result, 16, "Н2").some((l) => l.key === "slideRight"),
    false,
  );
});
test("Two lengths of the same system keep distinct quantities and recalculate on layout changes", () => {
  const spec = kitchen({ slideLength: 400, drawers: 2 });
  assert.deepEqual(
    kitchenFittings(buildKitchen(spec, 16), 16)
      .filter((l) => l.key === "slide")
      .map((l) => [l.slideLength, l.count]),
    [
      [400, 2],
      [550, 3],
    ],
  );
  const invalid = buildKitchen({ ...spec, baseDepth: 380 }, 16);
  assert.match(
    invalid.problems.join(" "),
    /Н1: Направляющая 400 мм не подходит/,
  );
  assert.ok(!kitchenFittings(invalid, 16, "Н1").some((l) => l.key === "slide"));
  assert.ok(
    buildKitchen(kitchen({ boxHeight: 250 }), 16).problems.some((p) =>
      p.includes("Высота короба"),
    ),
  );
});
test("Right runner cannot be inferred from the word направляющие", () => {
  const names = [
    "Направляющие Actro YOU L 450 мм левый",
    "Направляющие Actro YOU L 500 мм правый",
  ];
  const choice = {
    drawerSystem: "hettich-actro-you" as const,
    slideLength: 450,
  };
  const result = match(choice, names);
  assert.equal(
    result.matched.find((m) => m.line.key === "slideRight")?.product,
    null,
  );
  assert.equal(
    result.matched.find((m) => m.line.key === "slide")?.product?.name,
    names[0],
  );
});
test("SMART full extension never selects the partial extension variant", () => {
  const names = [
    "МЕБЕЛЬНАЯ НАПРАВЛЯЮЩАЯ SMART НЕПОЛНОГО ВЫДВИЖЕНИЯ 550 MM",
    "МЕБЕЛЬНАЯ НАПРАВЛЯЮЩАЯ SMART ПОЛНОГО ВЫДВИЖЕНИЯ 550 MM",
  ];
  const result = match({ drawerSystem: "samet-smart" }, names);
  assert.equal(
    result.matched.find((m) => m.line.key === "slide")?.product?.name,
    names[1],
  );
});
