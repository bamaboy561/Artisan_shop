import assert from "node:assert/strict";
import test from "node:test";

import {
  cabinetAssembly,
  cabinetFittings,
} from "../features/constructor/assembly";
import {
  buildCabinet,
  CABINET_KINDS,
  type CabinetSpec,
} from "../features/services/cabinet-builder";
import { hardwareHoles } from "../features/services/drilling-hardware";
import {
  buildKitchen,
  KITCHEN_DEFAULTS,
} from "../features/services/kitchen-builder";
import { kitchenFittings } from "../features/constructor/assembly";

// Тумба 600 × 720 × 560 с тремя ящиками без дверей.
const base: CabinetSpec = {
  kind: "base",
  ...CABINET_KINDS.base.defaults,
  width: 600,
  height: 720,
  depth: 560,
  plinth: 0,
  doors: 0,
  drawers: 3,
};

const sides = (spec: CabinetSpec, t = 16) =>
  buildCabinet(spec, t).parts.find((part) =>
    part.title.endsWith("ящик боковина"),
  )!;
const walls = (spec: CabinetSpec, t = 16) =>
  buildCabinet(spec, t).parts.find((part) =>
    part.title.endsWith("ящик стенка"),
  )!;

test("ball runners keep the old box: opening − 26, full slide length", () => {
  const result = buildCabinet(base, 16);
  assert.equal(result.drawers?.system, "ball");
  assert.equal(result.drawers?.slide, 550);
  assert.equal(result.drawers?.boxWidth, 568 - 26);
  assert.equal(sides(base).length, 550);
});

test("Hettich YOU undermount: inside width opening − 42, box NL − 10", () => {
  const spec = {
    ...base,
    hardware: { drawers: "hettich-quadro-v6-you" as const },
  };
  const result = buildCabinet(spec, 16);
  // Глубина 560: самая длинная Quadro V6 YOU M в магазине — 500.
  assert.equal(result.drawers?.slide, 500);
  assert.equal(result.drawers?.boxLength, 490);
  // Внутри 568 − 42 = 526, снаружи + две боковины по 16.
  assert.equal(result.drawers?.boxWidth, 558);
  assert.equal(sides(spec).length, 490);
  assert.equal(walls(spec).length, 526);
  assert.deepEqual(result.drawers?.bottom, { length: 490, width: 558 });
  assert.deepEqual(result.problems, []);
});

test("Hettich YOU refuses drawer sides thicker than 16 mm", () => {
  const spec = { ...base, hardware: { drawers: "hettich-actro-you" as const } };
  const result = buildCabinet(spec, 18);
  assert.ok(result.problems.some((problem) => /до 16 мм/.test(problem)));
});

test("Samet SMART: inside width opening − 45, − 46 for 19 mm board", () => {
  const spec = { ...base, hardware: { drawers: "samet-smart" as const } };
  assert.equal(buildCabinet(spec, 16).drawers?.boxWidth, 568 - 45 + 32);
  const thick = buildCabinet(spec, 19);
  assert.equal(thick.drawers?.boxWidth, 600 - 38 - 46 + 38);
});

test("runner length follows the system's lengths and depth reserve", () => {
  // Samet SO-CLASS — до 500 мм, хотя корпус берёт 550.
  const so = buildCabinet(
    { ...base, hardware: { drawers: "samet-so-class" } },
    16,
  );
  assert.equal(so.drawers?.slide, 500);
  // Hettich YOU: глубина от NL + 3. 503 хватает на 500, 502 — нет.
  const you = {
    ...base,
    hardware: { drawers: "hettich-quadro-v6-you" as const },
  };
  assert.equal(buildCabinet({ ...you, depth: 503 }, 16).drawers?.slide, 500);
  assert.equal(buildCabinet({ ...you, depth: 502 }, 16).drawers?.slide, 450);
});

