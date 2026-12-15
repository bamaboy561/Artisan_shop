// Присадка без Базиса: фурнитура, которую ставят на деталь в калькуляторе
// распила, и отверстия, которые из неё получаются.
//
// Координаты детали: x — вдоль длины (поле «Длина», в GibLab l), y — вдоль
// ширины (в GibLab w), начало в левом нижнем углу, вид на лицевую пласть.
// Стороны: bottom — y = 0, top — y = ширина, left — x = 0, right — x = длина.
// В калькуляторе «верх» и «низ» — длинные стороны, как у кромки.

import type { DrillCounts, HardwareWorkHoles } from "@/lib/drilling-price";

import { connectorModel, edgeFittingModel } from "./connector-models";
import { hingeModel } from "./hinge-models";

export type PartSide = "top" | "right" | "bottom" | "left";

export type HardwareKind =
  | "minifix"
  | "faceRow"
  | "confirmatEdge"
  | "dowelEdge"
  | "shelfPins"
  | "hinge"
  | "hingePlate"
  | "handle"
  | "slide"
  | "hole"
  | "edgeFitting"
  | "bazis";

// Группа отверстий внутри фурнитуры: у эксцентрика их две (в пласть
// и в торец), у остальных — одна.
export type HoleSpec = { diameter: number; depth: number };

export type HardwareItem = {
  id: string;
  kind: HardwareKind;
  manual?: "hole" | "punch";
  side: PartSide;
  // Сколько мест вдоль стороны. 1 — одно место (по центру, если offset 0).
  count: number;
  // Отступ первого и последнего места от концов стороны, мм.
  offset: number;
  // Расстояние от края стороны до центра отверстия в пласти, мм.
  indent: number;
  // Межосевое ручки или шаг полкодержателей, мм.
  spacing: number;
  // То же у противоположного края.
  mirror: boolean;
  // Только для «Отверстия»: в торец, а не в пласть.
  edge: boolean;
  holes: HoleSpec[];
  // Только для «bazis»: отверстия из проекта Базиса на своих местах.
  points?: PartHole[];
  // Сверлить с обратной пласти (B). Вид на чертеже всё равно на A.
  back?: boolean;
  // Только для отверстия в торец: высота от лицевой пласти, мм; нет —
  // посередине толщины (крючок скрытой направляющей — 7 мм от наружной
  // пласти боковины ящика).
  z?: number;
  // У планки петли: id петли на двери, за которой планка идёт — меняют
  // петли, калькулятор двигает и планки. У ряда в пласть на боковине: id
  // конфирмата, шканта или эксцентрика на полке, крыше или дне — ответные
  // отверстия идут за ними.
  linkedFrom?: string;
  // Только у связанного ряда на боковине: на сколько мм соседняя деталь
  // отступает от заднего края боковины (уже боковины — стоит вровень
  // с передним краем).
  linkShift?: number;
  // Только у петли, когда боковины нет в заказе: уже есть, сверлят сами
  // или добавят позже — чтобы неполный заказ был виден, а не забыт.
  partner?: "made" | "self" | "later";
  // Места вдоль края, расставленные вручную (мм от начала края): одно
  // место сдвинули — например, петлю от полки, — остальные не двигаются.
  // Нет — места идут ровно от «от угла» до «от угла».
  places?: number[];
  // Модель из каталога: у петли (hinge-models.ts) к чашке добавляются
  // отверстия под крепёж, у эксцентрика (connector-models.ts) — его размеры.
  model?: string;
  // Только у направляющих: где кернения по глубине, мм от переднего края,
  // по каталогу производителя (Hettich Quadro: 37 и 37 + b1). Нет —
  // 37 и дальше по сетке 32 мм в пределах длины.
  depths?: number[];
};

export type PartHole =
  | {
      kind: "face";
      x: number;
      y: number;
      diameter: number;
      depth: number;
      // Сверлится с обратной стороны детали (вид всё равно на лицевую).
      back?: boolean;
      // Корпус стяжки без канала (Hettich VB 35): чуть выходит в торец,
      // чтобы вошла головка дюбеля, — так и задумано.
      opensEdge?: boolean;
    }
  | {
      kind: "edge";
      side: PartSide;
      // Положение вдоль стороны: x для top/bottom, y для left/right.
      position: number;
      diameter: number;
      depth: number;
      // Высота от лицевой пласти; нет — посередине толщины.
      z?: number;
    };

export type HardwareField = "count" | "offset" | "indent" | "spacing";

type HardwareDefinition = {
  label: string;
  hint: string;
  // Подписи групп отверстий.
  holeLabels: string[];
  defaults: Omit<HardwareItem, "id" | "kind" | "side">;
  fields: HardwareField[];
};

