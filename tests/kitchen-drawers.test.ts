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

import {
  buildDrillingProgram,
  hardwareHoles,
  sanitizeHardware,
} from "../features/services/drilling-hardware";
import { runnerPlan } from "../features/services/runner-drilling";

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

test("Сверловка по модели и длине сохраняется при передаче в распил и XNC", () => {
  const check = (
    drawerSystem: NonNullable<DrawerOptions["drawerSystem"]>,
    slideLength: number,
    expected: number[],
    y: number,
  ) => {
    const spec = kitchen({
      drawerSystem,
      slideLength,
      runnerTools: {
        cabinet: { diameter: 2.5, depth: 11 },
        drawer: { diameter: 2, depth: 7 },
      },
    });
    const r = buildKitchen(spec, 16);
    assert.deepEqual(r.problems, []);
    for (const hand of ["левая", "правая"]) {
      const p = r.parts.find((p) => p.title.endsWith("Н1: боковина " + hand))!;
      const holes = hardwareHoles(
        sanitizeHardware(JSON.parse(JSON.stringify(p.hardware))),
        p.length,
        p.width,
        16,
      ).filter((h) => h.diameter === 2.5);
      assert.equal(holes.length, expected.length * 3);
      assert.deepEqual(
        holes.flatMap((h) =>
          h.kind === "face" && h.x === y ? [560 - h.y] : [],
        ),
        expected,
      );
      const xml = buildDrillingProgram(holes, p.length, p.width, 16);
      for (const d of expected)
        assert.ok(xml.includes(`<bf x="${y}" y="${d}" dp="11" name="Bore2.5"`));
    }
    const wall = r.parts.find((p) => p.title.endsWith("Н1: ящик стенка"))!;
    const xml = buildDrillingProgram(
      hardwareHoles(
        sanitizeHardware(wall.hardware),
        wall.length,
        wall.width,
        16,
      ),
      wall.length,
      wall.width,
      16,
    );
    const points =
      drawerSystem === "samet-smart"
        ? [36, 68]
        : drawerSystem === "hettich-actro-you"
          ? [9.5, 55.5]
          : [22, 39];
    for (const x of points)
      for (const xx of [x, wall.length - x])
        assert.ok(
          xml.includes(
            `<bb ver="2" x="${xx}" z="${drawerSystem === "samet-smart" ? 8 : 7.5}" dp="7"`,
          ),
        );
  };
  for (const n of [250, 300, 350, 400, 450, 500]) {
    const pair = n <= 300 ? [165, 197] : n <= 400 ? [229, 261] : [261, 293];
    check("hettich-quadro-v6-you", n, [37, 69, ...pair], 54);
    if (n >= 400) {
      check("hettich-quadro-25-you", n, [37, 69, ...pair], 54);
      check(
        "hettich-actro-you",
        n,
        [37, 69, ...pair, ...(n === 400 ? [] : [n === 450 ? 325 : 357])],
        54,
      );
    }
  }
  for (const n of [300, 350, 400, 450, 500, 550])
    check(
      "samet-smart",
      n,
      n === 300
        ? [37, 69, 165]
        : n <= 400
          ? [37, 69, 165, 261]
          : [37, 69, 165, 261, 293],
      57,
    );
});
test("SO-CLASS 46, обе боковины зеркальны и отверстия не попадают в окна шин", () => {
  for (const [slideLength, side, body] of [
    [350, [37, 133], [37, 165]],
    [400, [37, 133, 261], [37, 165]],
    [450, [37, 133, 229], [37, 165, 261]],
    [500, [37, 133, 229, 357], [37, 165, 261]],
  ] as const) {
    const r = buildKitchen(
      kitchen({ drawerSystem: "samet-so-class", slideLength }),
      16,
    );
    assert.deepEqual(r.modules[0].result?.drawers?.drilling?.cabinet, body);
    for (const hand of ["левая", "правая"]) {
      const p = r.parts.find((p) =>
        p.title.endsWith("Н1: ящик боковина " + hand),
      )!;
      assert.equal(p.quantity, 3);
      assert.deepEqual(
        hardwareHoles(
          sanitizeHardware(p.hardware),
          p.length,
          p.width,
          16,
        ).flatMap((h) =>
          h.kind === "face" && h.diameter === 2
            ? [hand === "левая" ? p.length - h.x : h.x]
            : [],
        ),
        side,
      );
    }
  }
});
test("Неизвестная длина, неполная схема и сквозное сверление не дают присадку", () => {
  assert.equal(runnerPlan("hettich-actro-you", 550).cabinet.length, 0);
  for (const drawerSystem of [
    "ball",
    "nuomi-youth",
    "hettich-actro-you",
  ] as const) {
    const r = buildKitchen(
      kitchen({
        drawerSystem,
        ...(drawerSystem === "hettich-actro-you"
          ? {
              runnerTools: {
                cabinet: { diameter: 2, depth: 16 },
                drawer: { diameter: 2, depth: 5 },
              },
            }
          : {}),
      }),
      16,
    );
    const block = r.modules[0].result!;
    assert.ok(block.drawers!.drilling?.warning);
    assert.equal(
      block.parts.some((p) => p.hardware?.some((h) => h.kind === "slide")),
      false,
    );
    if (drawerSystem === "hettich-actro-you")
      assert.ok(r.problems.some((p) => p.includes("глубину")));
  }
});
test("Quadro Silent System требует свои артикулы и фиксаторы, исключает Push и Actro", () => {
  const r = buildKitchen(
    kitchen({ drawerSystem: "hettich-quadro-v6-you", slideLength: 450 }),
    16,
  );
  const name = "Quadro V6 YOU M (30 кг) с демпфер Silent System, 450 мм, левый";
  const products = [
    ["9256913", name],
    ["9256868", name],
    ["9320331", "Фиксаторы, левый"],
    ["9257260", "Фиксаторы, левый"],
  ].map(([sku, name]) => ({
    sku,
    slug: sku,
    category: "",
    imageUrl: null,
    price: 1,
    brand: "Hettich",
    name,
  }));
  const { matched } = matchFittings(kitchenFittings(r, 16, "Н1"), products);
  assert.equal(
    matched.find((m) => m.line.key === "slide")?.product?.sku,
    "9256868",
  );
  assert.equal(
    matched.find((m) => m.line.key === "drawerCatch")?.product?.sku,
    "9257260",
  );
});

test("YOUTH requires confirmation of the actual rails and loses it on length or setback change", () => {
  for (const [n, body, box] of [
    [350, 229, 293],
    [400, 261, 325],
    [450, 229, 389],
    [500, 293, 421],
  ]) {
    const preview = runnerPlan("nuomi-youth", n, { offset: 2 });
    const checked = preview.youth!.key;
    assert.ok(preview.warning);
    const valid = runnerPlan("nuomi-youth", n, { offset: 2, checked });
    assert.equal(valid.warning, undefined);
    assert.equal(valid.cabinet[2], body);
    assert.equal(valid.side[2], box);
    assert.ok(runnerPlan("nuomi-youth", n, { offset: 3, checked }).warning);
    assert.ok(
      runnerPlan("nuomi-youth", n === 500 ? 350 : 500, { offset: 2, checked })
        .warning,
    );
    const m = buildKitchen(
      kitchen({
        drawerSystem: "nuomi-youth",
        slideLength: n,
        youthSetup: { offset: 2, checked },
      }),
      16,
    ).modules[0];
    assert.equal(m.result?.drawers?.drilling?.warning, undefined);
    assert.equal(
      m.result?.parts.some((p) => p.title.endsWith("ящик боковина левая")),
      true,
    );
  }
});
