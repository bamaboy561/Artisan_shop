// Сквозная проверка конструктора: перебираем варианты шкафов, купе и кухонь
// и проверяем, что
// 1) любая деталь без ошибки в problems помещается в лист 2800 × 2070
//    за вычетом торцовки 5 мм (с текстурой — длиной вдоль листа); без
//    плиты конструктор проверяет по листу 2750 × 1830, это строже;
// 2) на каждое отверстие под крепёж есть фурнитура в списке: конфирматы
//    на сквозные Ø7, эксцентрики на Ø15, петли на чашки Ø35, планки на
//    петли, направляющие на ящики;
// 3) размеры деталей положительные.
import assert from "node:assert/strict";
import test from "node:test";

import {
  CABINET_KINDS,
  buildCabinet,
  type CabinetJoint,
  type CabinetPart,
  type CabinetResult,
  type CabinetSpec,
  type WardrobeModule,
} from "../features/services/cabinet-builder";
import { hardwareHoles } from "../features/services/drilling-hardware";
import {
  DRAWER_SYSTEMS,
  HINGE_SYSTEMS,
  hingeSystem,
  type DrawerSystemId,
  type HingeSystemId,
} from "../features/services/hardware-systems";
import {
  KITCHEN_DEFAULTS,
  buildKitchen,
  kitchenPreset,
  type KitchenLayout,
} from "../features/services/kitchen-builder";
import {
  DEFAULT_MODULE,
  ROD_MODULE,
  buildWardrobe,
  cornerModuleWidth,
  diagonalModuleWidth,
  resizeRow,
} from "../features/services/wardrobe-builder";
import {
  cabinetFittings,
  kitchenFittings,
  type FittingLine,
} from "../features/constructor/assembly";

// Лист ЛДСП каталога 2800 × 2070 минус торцовка 5 мм с каждой стороны.
const SHEET_LONG = 2790;
const SHEET_SHORT = 2060;

function fits(part: CabinetPart) {
  const { length, width } = part;
  if (length <= 0 || width <= 0) return false;
  if (part.fixedGrain) return length <= SHEET_LONG && width <= SHEET_SHORT;
  return (
    (length <= SHEET_LONG && width <= SHEET_SHORT) ||
    (width <= SHEET_LONG && length <= SHEET_SHORT)
  );
}

// Отверстия деталей по диаметру и глубине (0 — насквозь).
function holes(parts: CabinetPart[], t: number) {
  const out = { through7: 0, minifix15: 0, cup35: 0, plate3: 0 };
  for (const part of parts) {
    for (const item of part.hardware ?? []) {
      for (const hole of hardwareHoles([item], part.length, part.width, t)) {
        const d = hole.diameter;
        const n = part.quantity;
        if (d === 7) out.through7 += n;
        if (d === 15) out.minifix15 += n;
        if (d === 35) out.cup35 += n;
        if (d === 3 && item.kind === "hingePlate") out.plate3 += n;
      }
    }
  }
  return out;
}

const count = (lines: FittingLine[], ...keys: string[]) =>
  lines
    .filter((line) => keys.includes(line.key))
    .reduce((sum, line) => sum + line.count, 0);

function checkFittings(
  label: string,
  parts: CabinetPart[],
  lines: FittingLine[],
  t: number,
  hinges: HingeSystemId | undefined,
  drawerBoxes: number,
) {
  const h = holes(parts, t);
  assert.ok(
    count(lines, "confirmat") >= h.through7,
    `${label}: конфирматов ${count(lines, "confirmat")}, сквозных Ø7 ${h.through7}`,
  );
  assert.equal(
    count(lines, "minifix"),
    h.minifix15,
    `${label}: эксцентриков ${count(lines, "minifix")}, отверстий Ø15 ${h.minifix15}`,
  );
  assert.equal(
    count(lines, "hinge", "hinge45"),
    h.cup35,
    `${label}: петель ${count(lines, "hinge", "hinge45")}, чашек Ø35 ${h.cup35}`,
  );
  if (hingeSystem(hinges).plate) {
    assert.equal(
      count(lines, "hingePlate"),
      h.plate3 / 2,
      `${label}: планок ${count(lines, "hingePlate")}, мест под планки ${h.plate3 / 2}`,
    );
  }
  // Направляющие: пара на каждый короб (у правых — отдельная строка).
  assert.equal(
    count(lines, "slide"),
    drawerBoxes,
    `${label}: направляющих ${count(lines, "slide")}, коробов ${drawerBoxes}`,
  );
}

function checkParts(label: string, parts: CabinetPart[], problems: string[]) {
  const bad = parts.filter((part) => !fits(part));
  if (bad.length > 0) {
    assert.ok(
      problems.length > 0,
      `${label}: не влезают в лист без ошибки: ${bad.map((part) => `${part.title} ${part.length}×${part.width}`).join("; ")}`,
    );
  }
}

const boxesOf = (result: CabinetResult) =>
  (result.set?.modules ?? [{ result }]).reduce(
    (sum, item) =>
      sum +
      (item.result.drawers && item.result.drawers.slide > 0
        ? item.result.drawers.count + (item.result.drawers.trays ?? 0)
        : 0),
    0,
  );