test("undermount fittings: left and right runners and catches as separate lines", () => {
  const spec = { ...base, hardware: { drawers: "hettich-actro-you" as const } };
  const result = buildCabinet(spec, 16);
  const lines = cabinetFittings(spec, result, 16);
  const line = (key: string) => lines.find((item) => item.key === key)!;
  assert.match(line("slide").label, /Actro YOU.*левая/);
  assert.match(line("slide").note, /скрытого монтажа, по одной на ящик/);
  assert.equal(line("slide").count, 3);
  assert.equal(line("slideRight").count, 3);
  const left =
    "Hettich Направляющие полного выдвижения Actro YOU L 40 кг 450 мм левый";
  const right =
    "Hettich Направляющие полного выдвижения Actro YOU L 40 кг 450 мм правый";
  assert.ok(line("slide").search.test(left));
  assert.ok(!line("slide").search.test(right));
  assert.ok(line("slideRight").search.test(right));
  assert.ok(
    !line("slide").search.test(
      "Hettich Фиксатор Actro YOU для деревянных ящиков левый",
    ),
  );
  // Фиксаторы: левый и правый — разные товары, по одному на ящик.
  assert.equal(line("drawerCatch").count, 3);
  assert.equal(line("drawerCatchRight").count, 3);
  assert.ok(
    line("drawerCatchRight").search.test(
      "Hettich Фиксатор Actro YOU для деревянных ящиков правый 9320332",
    ),
  );
  assert.ok(
    !line("drawerCatch").search.test(
      "Hettich Фиксатор Actro YOU для деревянных ящиков правый 9320332",
    ),
  );
  const steps = cabinetAssembly(spec, result, lines);
  const runners = steps.find((step) => /направляющие/.test(step.title))!;
  assert.match(runners.text, /фиксаторы/);
  assert.equal(
    runners.fittings.filter((item) => /Фиксатор/.test(item.label)).length,
    2,
  );
});

test("kitchen sums left and right lines once", () => {
  const kitchen = buildKitchen(
    {
      ...KITCHEN_DEFAULTS,
      hardware: { drawers: "hettich-quadro-v6-you" },
    },
    16,
  );
  const lines = kitchenFittings(kitchen, 16);
  const keys = lines.map((line) => line.key);
  assert.equal(new Set(keys).size, keys.length);
  const left = lines.find((line) => line.key === "slide")!;
  assert.equal(
    lines.find((line) => line.key === "slideRight")?.count,
    left.count,
  );
});

test("hinge system sets the cup drilling depth and adds plates", () => {
  const wall: CabinetSpec = { kind: "wall", ...CABINET_KINDS.wall.defaults };
  const cupDepth = (spec: CabinetSpec) => {
    const result = buildCabinet(spec, 16);
    const door = result.parts.find((part) => /: дверь/.test(part.title))!;
    const cups = hardwareHoles(
      door.hardware!,
      door.length,
      door.width,
      16,
    ).filter((hole) => hole.diameter === 35);
    return cups[0].depth;
  };
  assert.equal(cupDepth(wall), 13);
  assert.equal(cupDepth({ ...wall, hardware: { hinges: "samet-star" } }), 11.5);
  const spec = { ...wall, hardware: { hinges: "hettich-sensys" as const } };
  const lines = cabinetFittings(spec, buildCabinet(spec, 16), 16);
  const hinges = lines.find((line) => line.key === "hinge")!;
  assert.match(hinges.label, /Sensys/);
  assert.equal(
    lines.find((line) => line.key === "hingePlate")?.count,
    hinges.count,
  );
  // Sensys — двери от 15 мм.
  assert.ok(
    buildCabinet(spec, 10).problems.some((problem) => /15–24/.test(problem)),
  );
});

test("shelf supports change the product, not the drilling", () => {
  const wardrobe: CabinetSpec = {
    kind: "wardrobe",
    ...CABINET_KINDS.wardrobe.defaults,
  };
  const spec = { ...wardrobe, hardware: { shelves: "if-flipper" as const } };
  const plain = cabinetFittings(wardrobe, buildCabinet(wardrobe, 16), 16);
  const flipper = cabinetFittings(spec, buildCabinet(spec, 16), 16);
  const pin = (lines: typeof plain) =>
    lines.find((line) => line.key === "shelfPin")!;
  assert.equal(pin(flipper).count, pin(plain).count);
  assert.match(pin(flipper).label, /FLIPPER/);
});

