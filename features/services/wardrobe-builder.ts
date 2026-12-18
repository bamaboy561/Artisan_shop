// Шкаф из модулей: 1–4 корпуса вдоль стены, у углового — ещё ряд вдоль
// боковой стены. Каждый модуль собирается конструктором корпуса
// (buildCabinet), так что детали, кромка и присадка те же, что у
// отдельного шкафа.
//
// Угловой шкаф (Г-образный): ряд боковой стены начинается перед фасадом
// главного ряда, поэтому модуль главной стены у угла наполовину закрыт.
// Это угловой модуль с одной дверью: у угла глухая часть с заглушкой,
// через дверь достают вещи из угла (как угловая тумба кухни).

import {
  doorHingePlaces,
  hingeHeights as hingeHeightsAvoiding,
  hitsShelf,
  type ShelfZone,
} from "./hinge-clearance";
import {
  CABINET_KINDS,
  bodyJoints,
  buildCabinet,
  hingeCount,
  hingeItem,
  sheetProblem,
  shelfPinHole,
  type CabinetDrawers,
  type CabinetPart,
  type CabinetResult,
  type CabinetSpec,
  type WardrobeModule,
  type WardrobePlaced,
  type WardrobeShape,
} from "./cabinet-builder";
import { createHardware, type HardwareItem } from "./drilling-hardware";
import { hingeSystem, hingeSystemProblem } from "./hardware-systems";
import { emptyMilling, type PartMilling } from "./part-milling";

export const WARDROBE_MAX_MODULES = 4;
export const WARDROBE_MAX_SIDE_MODULES = 3;
// Между дверью углового модуля и фасадом боковой стены: ручка не упрётся.
export const WARDROBE_CORNER_FILLER = 50;
// Дверь углового модуля не уже, мм.
const CORNER_MIN_DOOR = 300;

export const WARDROBE_SHAPES: Record<WardrobeShape, string> = {
  line: "Прямой",
  cornerLeft: "Угловой, угол слева",
  cornerRight: "Угловой, угол справа",
};

export const DEFAULT_MODULE: WardrobeModule = {
  width: 800,
  doors: 2,
  fill: "shelves",
  shelves: 4,
  drawers: 0,
};

export const ROD_MODULE: WardrobeModule = {
  ...DEFAULT_MODULE,
  fill: "rod",
  shelves: 0,
};

const round = (value: number) => Math.round(value * 10) / 10;

// Ширина модулей поровну, остаток — последнему: сумма ровно total.
export function splitWidth(total: number, count: number) {
  const each = Math.floor(total / count);
  return Array.from({ length: count }, (_, index) =>
    index === count - 1 ? total - each * (count - 1) : each,
  );
}

// Где начинается ряд боковой стены от угла: глубина главного ряда,
// фасад и зазор 4 мм.
export function wardrobeSideStart(depth: number, thickness: number) {
  return round(depth + thickness + 4);
}

// Глухая часть углового модуля: всё, что закрыто боковым рядом, и зазор
// под ручку.
export function wardrobeCornerBlind(depth: number, thickness: number) {
  return round(wardrobeSideStart(depth, thickness) + WARDROBE_CORNER_FILLER);
}

// Модуль главной стены у угла: первый при угле слева, последний справа.
export function cornerIndex(spec: Pick<CabinetSpec, "shape" | "modules">) {
  const count = spec.modules?.length ?? 0;
  if (spec.shape === "cornerLeft") return 0;
  if (spec.shape === "cornerRight") return count - 1;
  return -1;
}

export function wardrobeModules(spec: CabinetSpec) {
  const main = spec.modules?.length
    ? spec.modules.slice(0, WARDROBE_MAX_MODULES)
    : [{ ...DEFAULT_MODULE, width: spec.width }];
  const corner = spec.shape === "cornerLeft" || spec.shape === "cornerRight";
  const side = corner
    ? (spec.sideModules?.length
        ? spec.sideModules
        : [{ ...DEFAULT_MODULE }]
      ).slice(0, WARDROBE_MAX_SIDE_MODULES)
    : [];
  return { main, side, corner };
}

// Сумма ширин модулей главной стены — ширина шкафа.
export function wardrobeWidth(spec: CabinetSpec) {
  return wardrobeModules(spec).main.reduce((sum, item) => sum + item.width, 0);
}