export const HARDWARE: Record<HardwareKind, HardwareDefinition> = {
  minifix: {
    label: "Эксцентрик (минификс)",
    hint: "Корпус эксцентрика в пласть и канал под шток в торец.",
    holeLabels: ["Корпус в пласть", "Под шток в торец"],
    defaults: {
      count: 2,
      offset: 50,
      indent: 34,
      spacing: 0,
      mirror: false,
      edge: false,
      holes: [
        { diameter: 15, depth: 13 },
        { diameter: 8, depth: 34 },
      ],
    },
    fields: ["count", "offset", "indent"],
  },
  faceRow: {
    label: "Шток, конфирмат, шкант в пласть",
    hint: "Ряд отверстий в пласти на расстоянии от края — там, где встаёт соседняя деталь.",
    holeLabels: ["Отверстие в пласть"],
    defaults: {
      count: 2,
      offset: 50,
      indent: 8,
      spacing: 0,
      mirror: false,
      edge: false,
      holes: [{ diameter: 7, depth: 16 }],
    },
    fields: ["count", "offset", "indent"],
  },
  confirmatEdge: {
    label: "Конфирмат в торец",
    hint: "Отверстие под конфирмат в торце детали.",
    holeLabels: ["В торец"],
    defaults: {
      count: 2,
      offset: 50,
      indent: 0,
      spacing: 0,
      mirror: false,
      edge: false,
      holes: [{ diameter: 5, depth: 50 }],
    },
    fields: ["count", "offset"],
  },
  dowelEdge: {
    label: "Шкант в торец",
    hint: "Отверстие под шкант в торце детали.",
    holeLabels: ["В торец"],
    defaults: {
      count: 2,
      offset: 32,
      indent: 0,
      spacing: 0,
      mirror: false,
      edge: false,
      holes: [{ diameter: 8, depth: 30 }],
    },
    fields: ["count", "offset"],
  },
  shelfPins: {
    label: "Полкодержатели",
    hint: "Ряд отверстий с шагом вдоль края.",
    holeLabels: ["Отверстие"],
    defaults: {
      count: 5,
      offset: 200,
      indent: 37,
      spacing: 32,
      mirror: true,
      edge: false,
      holes: [{ diameter: 5, depth: 12 }],
    },
    fields: ["count", "offset", "indent", "spacing"],
  },
  hinge: {
    label: "Петля",
    hint: "Чашка петли Ø35 у края фасада. Ответную планку на боковину — пунктом «Планка петли».",
    holeLabels: ["Чашка", "Под крепёж (если выбрана модель)"],
    defaults: {
      count: 2,
      offset: 100,
      indent: 22.5,
      spacing: 0,
      mirror: false,
      edge: false,
      // Второе — кернения под саморезы петли: только если выбрана модель.
      holes: [
        { diameter: 35, depth: 13 },
        { diameter: 3, depth: 5 },
      ],
    },
    fields: ["count", "offset", "indent"],
  },
  // Ответная (монтажная) планка петли на боковине: система 32 — два
  // кернения Ø3 под саморезы на 37 мм от переднего края, ±16 мм от оси петли.
  // Места ставятся так же, как петли на фасаде (тот же отступ и количество).
  hingePlate: {
    label: "Планка петли (на боковину)",
    hint: "Два кернения Ø3 под саморезы ответной планки петли: 37 мм от переднего края, шаг 32 мм. Отступ и количество — как у петель на фасаде.",
    holeLabels: ["Кернение"],
    defaults: {
      count: 2,
      offset: 100,
      indent: 37,
      spacing: 32,
      mirror: false,
      edge: false,
      holes: [{ diameter: 3, depth: 5 }],
    },
    fields: ["count", "offset", "indent", "spacing"],
  },
  handle: {
    label: "Ручка",
    hint: "Два сквозных отверстия на межосевом расстоянии.",
    holeLabels: ["Отверстие"],
    defaults: {
      count: 1,
      offset: 0,
      indent: 50,
      spacing: 128,
      mirror: false,
      edge: false,
      holes: [{ diameter: 5, depth: 0 }],
    },
    fields: ["offset", "indent", "spacing"],
  },
  // Направляющие ящика на боковине: на высоте ящика (места вдоль
  // переднего края), кернения под саморезы — первое на 37 мм от переднего
  // края, дальше по системе 32 в пределах длины направляющей.
  slide: {
    label: "Направляющие ящика (на боковину)",
    hint: "Кернения Ø3 под саморезы направляющей: первое 37 мм от переднего края, дальше по системе 32 до конца направляющей.",
    holeLabels: ["Кернение"],
    defaults: {
      count: 1,
      offset: 0,
      indent: 37,
      spacing: 450,
      mirror: false,
      edge: false,
      holes: [{ diameter: 3, depth: 5 }],
    },
    fields: ["count", "offset", "indent", "spacing"],
  },
  // Фурнитура с двумя отверстиями в торец по одной оси: скрытый
  // полкодержатель Italiana Ferramenta KINTAI — Ø15 × 15 и дальше Ø8 до 37,
  // ось в 6 мм от низа полки (z — от лицевой пласти, у полки это верх).
  edgeFitting: {
    label: "Скрытый полкодержатель в торец",
    hint: "Italiana Ferramenta KINTAI: в торце полки Ø15 × 15 и дальше Ø8 до 37 мм, ось в 6 мм от низа полки.",
    holeLabels: ["Выборка в торец", "Канал в торец"],
    defaults: {
      count: 2,
      offset: 50,
      indent: 0,
      spacing: 0,
      mirror: true,
      edge: false,
      holes: [
        { diameter: 15, depth: 15 },
        { diameter: 8, depth: 37 },
      ],
      model: "if-kintai",
    },
    fields: ["count", "offset"],
  },
  hole: {
    label: "Отверстие",
    hint: "Любое отверстие: диаметр, глубина, место.",
    holeLabels: ["Отверстие"],
    defaults: {
      count: 1,
      offset: 0,
      indent: 50,
      spacing: 0,
      mirror: false,
      edge: false,
      holes: [{ diameter: 8, depth: 13 }],
    },
    fields: ["count", "offset", "indent"],
  },
  bazis: {
    label: "Присадка из проекта Базиса",
    hint: "Отверстия на тех местах, где их поставил конструктор в Базисе.",
    holeLabels: [],
    defaults: {
      count: 0,
      offset: 0,
      indent: 0,
      spacing: 0,
      mirror: false,
      edge: false,
      holes: [],
    },
    fields: [],
  },
};