test("kitchen passes hardware to every module and sizes the lift", () => {
  const kitchen = buildKitchen(
    {
      ...KITCHEN_DEFAULTS,
      hardware: { drawers: "hettich-quadro-v6-you", lift: "samet-multi-mech" },
    },
    16,
  );
  const drawers = kitchen.modules.find((item) => item.result?.drawers);
  assert.equal(drawers?.result?.drawers?.system, "hettich-quadro-v6-you");
  const lines = kitchenFittings(kitchen, 16);
  const lift = lines.find((line) => line.key === "lift")!;
  assert.match(lift.label, /MULTI MECH/);
  assert.match(lift.note, /размер 237/);
  assert.match(
    lines.find((line) => line.key === "slide")!.label,
    /Quadro V6 YOU/,
  );
});

// ── Своя присадка у каждой системы (2026-12-12) ──────────────────────

const holesOf = (part: { hardware?: unknown; length: number; width: number }) =>
  hardwareHoles(
    (part as { hardware?: Parameters<typeof hardwareHoles>[0] }).hardware,
    part.length,
    part.width,
    16,
  );
// Дверь подписана «…: дверь (петли справа)» — сторону петель не считаем.
const partOf = (spec: CabinetSpec, title: string, t = 16) =>
  buildCabinet(spec, t).parts.find((part) =>
    part.title.replace(/ \(петли (справа|слева)\)$/, "").endsWith(title),
  )!;

test("hinges: each brand drills its own fixing pattern next to the cup", () => {
  const doors: CabinetSpec = { ...base, drawers: 0, doors: 1 };
  const pattern = (hinges: CabinetSpec["hardware"]) => {
    const door = partOf({ ...doors, hardware: hinges }, ": дверь");
    const holes = holesOf(door).filter((hole) => hole.kind === "face");
    const cups = holes.filter((hole) => hole.diameter === 35);
    const pilots = holes.filter((hole) => hole.diameter !== 35);
    return { cups, pilots };
  };
  const plain = pattern(undefined);
  assert.equal(plain.pilots.length, 0);
  const hettich = pattern({ hinges: "hettich-sensys" });
  assert.equal(hettich.cups.length, 2);
  assert.equal(hettich.pilots.length, 4);
  // Hettich: крепёж 52 мм друг от друга, на 5,5 мм дальше от края.
  const cup = hettich.cups[0] as { x: number; y: number };
  const near = hettich.pilots
    .map((hole) => hole as { x: number; y: number; diameter: number })
    .filter((hole) => Math.abs(hole.x - cup.x) < 40);
  assert.deepEqual(
    near.map((hole) => Math.round(Math.abs(hole.x - cup.x) * 2)).sort(),
    [52, 52],
  );
  assert.ok(
    near.every((hole) => Math.abs(Math.abs(hole.y - cup.y) - 5.5) < 0.01),
  );
  assert.ok(near.every((hole) => hole.diameter === 2.5));
  // Samet: 48 × 6.
  const samet = pattern({ hinges: "samet-master" });
  const sametCup = samet.cups[0] as { x: number; y: number };
  const sametNear = samet.pilots
    .map((hole) => hole as { x: number; y: number })
    .filter((hole) => Math.abs(hole.x - sametCup.x) < 40);
  assert.deepEqual(
    sametNear.map((hole) => Math.round(Math.abs(hole.x - sametCup.x) * 2)),
    [48, 48],
  );
  // Петель в списке — по чашкам, не по всем отверстиям.
  const spec = { ...doors, hardware: { hinges: "hettich-sensys" as const } };
  const result = buildCabinet(spec, 16);
  const line = cabinetFittings(spec, result, 16).find(
    (entry) => entry.key === "hinge",
  );
  assert.equal(line?.count, 2);
});

test("drawer runners are drilled on the cabinet sides by system", () => {
  const side = (spec: CabinetSpec) =>
    holesOf(partOf(spec, ": боковина левая")).filter(
      (hole) => hole.kind === "face" && hole.diameter === 3,
    ) as Array<{ x: number; y: number }>;
  const ball = buildCabinet(base, 16);
  const ballHoles = side(base);
  // По 3 кернения на ящик: 37 мм от переднего торца, середина, конец.
  assert.equal(ballHoles.length, 9);
  const first = ball.drawers!;
  const ballLine = first.boxesAt[0] + first.boxHeight / 2;
  assert.ok(ballHoles.some((hole) => Math.abs(hole.x - ballLine) < 0.1));
  assert.ok(ballHoles.every((hole) => (560 - hole.y - 37) % 32 === 0));
  // Скрытые: линия саморезов в 9 мм над низом короба.
  const smart = { ...base, hardware: { drawers: "samet-smart" as const } };
  const under = buildCabinet(smart, 16).drawers!;
  assert.ok(
    side(smart).some((hole) => Math.abs(hole.x - (under.boxesAt[0] + 9)) < 0.1),
  );
});