const JOINTS: CabinetJoint[] = ["minifix", "confirmat", "confirmatDowel"];
const HINGES = Object.keys(HINGE_SYSTEMS) as HingeSystemId[];
const DRAWERS = Object.keys(DRAWER_SYSTEMS) as DrawerSystemId[];
const base: CabinetSpec = {
  kind: "wardrobe",
  ...CABINET_KINDS.wardrobe.defaults,
  sheets: { body: { length: 2800, width: 2070 } },
};

function wardrobeVariants(): Array<[string, CabinetSpec]> {
  const out: Array<[string, CabinetSpec]> = [];
  const fills: WardrobeModule[] = [
    { ...DEFAULT_MODULE },
    { ...ROD_MODULE },
    { ...DEFAULT_MODULE, drawers: 3 },
    { ...DEFAULT_MODULE, doors: 1, width: 500 },
    { ...DEFAULT_MODULE, doors: 0 },
  ];
  for (const doorStyle of ["hinged", "folding"] as const) {
    for (const shape of ["line", "cornerLeft", "cornerRight"] as const) {
      for (const cornerType of ["blind", "diagonal"] as const) {
        if (shape === "line" && cornerType === "diagonal") continue;
        for (const count of [1, 2, 3, 4]) {
          for (const width of [500, 800, 1200, 2000]) {
            for (const height of [1800, 2400, 2750, 2800]) {
              for (const depth of [450, 600]) {
                const corner =
                  shape === "line"
                    ? undefined
                    : {
                        index: shape === "cornerLeft" ? 0 : count - 1,
                        width:
                          cornerType === "diagonal"
                            ? Math.max(diagonalModuleWidth(depth), width)
                            : Math.max(cornerModuleWidth(depth, 16), width),
                      };
                const modules = resizeRow(
                  fills.slice(0, count),
                  count,
                  width * count,
                  corner,
                ).map((item, index) => ({
                  ...fills[index % fills.length],
                  width: item.width,
                }));
                out.push([
                  `${doorStyle}/${shape}/${cornerType}/${count}×${width}/${height}×${depth}`,
                  {
                    ...base,
                    height,
                    depth,
                    doorStyle,
                    shape,
                    cornerType,
                    modules,
                    sideModules:
                      shape === "line"
                        ? undefined
                        : [{ ...ROD_MODULE, width }, { ...DEFAULT_MODULE }],
                  },
                ]);
              }
            }
          }
        }
      }
    }
  }
  return out;
}

test("шкафы из модулей: детали в лист, фурнитура на все отверстия", () => {
  let checked = 0;
  let valid = 0;
  for (const [label, spec] of wardrobeVariants()) {
    for (const joint of JOINTS) {
      const withJoint = { ...spec, joint };
      const result = buildWardrobe(withJoint, 16);
      checkParts(`${label}/${joint}`, result.parts, result.problems);
      // С ошибкой заказ в распил не уходит: фурнитуру сверяем у годных.
      if (result.problems.length > 0) continue;
      valid += 1;
      const lines = cabinetFittings(withJoint, result, 16);
      checkFittings(
        `${label}/${joint}`,
        result.parts,
        lines,
        16,
        undefined,
        boxesOf(result),
      );
      checked += 1;
    }
  }
  assert.ok(checked > 1000);
  assert.ok(valid > 300, `годных вариантов ${valid}`);
});

test("системы петель и направляющих в шкафу", () => {
  for (const hinges of HINGES) {
    for (const drawers of DRAWERS) {
      const spec: CabinetSpec = {
        ...base,
        hardware: { hinges, drawers },
        modules: [
          { ...DEFAULT_MODULE, drawers: 2 },
          { ...ROD_MODULE, drawers: 1 },
        ],
      };
      const result = buildWardrobe(spec, 18);
      const label = `${hinges}/${drawers}`;
      checkParts(label, result.parts, result.problems);
      checkFittings(
        label,
        result.parts,
        cabinetFittings(spec, result, 18),
        18,
        hinges,
        boxesOf(result),
      );
    }
  }
});

test("шкаф-купе: детали в лист, фурнитура на отверстия", () => {
  for (const width of [1200, 1800, 2400, 2750, 3000]) {
    for (const height of [2200, 2600, 2750, 2800]) {
      for (const doors of [2, 3, 4] as const) {
        for (const joint of JOINTS) {
          const spec: CabinetSpec = {
            kind: "kupe",
            ...CABINET_KINDS.kupe.defaults,
            width,
            height,
            slidingDoors: doors,
            joint,
          };
          const result = buildCabinet(spec, 16);
          const label = `купе ${width}×${height}/${doors}/${joint}`;
          checkParts(label, result.parts, result.problems);
          checkFittings(
            label,
            result.parts,
            cabinetFittings(spec, result, 16),
            16,
            undefined,
            boxesOf(result),
          );
        }
      }
    }
  }
});

test("кухни: детали в лист, фурнитура на отверстия", () => {
  for (const layout of ["line", "corner", "u"] as KitchenLayout[]) {
    for (const t of [16, 18]) {
      const spec = {
        ...KITCHEN_DEFAULTS,
        layout,
        walls: kitchenPreset(layout),
      };
      const result = buildKitchen(spec, t);
      checkParts(`кухня ${layout}`, result.parts, result.problems);
      const boxes = result.modules.reduce(
        (sum, item) => sum + (item.result ? boxesOf(item.result) : 0),
        0,
      );
      checkFittings(
        `кухня ${layout}/${t}`,
        result.parts,
        kitchenFittings(result, t),
        t,
        undefined,
        boxes,
      );
    }
  }
});