export const HARDWARE_KINDS = Object.keys(HARDWARE) as HardwareKind[];

export const FIELD_LABELS: Record<HardwareField, string> = {
  count: "Сколько, шт.",
  offset: "Отступ от концов, мм",
  indent: "От края, мм",
  spacing: "Шаг / межосевое, мм",
};

export const SIDE_LABELS: Record<PartSide, string> = {
  top: "верхний край",
  bottom: "нижний край",
  left: "левый край",
  right: "правый край",
};

const OPPOSITE: Record<PartSide, PartSide> = {
  top: "bottom",
  bottom: "top",
  left: "right",
  right: "left",
};

export function createHardware(
  kind: HardwareKind,
  side: PartSide,
): HardwareItem {
  const { defaults } = HARDWARE[kind];
  return {
    id: `hw-${Math.random().toString(36).slice(2, 9)}`,
    kind,
    side,
    ...defaults,
    holes: defaults.holes.map((hole) => ({ ...hole })),
  };
}

function sideLength(side: PartSide, length: number, width: number) {
  return side === "top" || side === "bottom" ? length : width;
}

// Места вдоль стороны: одно — по центру (или на отступе), несколько —
// равномерно от отступа до отступа; у полкодержателей — с шагом.
/** Можно ли у этой фурнитуры двигать места по одному. */
export function hasOwnPlaces(item: HardwareItem) {
  return item.kind !== "shelfPins" && item.kind !== "bazis";
}

/** Где места фурнитуры вдоль её края, мм от начала края. */
export function placesAlong(
  item: HardwareItem,
  length: number,
  width: number,
): number[] {
  return positionsAlong(item, sideLength(item.side, length, width));
}

/**
 * Сдвинуть одно место: остальные остаются где были. Возвращает правку
 * фурнитуры — места становятся «ручными».
 */
export function movePlace(
  item: HardwareItem,
  length: number,
  width: number,
  index: number,
  position: number,
): Pick<HardwareItem, "places" | "count"> {
  const available = sideLength(item.side, length, width);
  const places = positionsAlong(item, available).slice();
  places[index] = Math.min(available, Math.max(0, Math.round(position)));
  return { places, count: places.length };
}

function positionsAlong(item: HardwareItem, available: number) {
  const count = Math.max(1, Math.min(200, Math.round(item.count)));

  if (item.places?.length && hasOwnPlaces(item)) return item.places.slice();

  if (item.kind === "shelfPins") {
    return Array.from(
      { length: count },
      (_, index) => item.offset + index * item.spacing,
    );
  }
  if (count === 1) return [item.offset > 0 ? item.offset : available / 2];
  const first = item.offset;
  const last = available - item.offset;
  return Array.from(
    { length: count },
    (_, index) => first + ((last - first) * index) / (count - 1),
  );
}