test("undermount box: raised board bottom on confirmats, hook holes, no ХДФ", () => {
  const spec = { ...base, hardware: { drawers: "hettich-actro-you" as const } };
  const result = buildCabinet(spec, 16);
  assert.deepEqual(result.drawers?.bottoms, []);
  const bottom = result.parts.find((part) => part.title.endsWith("ящик дно"))!;
  const box = result.drawers!;
  assert.equal(bottom.quantity, 3);
  assert.equal(bottom.length, box.boxWidth - 32);
  assert.equal(bottom.width, box.boxLength - 32);
  const side = sides(spec);
  const holes = holesOf(side);
  const hooks = holes.filter(
    (hole) => hole.kind === "edge" && hole.diameter === 6,
  ) as Array<{ side: string; position: number; z?: number; depth: number }>;
  assert.equal(hooks.length, 2);
  assert.deepEqual(
    hooks.map((hook) => [hook.side, hook.position, hook.z, hook.depth]),
    [
      ["left", 11, 7, 10],
      ["right", 11, 9, 10],
    ],
  );
  // Конфирматы дна: Ø7 насквозь на 13 + 8 мм от низа боковины.
  assert.equal(
    holes.filter(
      (hole) => hole.kind === "face" && hole.diameter === 7 && hole.y === 21,
    ).length,
    2,
  );
  // Шариковые — по-старому: дно ХДФ, без дна из плиты.
  const ball = buildCabinet(base, 16);
  assert.equal(ball.drawers?.bottoms, undefined);
  assert.ok(!ball.parts.some((part) => part.title.endsWith("ящик дно")));
});

test("shelf supports, connectors and folding doors change drilling", () => {
  const wardrobe: CabinetSpec = {
    kind: "wardrobe",
    ...CABINET_KINDS.wardrobe.defaults,
    modules: undefined,
    shelves: 2,
  };
  const pinDepths = (spec: CabinetSpec) =>
    new Set(
      holesOf(partOf(spec, ": боковина левая"))
        .filter((hole) => hole.diameter === 5 && hole.kind === "face")
        .map((hole) => hole.depth),
    );
  assert.ok(pinDepths({ ...wardrobe, joint: "confirmat" }).has(12));
  assert.deepEqual(
    [
      ...pinDepths({
        ...wardrobe,
        joint: "confirmat",
        hardware: { shelves: "if-kintai" },
      }),
    ],
    [9],
  );
  // TARGET J10: Ø10 в пласть крыши в 20 мм от торца и Ø10 × 40 в торец.
  const target = {
    ...wardrobe,
    joint: "minifix" as const,
    hardware: { connector: "if-target-j10" as const },
  };
  const roof = holesOf(partOf(target, ": крыша"));
  assert.ok(
    roof.some(
      (hole) =>
        hole.kind === "face" &&
        hole.diameter === 10 &&
        (hole.x === 20 || hole.x === 584),
    ),
  );
  assert.ok(roof.some((hole) => hole.kind === "edge" && hole.depth === 40));
  assert.deepEqual(buildCabinet(target, 16).problems, []);
  // Rastex 15 — только для плиты 15–16 мм.
  const rastex = {
    ...wardrobe,
    joint: "minifix" as const,
    hardware: { connector: "rastex15" as const },
  };
  assert.ok(
    buildCabinet(rastex, 18).problems.some((text) => /15–16 мм/.test(text)),
  );
  // WingLine L: на створку 2400 мм — 5 петель, плита 16–25 мм.
  const folding = { ...wardrobe, doorStyle: "folding" as const, height: 2400 };
  const outer = partOf(folding, "створка у боковины");
  assert.equal(holesOf(outer).filter((hole) => hole.diameter === 35).length, 5);
  assert.ok(
    buildCabinet(folding, 26).problems.some((text) => /16–25 мм/.test(text)),
  );
});