export function buildWardrobe(
  spec: CabinetSpec,
  thickness: number,
): CabinetResult {
  const t = thickness > 0 ? thickness : 16;
  const name = spec.name.trim() || CABINET_KINDS.wardrobe.label;
  const { main, side, corner } = wardrobeModules(spec);
  const cornerAt = cornerIndex({ shape: spec.shape, modules: main });
  const sideWall: 1 | 2 = spec.shape === "cornerRight" ? 2 : 1;
  const many = main.length + side.length > 1;
  const blind = wardrobeCornerBlind(spec.depth, t);
  const problems: string[] = [];
  const modules: WardrobePlaced[] = [];

  const place = (
    item: WardrobeModule,
    code: string,
    wall: 0 | 1 | 2,
    at: number,
    isCorner: boolean,
  ) => {
    const moduleSpec: CabinetSpec = {
      gaps: spec.gaps,
      kind: "wardrobe",
      name: many ? `${name}, ${code}` : name,
      width: item.width,
      height: spec.height,
      depth: spec.depth,
      plinth: spec.plinth,
      shelves: item.fill === "rod" ? 0 : item.shelves,
      doors: isCorner ? 1 : item.doors,
      drawers: item.drawers,
      rod: item.fill === "rod",
      joint: spec.joint,
      led: spec.led,
      hardware: spec.hardware,
      sheets: spec.sheets,
      doorStyle: spec.doorStyle,
      ...(isCorner
        ? {
            blind: {
              side: spec.shape === "cornerLeft" ? "left" : "right",
              width: blind,
            } as const,
          }
        : {}),
    };
    const diagonal = isCorner && spec.cornerType === "diagonal";
    if (diagonal) {
      moduleSpec.doors = 1;
      delete moduleSpec.blind;
      moduleSpec.rod = false;
      moduleSpec.drawers = 0;
      moduleSpec.shelves = item.fill === "rod" ? 4 : item.shelves;
      moduleSpec.joint = "confirmat";
      moduleSpec.diagonal = {
        side: spec.shape === "cornerLeft" ? "left" : "right",
      };
    }
    const result = diagonal
      ? buildDiagonalCorner(moduleSpec, t)
      : buildCabinet(moduleSpec, t);
    for (const problem of result.problems) {
      problems.push(many ? `${code}: ${problem}` : problem);
    }
    if (!diagonal && isCorner && item.width - blind - 6 < CORNER_MIN_DOOR) {
      problems.push(
        `${code}: угловой модуль шириной ${item.width} мм — у угла ${Math.round(blind)} мм глухие, на дверь остаётся меньше ${CORNER_MIN_DOOR} мм. Сделайте его от ${Math.ceil(blind + 6 + CORNER_MIN_DOOR)} мм.`,
      );
    }
    modules.push({ code, wall, at, spec: moduleSpec, result });
  };

  let x = 0;
  main.forEach((item, index) => {
    place(item, `М${index + 1}`, 0, x, index === cornerAt);
    x += item.width;
  });
  // За диагональным модулем боковой ряд начинается сразу за его
  // стороной, за глухим — перед фасадом главного ряда.
  let z = corner
    ? spec.cornerType === "diagonal"
      ? (main[cornerAt]?.width ?? 0)
      : wardrobeSideStart(spec.depth, t)
    : 0;
  side.forEach((item, index) => {
    place(item, `Б${index + 1}`, sideWall, z, false);
    z += item.width;
  });

  const parts = modules.flatMap((item) => item.result.parts);
  const backMap = new Map<
    string,
    { length: number; width: number; count: number }
  >();
  for (const item of modules) {
    const list =
      item.result.diagonalBacks ?? (item.result.back ? [item.result.back] : []);
    for (const back of list) {
      const key = `${back.length}×${back.width}`;
      const entry = backMap.get(key) ?? { ...back, count: 0 };
      entry.count += 1;
      backMap.set(key, entry);
    }
  }

  // Ящики всех модулей одной направляющей (глубина общая): для
  // инструкции — высоты коробов и днища по модулям.
  const withDrawers = modules.filter((item) => item.result.drawers);
  let drawers: CabinetDrawers | null = null;
  if (withDrawers.length > 0) {
    const first = withDrawers[0].result.drawers!;
    drawers = {
      ...first,
      count: withDrawers.reduce(
        (sum, item) => sum + item.result.drawers!.count,
        0,
      ),
      boxesAt: [
        ...new Set(withDrawers.flatMap((item) => item.result.drawers!.boxesAt)),
      ].sort((a, b) => a - b),
      bottoms: withDrawers.flatMap(
        (item) =>
          item.result.drawers!.bottoms ?? [
            {
              ...item.result.drawers!.bottom,
              count: item.result.drawers!.count,
            },
          ],
      ),
    };
  }
  const first = modules[0]?.result;

  return {
    parts,
    back: first?.back ?? null,
    problems,
    shelvesAt: [],
    doorWidth: first?.doorWidth ?? 0,
    doorHeight: Math.max(0, ...modules.map((item) => item.result.doorHeight)),
    drawers,
    kupe: null,
    rods: [...new Set(modules.flatMap((item) => item.result.rods ?? []))],
    set: {
      modules,
      length: x,
      sideLength: corner ? z : 0,
      backs: [...backMap.values()],
    },
  };
}

