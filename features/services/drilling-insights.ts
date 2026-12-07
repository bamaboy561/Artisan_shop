// Присадка обычными словами и проверки: что стоит на детали и где может
// быть ошибка. Используется в окне присадки калькулятора.

import {
  HARDWARE,
  SIDE_LABELS,
  type HardwareItem,
  type PartHole,
  type PartSide,
} from "./drilling-hardware";
import { edgeName, type PartRole } from "./drilling-templates";

const OPPOSITE: Record<PartSide, PartSide> = {
  top: "bottom",
  bottom: "top",
  left: "right",
  right: "left",
};

const fmt = (value: number) =>
  String(Math.round(value * 10) / 10).replace(".", ",");

function plural(count: number, one: string, few: string, many: string) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function isEdgeOnly(item: HardwareItem) {
  return (
    item.kind === "confirmatEdge" ||
    item.kind === "dowelEdge" ||
    (item.kind === "hole" && item.edge)
  );
}

/** Сколько отверстий должно получиться, если всё помещается на детали. */
export function expectedHoles(item: HardwareItem) {
  if (item.kind === "bazis") return item.points?.length ?? 0;
  const places = Math.max(1, Math.min(200, Math.round(item.count)));
  // Отверстие без диаметра или в торец без глубины не сверлится.
  const valid = (index: number, edge: boolean) => {
    const hole = item.holes[index];
    return Boolean(hole && hole.diameter > 0 && (hole.depth > 0 || !edge));
  };
  let perPlace: number;
  if (item.kind === "minifix") {
    perPlace = Number(valid(0, false)) + Number(valid(1, true));
  } else if (item.kind === "handle" || item.kind === "hingePlate") {
    perPlace = valid(0, false) ? 2 : 0;
  } else {
    perPlace = Number(valid(0, isEdgeOnly(item)));
  }
  return places * perPlace * (item.mirror ? 2 : 1);
}

/**
 * Фурнитура одной фразой: «2 места у края «к дну»: 50 мм от углов,
 * 34 мм от края до центра».
 */
export function describeItem(item: HardwareItem, role: PartRole | undefined) {
  if (item.kind === "bazis") return "";
  const name = (side: PartSide) =>
    `«${edgeName(side, role, SIDE_LABELS).replace(" край", "")}»`;
  const count = Math.max(1, Math.round(item.count));
  const where = item.mirror
    ? `у краёв ${name(item.side)} и ${name(OPPOSITE[item.side])}`
    : `у края ${name(item.side)}`;
  const parts: string[] = [];

  if (item.kind === "shelfPins") {
    parts.push(
      `${count} ${plural(count, "отверстие", "отверстия", "отверстий")} в ряд ${where}`,
    );
    parts.push(
      `первое — ${fmt(item.offset)} мм от угла, шаг ${fmt(item.spacing)}`,
    );
  } else if (count === 1) {
    parts.push(`одно место ${where}`);
    parts.push(
      item.offset > 0 ? `${fmt(item.offset)} мм от угла` : "посередине края",
    );
  } else {
    parts.push(`${count} ${plural(count, "место", "места", "мест")} ${where}`);
    parts.push(`крайние — ${fmt(item.offset)} мм от углов`);
  }

  if (isEdgeOnly(item)) {
    parts.push("сверлится в торец");
  } else if (HARDWARE[item.kind].fields.includes("indent")) {
    parts.push(`${fmt(item.indent)} мм от края до центра`);
  }
  if (item.kind === "handle" || item.kind === "hingePlate") {
    parts.push(`между отверстиями ${fmt(item.spacing)}`);
  }
  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1) + ".";
}

export type DrillingWarning = {
  itemId: string;
  text: string;
};

/**
 * Где может быть ошибка: отверстия не помещаются на детали, стоят почти
 * у самого края или налезают друг на друга.
 */
export function drillingWarnings(
  items: HardwareItem[],
  holesOf: (id: string) => PartHole[],
  length: number,
  width: number,
  labelOf: (item: HardwareItem) => string,
): DrillingWarning[] {
  const warnings: DrillingWarning[] = [];
  const faces: {
    item: HardwareItem;
    hole: Extract<PartHole, { kind: "face" }>;
  }[] = [];

  for (const item of items) {
    if (item.kind === "bazis") continue;
    const holes = holesOf(item.id);
    const lost = expectedHoles(item) - holes.length;
    if (lost > 0) {
      warnings.push({
        itemId: item.id,
        text: `${lost} ${plural(lost, "отверстие не помещается", "отверстия не помещаются", "отверстий не помещаются")} на детали и не будут просверлены. Уменьшите количество или отступ.`,
      });
    }
    let nearEdge: number | null = null;
    for (const hole of holes) {
      if (hole.kind !== "face") continue;
      faces.push({ item, hole });
      const radius = hole.diameter / 2;
      const gap = Math.min(
        hole.x - radius,
        hole.y - radius,
        length - hole.x - radius,
        width - hole.y - radius,
      );
      // Меньше 2 мм стенки до края — плита скалывается при сверлении.
      if (gap < 2 && (nearEdge === null || gap < nearEdge)) nearEdge = gap;
    }
    if (nearEdge !== null) {
      warnings.push({
        itemId: item.id,
        text: `Отверстие почти у самого края (стенка ${fmt(Math.max(0, nearEdge))} мм) — плита может сколоться. Увеличьте «от края до центра».`,
      });
    }
  }

  // Наложение отверстий разной фурнитуры.
  const reported = new Set<string>();
  for (let i = 0; i < faces.length; i += 1) {
    for (let j = i + 1; j < faces.length; j += 1) {
      const a = faces[i];
      const b = faces[j];
      if (a.item.id === b.item.id) continue;
      if (Boolean(a.hole.back) !== Boolean(b.hole.back)) continue;
      const distance = Math.hypot(a.hole.x - b.hole.x, a.hole.y - b.hole.y);
      if (distance >= (a.hole.diameter + b.hole.diameter) / 2) continue;
      const key = [a.item.id, b.item.id].sort().join("|");
      if (reported.has(key)) continue;
      reported.add(key);
      const text = `Налезает на «${labelOf(b.item)}». Сдвиньте одну из них.`;
      warnings.push({ itemId: a.item.id, text });
      warnings.push({
        itemId: b.item.id,
        text: `Налезает на «${labelOf(a.item)}». Сдвиньте одну из них.`,
      });
    }
  }
  return warnings;
}