function facePoint(
  side: PartSide,
  along: number,
  indent: number,
  length: number,
  width: number,
) {
  switch (side) {
    case "bottom":
      return { x: along, y: indent };
    case "top":
      return { x: along, y: width - indent };
    case "left":
      return { x: indent, y: along };
    case "right":
      return { x: length - indent, y: along };
  }
}

function holesForSide(
  item: HardwareItem,
  side: PartSide,
  length: number,
  width: number,
  thickness: number,
): PartHole[] {
  const available = sideLength(side, length, width);
  const along = positionsAlong(item, available);
  const [first, second] = item.holes;
  const holes: PartHole[] = [];
  const face = (position: number, spec: HoleSpec, indent = item.indent) => {
    const point = facePoint(side, position, indent, length, width);
    holes.push({
      kind: "face",
      ...point,
      diameter: spec.diameter,
      // Глубина 0 или больше толщины — сквозное.
      depth: spec.depth > 0 ? Math.min(spec.depth, thickness) : thickness,
      ...(item.back ? { back: true } : {}),
      ...(item.kind === "minifix" && item.holes.length === 1
        ? { opensEdge: true }
        : {}),
    });
  };
  const edge = (position: number, spec: HoleSpec) => {
    holes.push({
      kind: "edge",
      side,
      position,
      diameter: spec.diameter,
      depth: spec.depth,
      ...(item.z !== undefined && item.z > 0 && item.z < thickness
        ? { z: item.z }
        : {}),
    });
  };

  for (const position of along) {
    switch (item.kind) {
      case "minifix":
        face(position, first);
        if (second) edge(position, second);
        break;
      case "confirmatEdge":
      case "dowelEdge":
        edge(position, first);
        break;
      case "edgeFitting": {
        // Ось — от нижней пласти по модели (у полки низ — обратная
        // пласть), если высоту не поставили вручную.
        const model = edgeFittingModel(item.model);
        const z =
          item.z ?? (model ? thickness - model.axisFromBottom : undefined);
        for (const spec of item.holes) {
          holes.push({
            kind: "edge",
            side,
            position,
            diameter: spec.diameter,
            depth: spec.depth,
            ...(z !== undefined && z > 0 && z < thickness ? { z } : {}),
          });
        }
        break;
      }
      case "handle":
      case "hingePlate":
        face(position - item.spacing / 2, first);
        face(position + item.spacing / 2, first);
        break;
      case "hole":
        if (item.edge) edge(position, first);
        else face(position, first);
        break;
      case "slide":
        for (const depth of slideHoleDepths(item)) {
          face(position, first, depth);
        }
        break;
      case "hinge": {
        face(position, first);
        // Крепёж петли — по схеме модели: два отверстия вдоль края, чуть
        // дальше от края, чем чашка.
        const model = hingeModel(item.model);
        if (model && second && second.diameter > 0) {
          const { spacing, offset } = model.pattern;
          face(position - spacing / 2, second, item.indent + offset);
          face(position + spacing / 2, second, item.indent + offset);
        }
        break;
      }
      default:
        face(position, first);
    }
  }

  return holes;
}

/**
 * Где по глубине кернения направляющей: первое на «от края» (37), дальше
 * по сетке 32 мм — середина и последнее, что помещается в длину NL
 * (до конца направляющей не меньше 13 мм).
 */
export function slideHoleDepths(item: HardwareItem) {
  if (item.depths?.length) return item.depths.slice();
  const first = item.indent;
  const steps = Math.floor((item.spacing - first - 13) / 32);
  if (!(steps > 0)) return [first];
  const middle = Math.round(steps / 2);
  return [...new Set([0, middle, steps])].map((step) => first + step * 32);
}

function isInside(hole: PartHole, length: number, width: number) {
  if (!(hole.diameter > 0 && hole.depth > 0)) return false;
  if (hole.kind === "face") {
    // Корпус VB 35 выходит в торец до 1 мм — это нормально.
    const radius = hole.diameter / 2 - (hole.opensEdge ? 1 : 0);
    return (
      hole.x - radius >= -0.01 &&
      hole.y - radius >= -0.01 &&
      hole.x + radius <= length + 0.01 &&
      hole.y + radius <= width + 0.01
    );
  }
  const available = sideLength(hole.side, length, width);
  return hole.position > 0 && hole.position < available;
}

// Отверстия фурнитуры, которые не помещаются на детали. Их не сверлят,
// но чертёж показывает их красным, чтобы было видно, что пошло не так.
export function outsideHoles(
  item: HardwareItem,
  length: number,
  width: number,
  thickness: number,
): PartHole[] {
  if (item.kind === "bazis" || !(length > 0 && width > 0)) return [];
  const safeThickness = thickness > 0 ? thickness : 16;
  const sides = item.mirror ? [item.side, OPPOSITE[item.side]] : [item.side];
  return sides
    .flatMap((side) => holesForSide(item, side, length, width, safeThickness))
    .filter(
      (hole) =>
        hole.diameter > 0 && hole.depth > 0 && !isInside(hole, length, width),
    );
}