// Ряд из count модулей шириной total: старые модули сохраняют начинку,
// новые — по очереди полки и штанга. Угловой модуль (fixed) держит свою
// ширину, остальные делят остаток поровну.
export function resizeRow(
  row: WardrobeModule[],
  count: number,
  total: number,
  fixed?: { index: number; width: number },
): WardrobeModule[] {
  const next = Array.from({ length: count }, (_, index) => ({
    ...(row[index] ?? (index % 2 ? ROD_MODULE : DEFAULT_MODULE)),
  }));
  if (fixed && fixed.index >= 0 && fixed.index < count && count > 1) {
    const rest = splitWidth(Math.max(0, total - fixed.width), count - 1);
    let at = 0;
    return next.map((item, index) => ({
      ...item,
      width: index === fixed.index ? fixed.width : rest[at++],
    }));
  }
  const widths = splitWidth(total, count);
  return next.map((item, index) => ({ ...item, width: widths[index] }));
}

// Ширина углового модуля по умолчанию: глухая часть и дверь 500 мм.
export function cornerModuleWidth(depth: number, thickness: number) {
  return Math.ceil(wardrobeCornerBlind(depth, thickness) + 6 + 500);
}

// Диагональный угловой модуль: квадрат S × S в углу. Две боковины —
// торцами к соседним рядам, крыша, дно и полки — пятиугольники (прямоугольник
// со срезанным углом), дверь наискосок на петлях +45° к боковине.
// Крыша и дно на конфирматах: отверстия Ø7 в боковинах сверлим, в торцах
// пятиугольников — по месту, через боковину.
export const DIAGONAL_SETBACK = 20;
const DIAGONAL_MIN_DOOR = 300;
const DOOR_GAP = 3;
const HINGE_OFFSET = 100;
const PIN_BELOW_SHELF = 8;

export function diagonalDoorSpan(side: number, depth: number) {
  return round(Math.SQRT2 * (side - depth));
}

