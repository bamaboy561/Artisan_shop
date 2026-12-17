import assert from "node:assert/strict";
import test from "node:test";

import {
  CABINET_KINDS,
  type CabinetSpec,
} from "../features/services/cabinet-builder";
import {
  DEFAULT_MODULE,
  ROD_MODULE,
  buildWardrobe,
  cornerModuleWidth,
  resizeRow,
  wardrobeCornerBlind,
  wardrobeSideStart,
} from "../features/services/wardrobe-builder";
import {
  describeBevels,
  millingMeters,
} from "../features/services/part-milling";
import {
  cabinetAssembly,
  cabinetFittings,
} from "../features/constructor/assembly";
import { buildCabinetModel } from "../features/constructor/cabinet-model";

const base: CabinetSpec = {
  kind: "wardrobe",
  ...CABINET_KINDS.wardrobe.defaults,
};

test("three modules: own carcass each, named by module", () => {
  const spec: CabinetSpec = {
    ...base,
    modules: resizeRow([], 3, 2400),
  };
  const result = buildWardrobe(spec, 16);
  assert.deepEqual(result.problems, []);
  assert.equal(result.set?.modules.length, 3);
  assert.deepEqual(
    result.set?.modules.map((item) => [item.code, item.at, item.spec.width]),
    [
      ["М1", 0, 800],
      ["М2", 800, 800],
      ["М3", 1600, 800],
    ],
  );
  const sides = result.parts.filter((part) => /боковина/.test(part.title));
  assert.equal(sides.length, 6);
  assert.ok(result.parts.some((part) => part.title === "Шкаф, М2: крыша"));
  // Модуль 2 со штангой: шляпная полка и штанга.
  assert.equal(result.set?.modules[1].result.rods?.length, 1);
  assert.deepEqual(result.set?.backs, [{ length: 2026, width: 796, count: 3 }]);
  const fittings = cabinetFittings(spec, result, 16);
  const tie = fittings.find((line) => line.key === "moduleTie");
  assert.equal(tie?.count, 8);
  const rod = fittings.find((line) => line.key === "rod");
  assert.equal(rod?.count, 1);
  const steps = cabinetAssembly(spec, result, fittings);
  assert.ok(steps.some((step) => step.title === "Повесьте штангу"));
  assert.ok(steps.some((step) => /модули рядом/.test(step.title)));
  const boxes = buildCabinetModel(spec, 16, result, {
    doorOpen: 0,
    bodyMaterial: "ЛДСП",
    facadeMaterial: "ЛДСП",
  });
  // Третий модуль сдвинут на 1600 мм.
  assert.ok(boxes.some((box) => box.matrix[3] >= 1600));
});

test("folding doors: two leaves per door, hinges only on the outer leaf", () => {
  const spec: CabinetSpec = {
    ...base,
    doorStyle: "folding",
    modules: [{ ...DEFAULT_MODULE, width: 1000, doors: 1 }],
  };
  const result = buildWardrobe(spec, 16);
  assert.deepEqual(result.problems, []);
  const leaves = result.parts.filter((part) =>
    /дверь складная/.test(part.title),
  );
  assert.equal(leaves.length, 2);
  assert.equal(leaves[0].width, 495.5);
  assert.ok(leaves[0].hardware?.some((item) => item.kind === "hinge"));
  assert.equal(leaves[1].hardware?.length, 0);
  const fittings = cabinetFittings(spec, result, 16);
  assert.equal(fittings.find((line) => line.key === "foldingSet")?.count, 1);
  assert.equal(fittings.find((line) => line.key === "handle")?.count, 1);
  const boxes = buildCabinetModel(spec, 16, result, {
    doorOpen: 1,
    bodyMaterial: "ЛДСП",
    facadeMaterial: "ЛДСП",
  });
  assert.equal(
    boxes.filter((box) => /дверь складная/.test(box.info?.name ?? "")).length,
    2,
  );
  // Узкая створка — ошибка.
  const narrow = buildWardrobe(
    { ...spec, modules: [{ ...DEFAULT_MODULE, width: 800, doors: 2 }] },
    16,
  );
  assert.ok(
    narrow.problems.some((problem) => /Створка складной двери/.test(problem)),
  );
});

test("corner wardrobe: blind corner module, side row starts in front", () => {
  const corner = cornerModuleWidth(580, 16);
  const spec: CabinetSpec = {
    ...base,
    shape: "cornerLeft",
    modules: resizeRow([], 2, corner + 800, { index: 0, width: corner }),
    sideModules: [{ ...ROD_MODULE, width: 800 }],
  };
  const result = buildWardrobe(spec, 16);
  assert.deepEqual(result.problems, []);
  const [m1, , b1] = result.set!.modules;
  assert.equal(m1.spec.doors, 1);
  assert.equal(m1.spec.blind?.side, "left");
  assert.equal(m1.spec.blind?.width, wardrobeCornerBlind(580, 16));
  assert.ok(result.parts.some((part) => part.title === "Шкаф, М1: заглушка"));
  assert.equal(b1.wall, 1);
  assert.equal(b1.at, wardrobeSideStart(580, 16));
  // Узкий угловой модуль — ошибка.
  const narrow = buildWardrobe(
    { ...spec, modules: [{ ...DEFAULT_MODULE, width: 800 }] },
    16,
  );
  assert.ok(narrow.problems.some((problem) => /угловой модуль/.test(problem)));
});