// Все отверстия детали из её фурнитуры. Отверстия, которые выходят за
// деталь, отбрасываются: их не просверлить.
export function hardwareHoles(
  items: HardwareItem[] | undefined,
  length: number,
  width: number,
  thickness: number,
): PartHole[] {
  if (!items?.length || !(length > 0 && width > 0)) return [];
  const safeThickness = thickness > 0 ? thickness : 16;

  return items.flatMap((item) => {
    // Отверстия из Базиса уже стоят на своих местах.
    if (item.kind === "bazis") {
      return (item.points ?? []).filter((hole) =>
        isInside(hole, length, width),
      );
    }
    const sides = item.mirror ? [item.side, OPPOSITE[item.side]] : [item.side];
    return sides
      .flatMap((side) => holesForSide(item, side, length, width, safeThickness))
      .filter((hole) => isInside(hole, length, width));
  });
}

export function holesToDrillCounts(holes: PartHole[]): DrillCounts {
  const counts: DrillCounts = {};
  for (const hole of holes) {
    const key = String(Math.round(hole.diameter * 10) / 10);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

export function mergeDrillCounts(...parts: Array<DrillCounts | undefined>) {
  const merged: DrillCounts = {};
  for (const part of parts) {
    for (const [key, count] of Object.entries(part ?? {})) {
      merged[key] = (merged[key] ?? 0) + count;
    }
  }
  return merged;
}

const SIDES_SET = new Set<string>(["top", "right", "bottom", "left"]);

function sanitizePoints(value: unknown): PartHole[] {
  if (!Array.isArray(value)) return [];
  const finite = (input: unknown): input is number =>
    typeof input === "number" && Number.isFinite(input);
  return value.flatMap((raw): PartHole[] => {
    if (!raw || typeof raw !== "object") return [];
    const hole = raw as Record<string, unknown>;
    if (!finite(hole.diameter) || !finite(hole.depth)) return [];
    if (hole.kind === "face" && finite(hole.x) && finite(hole.y)) {
      return [
        {
          kind: "face",
          x: hole.x,
          y: hole.y,
          diameter: hole.diameter,
          depth: hole.depth,
          ...(hole.back === true ? { back: true } : {}),
        },
      ];
    }
    if (
      hole.kind === "edge" &&
      typeof hole.side === "string" &&
      SIDES_SET.has(hole.side) &&
      finite(hole.position)
    ) {
      return [
        {
          kind: "edge",
          side: hole.side as PartSide,
          position: hole.position,
          diameter: hole.diameter,
          depth: hole.depth,
          ...(finite(hole.z) ? { z: hole.z } : {}),
        },
      ];
    }
    return [];
  });
}

// Черновик калькулятора хранится в браузере: проверяем, что прочитали.
export function sanitizeHardware(value: unknown): HardwareItem[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const number = (input: unknown, fallback: number) =>
    typeof input === "number" && Number.isFinite(input) ? input : fallback;
  const items = value.flatMap((raw): HardwareItem[] => {
    if (!raw || typeof raw !== "object") return [];
    const item = raw as Record<string, unknown>;
    const kind = item.kind as HardwareKind;
    const side = item.side as PartSide;
    if (!HARDWARE[kind] || !(side in OPPOSITE)) return [];
    const defaults = HARDWARE[kind].defaults;
    const holes = Array.isArray(item.holes)
      ? defaults.holes.map((spec, index) => {
          const hole = (item.holes as unknown[])[index] as
            | Record<string, unknown>
            | undefined;
          return {
            diameter: number(hole?.diameter, spec.diameter),
            depth: number(hole?.depth, spec.depth),
          };
        })
      : defaults.holes.map((hole) => ({ ...hole }));
    return [
      {
        id:
          typeof item.id === "string" ? item.id : createHardware(kind, side).id,
        kind,
        ...(kind==="hole" && (item.manual==="punch"||item.manual==="hole") ? {manual:item.manual}:{}),
        side,
        count: number(item.count, defaults.count),
        offset: number(item.offset, defaults.offset),
        indent: number(item.indent, defaults.indent),
        spacing: number(item.spacing, defaults.spacing),
        mirror: item.mirror === true,
        edge: item.edge === true,
        holes,
        ...(kind === "bazis" ? { points: sanitizePoints(item.points) } : {}),
        ...(item.back === true && kind !== "bazis" ? { back: true } : {}),
        ...(typeof item.z === "number" && Number.isFinite(item.z) && item.z > 0
          ? { z: item.z }
          : {}),
        ...(kind === "hinge" &&
        (item.partner === "made" ||
          item.partner === "self" ||
          item.partner === "later")
          ? { partner: item.partner }
          : {}),
        ...(Array.isArray(item.places) &&
        item.places.length > 0 &&
        item.places.length <= 200 &&
        item.places.every(
          (place) => typeof place === "number" && Number.isFinite(place),
        ) &&
        kind !== "shelfPins" &&
        kind !== "bazis"
          ? {
              places: (item.places as number[]).slice(),
              count: (item.places as number[]).length,
            }
          : {}),
        ...((kind === "hingePlate" || kind === "faceRow") &&
        typeof item.linkedFrom === "string"
          ? { linkedFrom: item.linkedFrom }
          : {}),
        ...(kind === "faceRow" &&
        typeof item.linkedFrom === "string" &&
        typeof item.linkShift === "number" &&
        Number.isFinite(item.linkShift)
          ? { linkShift: item.linkShift }
          : {}),
        ...(kind === "slide" &&
        Array.isArray(item.depths) &&
        item.depths.length > 0 &&
        item.depths.length <= 20 &&
        item.depths.every(
          (depth) => typeof depth === "number" && Number.isFinite(depth),
        )
          ? { depths: (item.depths as number[]).slice() }
          : {}),
        ...(typeof item.model === "string" &&
        ((kind === "hinge" && hingeModel(item.model)) ||
          (kind === "minifix" && connectorModel(item.model)) ||
          (kind === "edgeFitting" && edgeFittingModel(item.model)))
          ? { model: item.model }
          : {}),
      },
    ];
  });
  return items.length ? items : undefined;
}

// Поворот детали на 90° при раскрое («Повернуть 90°»): точка (x, y)
// детали длиной length переходит в (y, length - x), стороны — как у кромки.
const ROTATED_SIDE: Record<PartSide, PartSide> = {
  top: "right",
  right: "bottom",
  bottom: "left",
  left: "top",
};

export function rotateHoles(holes: PartHole[], length: number): PartHole[] {
  return holes.map((hole) => {
    if (hole.kind === "face") {
      return { ...hole, x: hole.y, y: length - hole.x };
    }
    const side = ROTATED_SIDE[hole.side];
    // Вдоль верхней/нижней стороны позиция — x, вдоль левой/правой — y.
    const position =
      hole.side === "top" || hole.side === "bottom"
        ? length - hole.position
        : hole.position;
    return { ...hole, side, position };
  });
}

const round = (value: number) => String(Math.round(value * 100) / 100);

// Программа станка для GibLab (XNC): присадка в пласть с лицевой стороны
// и в торцы. Формат тот же, что пишет выгрузка Базиса. У GibLab начало
// координат в левом верхнем углу и y идёт вниз (bt — верхний торец,
// y = 0), поэтому y переворачивается.
export function buildDrillingProgram(
  holes: PartHole[],
  length: number,
  width: number,
  thickness: number,
) {
  const tools = new Map<string, number>();
  let body = "";
  let through = false;

  for (const hole of holes) {
    if (hole.kind === "face" && hole.back) continue;
    if (hole.kind === "face") {
      const isThrough = hole.depth >= thickness - 0.05;
      const name = `Bore${isThrough ? "Th" : ""}${round(hole.diameter)}`;
      through ||= isThrough;
      tools.set(name, hole.diameter);
      body += `<bf x="${round(hole.x)}" y="${round(width - hole.y)}" dp="${isThrough ? "throughBoreDepth" : round(hole.depth)}" name="${name}"/>`;
      continue;
    }
    const name = `Bore${round(hole.diameter)}`;
    tools.set(name, hole.diameter);
    const centered = hole.z === undefined;
    const z = round(hole.z ?? thickness / 2);
    const tag = { top: "bt", bottom: "bb", left: "bl", right: "br" }[hole.side];
    const alongX = hole.side === "top" || hole.side === "bottom";
    const position = alongX ? hole.position : width - hole.position;
    body += `<${tag} ver="2" ${alongX ? "x" : "y"}="${round(position)}" z="${z}" dp="${round(hole.depth)}" m="${centered}" name="${name}"/>`;
  }

  const toolsXml = [...tools.entries()]
    .map(([name, diameter]) => `<tool name="${name}" d="${round(diameter)}" />`)
    .join("");
  const vars = through
    ? `<var comment="Глубина сквозного отверстия" name="throughBoreDepth" type="double" expr="dz+2"/>`
    : "";

  return `<?xml version="1.0" encoding="UTF-8"?><program dx="${round(length)}" dy="${round(width)}" dz="${round(thickness)}">${toolsXml}${vars}${body}</program>`;
}

// Отверстия с обратной стороны детали: вторая программа (side="2"),
// координаты те же, что у лицевой, как в выгрузке Базиса. Нет таких —
// null.
export function buildBackDrillingProgram(
  holes: PartHole[],
  length: number,
  width: number,
  thickness: number,
) {
  const back = holes.filter((hole) => hole.kind === "face" && hole.back);
  if (back.length === 0) return null;
  return buildDrillingProgram(
    back.map((hole) => ({ ...hole, back: false })),
    length,
    width,
    thickness,
  );
}

// Отверстия фурнитуры, у которых в прайсе своя цена за отверстие:
// корпус минификса Ø15 (отверстие под шток в торец — по диаметру),
// конфирмат и шкант в торец, наметки под саморезы планки петли («сверление
// под метку»). Остальные считаются по диаметру.
export function hardwareWorkHoles(
  items: HardwareItem[] | undefined,
  length: number,
  width: number,
  thickness: number,
): HardwareWorkHoles[] {
  const counts = new Map<string, HardwareWorkHoles>();
  for (const item of items ?? []) {
    const key =
      item.kind === "minifix"
        ? "minifixHoles"
        : item.kind === "confirmatEdge"
          ? "confirmatHoles"
          : item.kind === "dowelEdge"
            ? "dowelHoles"
            : item.kind === "hingePlate" ||
                item.kind === "hinge" ||
                item.kind === "slide" || item.manual==="punch"
              ? "markHoles"
              : null;
    if (!key) continue;
    for (const hole of hardwareHoles([item], length, width, thickness)) {
      // У петли кернением считаются только отверстия под крепёж.
      if (item.kind === "hinge" && hole.diameter > 5) continue;
      // У минификса своя цена только у корпуса в пласти.
      if (item.kind === "minifix" && hole.kind !== "face") continue;
      const diameter = Math.round(hole.diameter * 10) / 10;
      const id = `${key}:${diameter}`;
      const entry = counts.get(id) ?? { key, diameter, holes: 0 };
      entry.holes += 1;
      counts.set(id, entry);
    }
  }
  return [...counts.values()];
}

/** Планка на боковину под петли двери: то же число и те же места. */
export function plateForHinge(hinge: HardwareItem): HardwareItem {
  return {
    ...createHardware("hingePlate", "top"),
    count: hinge.count,
    offset: hinge.offset,
    ...(hinge.places ? { places: hinge.places.slice() } : {}),
    linkedFrom: hinge.id,
  };
}

/**
 * Петли на детали поменялись — планки на других деталях, связанные с
 * ними, встают так же. Вернёт те же объекты, если менять нечего.
 */
export function syncLinkedPlates(
  items: HardwareItem[] | undefined,
  hinges: HardwareItem[],
): HardwareItem[] | undefined {
  if (!items?.length) return items;
  let changed = false;
  const next = items.map((item) => {
    if (item.kind !== "hingePlate" || !item.linkedFrom) return item;
    const hinge = hinges.find((entry) => entry.id === item.linkedFrom);
    if (!hinge) return item;
    if (
      item.count === hinge.count &&
      item.offset === hinge.offset &&
      samePlaces(item.places, hinge.places)
    ) {
      return item;
    }
    changed = true;
    const { places: _old, ...rest } = item;
    void _old;
    return {
      ...rest,
      count: hinge.count,
      offset: hinge.offset,
      ...(hinge.places ? { places: hinge.places.slice() } : {}),
    };
  });
  return changed ? next : items;
}

export function samePlaces(a: number[] | undefined, b: number[] | undefined) {
  if (!a?.length && !b?.length) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((value, index) => value === b[index]);
}

// Связь «крепёж в торец → боковина»: конфирмат, шкант, эксцентрик или
// скрытый полкодержатель на полке, крыше, дне — и ответный ряд отверстий
// в пласти боковины на тех же местах.

export const LINKABLE_KINDS = new Set<HardwareKind>([
  "confirmatEdge",
  "dowelEdge",
  "minifix",
  "edgeFitting",
]);

export function isLinkable(item: HardwareItem) {
  return LINKABLE_KINDS.has(item.kind);
}

/** Ответное отверстие в боковине под крепёж из торца соседней детали. */
export function partnerHole(item: HardwareItem): HoleSpec {
  switch (item.kind) {
    // Конфирмат проходит боковину насквозь: Ø7 под тело винта.
    case "confirmatEdge":
      return { diameter: 7, depth: 0 };
    case "dowelEdge":
      return { diameter: item.holes[0]?.diameter ?? 8, depth: 12 };
    case "minifix":
      return {
        ...(connectorModel(item.model)?.partner ?? { diameter: 5, depth: 12 }),
      };
    case "edgeFitting":
      return {
        ...(edgeFittingModel(item.model)?.partner ?? {
          diameter: 5,
          depth: 12,
        }),
      };
    default:
      return { diameter: 5, depth: 12 };
  }
}

/** Ось крепежа от нижней пласти детали, мм: обычно середина толщины. */
export function axisFromBottom(item: HardwareItem, thickness: number) {
  const t = thickness > 0 ? thickness : 16;
  if (item.kind === "edgeFitting") {
    const model = edgeFittingModel(item.model);
    if (item.z !== undefined && item.z > 0 && item.z < t) return t - item.z;
    if (model) return model.axisFromBottom;
  }
  if (item.z !== undefined && item.z > 0 && item.z < t) return t - item.z;
  return t / 2;
}

export type ConnectorLink = {
  /** Где стоит соседняя деталь на боковине. */
  at: "bottom" | "top" | "height";
  /** Для «height»: от нижнего торца боковины до низа детали, мм. */
  height: number;
  /** На сколько деталь отступает от заднего края боковины, мм. */
  shift: number;
};

/**
 * Ряд в пласть боковины под крепёж соседней детали. thickness — толщина
 * соседней детали,
 * places — места крепежа вдоль её края (мм от заднего края).
 */
export function partnerRow(
  source: HardwareItem,
  places: number[],
  link: ConnectorLink,
  thickness: number,
): HardwareItem {
  const t = thickness > 0 ? thickness : 16;
  const axis = axisFromBottom(source, t);
  const round = (value: number) => Math.round(value * 10) / 10;
  // Крыша — от верхнего торца боковины («к крыше»), остальное — от нижнего.
  const top = link.at === "top";
  const indent = top
    ? round(t - axis)
    : round((link.at === "bottom" ? 0 : link.height) + axis);
  const shifted = places.map((place) => round(place + link.shift));
  return {
    ...createHardware("faceRow", top ? "right" : "left"),
    count: shifted.length,
    offset: shifted[0] ?? 0,
    indent,
    places: shifted,
    holes: [partnerHole(source)],
    linkedFrom: source.id,
    ...(link.shift ? { linkShift: link.shift } : {}),
  };
}

/**
 * Поставить ответный ряд на боковину: обычный ряд на том же месте и тем же
 * диаметром (из «Что за деталь?») заменяется, прежний ряд этой связи тоже.
 */
export function withPartnerRow(
  items: HardwareItem[] | undefined,
  row: HardwareItem,
): HardwareItem[] {
  const diameter = row.holes[0]?.diameter;
  return [
    ...(items ?? []).filter(
      (item) =>
        item.linkedFrom !== row.linkedFrom &&
        !(
          item.kind === "faceRow" &&
          !item.linkedFrom &&
          !item.mirror &&
          item.side === row.side &&
          Math.abs(item.indent - row.indent) <= 1.5 &&
          item.holes[0]?.diameter === diameter
        ),
    ),
    row,
  ];
}

export type LinkSource = { places: number[]; partner: HoleSpec };

/**
 * Крепёж на соседних деталях поменялся — ответные ряды на боковинах встают
 * так же. sources: id крепежа → его места и ответное отверстие. Вернёт тот
 * же массив, если менять нечего.
 */
export function syncLinkedRows(
  items: HardwareItem[] | undefined,
  sources: Map<string, LinkSource>,
): HardwareItem[] | undefined {
  if (!items?.length) return items;
  let changed = false;
  const next = items.map((item) => {
    if (item.kind !== "faceRow" || !item.linkedFrom) return item;
    const source = sources.get(item.linkedFrom);
    if (!source) return item;
    const shift = item.linkShift ?? 0;
    const places = source.places.map(
      (place) => Math.round((place + shift) * 10) / 10,
    );
    const hole = item.holes[0];
    if (
      samePlaces(item.places, places) &&
      hole?.diameter === source.partner.diameter &&
      hole?.depth === source.partner.depth
    ) {
      return item;
    }
    changed = true;
    return {
      ...item,
      places,
      count: places.length,
      offset: places[0] ?? item.offset,
      holes: [{ ...source.partner }],
    };
  });
  return changed ? next : items;
}

/** Места крепежа деталей, к которым можно привязать боковину. */
export function linkSources(
  rows: Array<{
    hardware?: HardwareItem[];
    length: number;
    width: number;
  }>,
): Map<string, LinkSource> {
  const sources = new Map<string, LinkSource>();
  for (const row of rows) {
    for (const item of row.hardware ?? []) {
      if (!isLinkable(item)) continue;
      sources.set(item.id, {
        places: placesAlong(item, row.length, row.width),
        partner: partnerHole(item),
      });
    }
  }
  return sources;
}