export function buildDiagonalCorner(
  spec: CabinetSpec,
  t: number,
): CabinetResult {
  const S = spec.width;
  const H = spec.height;
  const D = spec.depth;
  const plinth = Math.max(0, spec.plinth);
  const name = spec.name;
  const problems: string[] = [];
  const inner = round(S - t);
  const cut = round(S - t - D);
  const span = diagonalDoorSpan(S, D);
  const doors = span - 2 * DOOR_GAP > 700 ? 2 : 1;
  const doorWidth = round((span - DOOR_GAP * (doors + 1)) / doors);
  if (cut <= 0 || doorWidth < DIAGONAL_MIN_DOOR) {
    problems.push(
      `Диагональный модуль ${S} мм при глубине ${D} мм: на дверь остаётся ${Math.max(0, Math.round(doorWidth))} мм. Сделайте его от ${Math.ceil(D + t + (DIAGONAL_MIN_DOOR + 3 * DOOR_GAP) / Math.SQRT2)} мм.`,
    );
  }
  // Крыша, дно и полки — квадратные заготовки (S − t) × (S − t): они
  // проверяются по листу выбранной плиты вместе с остальными деталями.
  const { sideHardware } = bodyJoints("confirmat", t, D, plinth);
  const hingeKind = hingeSystem(spec.hardware?.hinges);
  const hingeProblem = hingeSystemProblem(hingeKind, t);
  if (hingeProblem) problems.push(hingeProblem);

  const shelves = Math.max(0, Math.min(8, Math.round(spec.shelves)));
  const bottomTop = plinth + t;
  const roofBottom = H - t;
  const step = (roofBottom - bottomTop - shelves * t) / (shelves + 1);
  const shelvesAt = Array.from({ length: shelves }, (_, index) =>
    round(bottomTop + step * (index + 1) + t * index),
  );
  const pins: HardwareItem[] = shelvesAt.map((shelf) => ({
    ...createHardware("shelfPins", "top"),
    count: 1,
    offset: round(shelf - PIN_BELOW_SHELF),
    holes: [shelfPinHole(spec.hardware)],
  }));

  const doorBottom = round(plinth + DOOR_GAP);
  const doorHeight = round(H - doorBottom);
  const hinges = hingeCount(doorHeight);
  const hingeZones = shelvesAt.map((shelf): ShelfZone => [shelf, shelf + t]);
  // Петли не ставим на полку: та, что попала, отходит к свободному месту,
  // планка на боковине — за ней.
  const hingeHeights = hingeHeightsAvoiding(
    doorBottom,
    doorHeight,
    hinges,
    HINGE_OFFSET,
    hingeZones,
  );
  const stuck = hingeHeights.find((height) => hitsShelf(height, hingeZones));
  if (doors > 0 && stuck !== undefined) {
    problems.push(
      `Полки стоят слишком часто: петля на высоте ${stuck} мм упрётся в полку, а свободного места для неё нет. Уберите полку или сделайте шкаф выше.`,
    );
  }
  const hingePlaces = doorHingePlaces(
    hingeHeights,
    doorBottom,
    doorHeight,
    HINGE_OFFSET,
  );
  const plates: HardwareItem[] = hingeHeights.map((height) => ({
    ...createHardware("hingePlate", "top"),
    count: 1,
    offset: height,
  }));
  // Одна дверь — на боковине у главного ряда, две — каждая на своей.
  const mainLabel = spec.diagonal?.side === "right" ? "левая" : "правая";
  const parts: CabinetPart[] = [];
  for (const label of ["левая", "правая"]) {
    parts.push({
      title: `${name}: боковина ${label}`,
      length: H,
      width: D,
      quantity: 1,
      edgedSides: ["top"],
      fixedGrain: true,
      hardware: [
        ...sideHardware(),
        ...pins,
        ...(doors === 2 || label === mainLabel ? plates : []),
      ],
    });
  }
  // Срез угла — операция распила (программа контура), а не текст в
  // названии: по нему считается рез и кромка по срезу.
  const cutCorner = (leg: number): PartMilling => ({
    ...emptyMilling(),
    chamfers: [{ corner: "topRight", leg: round(leg), edge: true }],
  });
  parts.push({
    title: `${name}: крыша`,
    length: inner,
    width: inner,
    quantity: 1,
    edgedSides: [],
    fixedGrain: true,
    milling: cutCorner(cut),
  });
  parts.push({
    title: `${name}: дно`,
    length: inner,
    width: inner,
    quantity: 1,
    edgedSides: [],
    fixedGrain: true,
    milling: cutCorner(cut),
  });
  if (shelves > 0) {
    const shelfSide = round(inner - 2);
    parts.push({
      title: `${name}: полка`,
      length: shelfSide,
      width: shelfSide,
      quantity: shelves,
      edgedSides: [],
      fixedGrain: true,
      milling: cutCorner(shelfSide - (D - DIAGONAL_SETBACK)),
    });
  }
  if (plinth > 0) {
    parts.push({
      title: `${name}: цоколь`,
      length: round(Math.SQRT2 * cut),
      width: plinth,
      quantity: 1,
      edgedSides: ["top"],
      fixedGrain: true,
      // Торцы под 45° к боковым цоколям — скос операцией (цена «Пропил
      // под углом», строка «Для цеха»), а не текстом в названии.
      milling: {
        ...emptyMilling(),
        bevels: { top: 0, right: 45, bottom: 0, left: 45 },
      },
    });
  }
  const door = (label: string, side: "top" | "bottom"): CabinetPart => ({
    title: `${name}: дверь${label}`,
    length: doorHeight,
    width: doorWidth,
    quantity: 1,
    edgedSides: ["top", "right", "bottom", "left"],
    fixedGrain: true,
    // Дверь под 45° к боковине — угловая петля: сверлим только чашку,
    // крепёж — по схеме выбранной угловой петли.
    hardware: [
      hingeItem({ ...hingeKind, model: undefined }, side, hingePlaces),
    ],
  });
  if (doors === 1) {
    parts.push(door("", spec.diagonal?.side === "right" ? "bottom" : "top"));
  } else {
    parts.push(door(" левая", "bottom"));
    parts.push(door(" правая", "top"));
  }
  const sheet = sheetProblem(parts, spec.sheets);
  if (sheet) problems.push(sheet);
  const backHeight = round(H - plinth - 4);
  const diagonalBacks = [
    { length: backHeight, width: round(S - 2) },
    { length: backHeight, width: round(S - 2 - 3) },
  ];
  return {
    parts,
    back: diagonalBacks[0],
    diagonalBacks,
    problems,
    shelvesAt,
    doorWidth,
    doorHeight,
    drawers: null,
    kupe: null,
  };
}

// Диагональный модуль по умолчанию: дверь около 600 мм.
export function diagonalModuleWidth(depth: number) {
  return Math.max(900, Math.ceil((depth + 430) / 10) * 10);
}