test("diagonal corner: pentagon parts, two backs, +45° hinges", () => {
  const spec: CabinetSpec = {
    ...base,
    shape: "cornerRight",
    cornerType: "diagonal",
    modules: [
      { ...DEFAULT_MODULE, width: 800 },
      { ...DEFAULT_MODULE, width: 1000 },
    ],
    sideModules: [{ ...ROD_MODULE, width: 800 }],
  };
  const result = buildWardrobe(spec, 16);
  assert.deepEqual(result.problems, []);
  const [, corner, side] = result.set!.modules;
  assert.equal(corner.spec.diagonal?.side, "right");
  assert.equal(side.wall, 2);
  assert.equal(side.at, 1000);
  const roof = result.parts.find((part) => /М2: крыша/.test(part.title));
  assert.equal(roof?.length, 984);
  // Срез угла — операция с кромкой по срезу, а не текст в названии.
  assert.equal(roof!.title, "Шкаф, М2: крыша");
  assert.deepEqual(roof!.milling?.chamfers, [
    { corner: "topRight", leg: 404, edge: true },
  ]);
  assert.equal(corner.result.doorWidth, 588);
  // Цоколь диагонального модуля: торцы под 45° — скос операцией.
  const plinth = result.parts.find((part) => /М2: цоколь/.test(part.title));
  assert.equal(plinth!.title, "Шкаф, М2: цоколь");
  assert.deepEqual(plinth!.milling?.bevels, {
    top: 0,
    right: 45,
    bottom: 0,
    left: 45,
  });
  assert.equal(
    millingMeters(plinth!.length, plinth!.width, plinth!.milling).bevel,
    (2 * plinth!.width) / 1000,
  );
  assert.equal(
    describeBevels(plinth!.milling),
    "скос 45° по правому торцу, скос 45° по левому торцу",
  );
  const fittings = cabinetFittings(spec, result, 16);
  assert.equal(fittings.find((line) => line.key === "hinge45")?.count, 5);
  assert.equal(fittings.find((line) => line.key === "moduleTie")?.count, 8);
  // Конфирматы ручной сборки: 2 боковины × (крыша, дно по 2 + цоколь 1).
  const corneredFittings = cabinetFittings(corner.spec, corner.result, 16);
  assert.equal(
    corneredFittings.find((line) => line.key === "confirmat")?.count,
    10,
  );
  // Модуль 2 м: крыша 1984 × 1984 не влезает в лист.
  const wide = buildWardrobe(
    {
      ...spec,
      modules: [
        { ...DEFAULT_MODULE, width: 800 },
        { ...DEFAULT_MODULE, width: 2000 },
      ],
    },
    16,
  );
  // Заготовка 1984 × 1984: на листе 2750 × 1830 не помещается…
  assert.ok(
    wide.problems.some((problem) =>
      /Не помещается в лист 2\s?750 × 1\s?830 мм.*крыша 1984 × 1984/.test(
        problem,
      ),
    ),
  );
  // …а на листе 2800 × 2070 (полезно 2790 × 2060) проходит.
  const wideOnBigSheet = buildWardrobe(
    {
      ...spec,
      sheets: { body: { length: 2800, width: 2070 } },
      modules: [
        { ...DEFAULT_MODULE, width: 800 },
        { ...DEFAULT_MODULE, width: 2000 },
      ],
    },
    16,
  );
  assert.ok(
    !wideOnBigSheet.problems.some((problem) => /лист/.test(problem)),
    wideOnBigSheet.problems.join(" "),
  );
  // Конфирматы диагонального модуля остаются в фурнитуре.
  const bigCorner = wideOnBigSheet.set!.modules[1];
  assert.ok(
    (cabinetFittings(bigCorner.spec, bigCorner.result, 16).find(
      (line) => line.key === "confirmat",
    )?.count ?? 0) > 0,
  );
  assert.equal(
    result.set!.backs.reduce((sum, back) => sum + back.count, 0),
    4,
  );
  const boxes = buildCabinetModel(spec, 16, result, {
    doorOpen: 1,
    bodyMaterial: "ЛДСП",
    facadeMaterial: "ЛДСП",
  });
  assert.ok(boxes.every((box) => box.matrix.every(Number.isFinite)));
  const steps = cabinetAssembly(spec, result, fittings);
  assert.ok(
    steps.some((step) => step.fittings.some((item) => /45/.test(item.label))),
  );
});
