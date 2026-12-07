// Присадка обычными словами и проверки: что стоит на детали и где может
// быть ошибка. Используется в окне присадки калькулятора.

import {
  HARDWARE,
  SIDE_LABELS,
  outsideHoles,
  slideHoleDepths,
  type HardwareItem,
  type PartHole,
  type PartSide,
} from "./drilling-hardware";
import { edgeName, type PartRole } from "./drilling-templates";
import { connectorModel } from "./connector-models";
import {
  HINGE_MOUNT_LABELS,
  hingeModel,
  recommendedHinges,
} from "./hinge-models";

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
  } else if (item.kind === "slide") {
    perPlace = valid(0, false) ? slideHoleDepths(item).length : 0;
  } else if (item.kind === "hinge") {
    perPlace =
      Number(valid(0, false)) +
      (hingeModel(item.model) && valid(1, false) ? 2 : 0);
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

  if (item.kind === "slide") {
    const depths = slideHoleDepths(item);
    return `Направляющая ${fmt(item.spacing)} мм: ${count === 1 ? (item.offset > 0 ? `${fmt(item.offset)} мм от низа` : "посередине высоты") : `${count} ${plural(count, "ящик", "ящика", "ящиков")}, крайние — ${fmt(item.offset)} мм от низа и верха`}, кернения в ${depths.map(fmt).join(", ")} мм от переднего края.`;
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
  /** Какое поле поправить: на него ведёт кнопка «Исправить». */
  field?: "count" | "offset" | "indent" | "depth";
  /**
   * Насколько серьёзно: «error» — так сверлить нельзя (по умолчанию),
   * «check» — можно, но стоит проверить, «hint» — совет.
   */
  level?: "error" | "check" | "hint";
};

/** Ошибка, из-за которой деталь нельзя отдавать в станок. */
export const isDrillingError = (warning: DrillingWarning) =>
  (warning.level ?? "error") === "error";

// Группы отверстий фурнитуры: какая сверлится в пласть, какая в торец.
function holeGroups(item: HardwareItem) {
  const [first, second] = item.holes;
  const groups: { spec: NonNullable<typeof first>; edge: boolean }[] = [];
  if (!first) return groups;
  if (item.kind === "minifix") {
    groups.push({ spec: first, edge: false });
    if (second) groups.push({ spec: second, edge: true });
  } else if (item.kind === "hinge") {
    groups.push({ spec: first, edge: false });
    if (second && hingeModel(item.model)) {
      groups.push({ spec: second, edge: false });
    }
  } else {
    groups.push({ spec: first, edge: isEdgeOnly(item) });
  }
  return groups;
}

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
  thickness = 16,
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
      const missing = outsideHoles(item, length, width, thickness);
      // Не влезает поперёк края — виноват отступ «от края до центра».
      const across = missing.find((hole) => {
        if (hole.kind !== "face") return false;
        const r = hole.diameter / 2;
        return item.side === "left" || item.side === "right"
          ? hole.x - r < -0.01 || hole.x + r > length + 0.01
          : hole.y - r < -0.01 || hole.y + r > width + 0.01;
      });
      const what = `${lost} ${plural(lost, "отверстие не помещается", "отверстия не помещаются", "отверстий не помещаются")} на детали и не будут просверлены`;
      if (across && across.kind === "face") {
        const need = across.diameter / 2;
        warnings.push({
          itemId: item.id,
          field: "indent",
          text: `${what}: Ø${fmt(across.diameter)} при ${fmt(item.indent)} мм от края до центра вылезает за край. Нужно не меньше ${fmt(need)} мм.`,
        });
      } else {
        warnings.push({
          itemId: item.id,
          field: item.kind === "shelfPins" ? "count" : "offset",
          text: `${what} — выходят за край вдоль детали. Уменьшите количество или «от угла».`,
        });
      }
    }
    // Глубина: в пласть — не глубже плиты, в торец — не толще плиты.
    for (const { spec, edge } of holeGroups(item)) {
      if (!(spec.diameter > 0)) continue;
      if (!edge && spec.depth > thickness) {
        warnings.push({
          itemId: item.id,
          field: "depth",
          text: `Глубина ${fmt(spec.depth)} мм больше толщины плиты ${fmt(thickness)} мм — отверстие выйдет насквозь. Нужно сквозное — поставьте глубину 0, иначе уменьшите.`,
        });
      } else if (
        !edge &&
        spec.depth > 0 &&
        spec.depth > thickness - 2 &&
        spec.depth < thickness
      ) {
        warnings.push({
          itemId: item.id,
          field: "depth",
          level: "check",
          text: `Глубина ${fmt(spec.depth)} мм при плите ${fmt(thickness)} мм — с обратной стороны остаётся меньше 2 мм, может продавить.`,
        });
      } else if (edge && (thickness - spec.diameter) / 2 < 1) {
        warnings.push({
          itemId: item.id,
          field: "depth",
          text: `Ø${fmt(spec.diameter)} в торец плиты ${fmt(thickness)} мм не помещается — стенка меньше 1 мм. Нужна плита толще или отверстие меньше.`,
        });
      }
    }
    let nearEdge: number | null = null;
    for (const hole of holes) {
      if (hole.kind !== "face") continue;
      faces.push({ item, hole });
      if (hole.opensEdge) continue;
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
        level: "check",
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
      const distance = Math.hypot(a.hole.x - b.hole.x, a.hole.y - b.hole.y);
      if (distance >= (a.hole.diameter + b.hole.diameter) / 2) continue;
      // С разных пластей мешают только если вместе глубже плиты.
      if (Boolean(a.hole.back) !== Boolean(b.hole.back)) {
        if (a.hole.depth + b.hole.depth < thickness - 1) continue;
        const key = [a.item.id, b.item.id, "depth"].sort().join("|");
        if (reported.has(key)) continue;
        reported.add(key);
        warnings.push({
          itemId: a.item.id,
          text: `С обратной стороны в том же месте «${labelOf(b.item)}»: вместе ${fmt(a.hole.depth + b.hole.depth)} мм при плите ${fmt(thickness)} мм — отверстия встретятся. Сдвиньте одно или уменьшите глубину.`,
        });
        continue;
      }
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

/**
 * Фурнитура не на своей детали: планка петли на двери, чашка петли на
 * боковине, полкодержатели на фасаде. Это подсказка, а не запрет: бывает,
 * что так и нужно.
 */
export function roleWarnings(
  items: HardwareItem[],
  role: PartRole | undefined,
  thickness?: number,
): DrillingWarning[] {
  // Подсказки «не та деталь» — только если знаем, что за деталь.
  const known = Boolean(role) && role !== "other";
  const facade = role === "door" || role === "drawerFront";
  const warnings: DrillingWarning[] = [];
  for (const item of items) {
    if (known && item.kind === "hingePlate" && role !== "side") {
      warnings.push({
        itemId: item.id,
        level: "hint",
        text: facade
          ? "Планку петли ставят на боковину шкафа, напротив петли. На двери сверлят чашку петли Ø35."
          : "Планку петли обычно ставят на боковину, напротив петли двери.",
      });
    } else if (known && item.kind === "hinge" && !facade) {
      warnings.push({
        itemId: item.id,
        level: "hint",
        text: "Чашку петли Ø35 сверлят в двери. На боковину ставят «Планку петли».",
      });
    } else if (item.kind === "hinge" && hingeModel(item.model)) {
      const model = hingeModel(item.model)!;
      const c = item.indent - 17.5;
      if (c < model.c[0] - 0.01 || c > model.c[1] + 0.01) {
        warnings.push({
          itemId: item.id,
          field: "indent",
          level: "check",
          text: `У ${model.name} край чашки ставят в ${fmt(model.c[0])}–${fmt(model.c[1])} мм от края фасада, сейчас ${fmt(Math.max(0, c))} мм. От края до центра — ${fmt(model.c[0] + 17.5)}–${fmt(model.c[1] + 17.5)} мм.`,
        });
      }
    } else if (item.kind === "minifix" && connectorModel(item.model)) {
      const model = connectorModel(item.model)!;
      if (
        thickness &&
        (thickness < model.thickness[0] || thickness > model.thickness[1])
      ) {
        warnings.push({
          itemId: item.id,
          level: "check",
          text: `${model.name} рассчитан на плиту ${model.thickness[0] === model.thickness[1] ? fmt(model.thickness[0]) : `${fmt(model.thickness[0])}–${fmt(model.thickness[1])}`} мм, а деталь ${fmt(thickness)} мм.`,
        });
      }
    } else if (known && item.kind === "shelfPins" && facade) {
      warnings.push({
        itemId: item.id,
        level: "hint",
        text: "Полкодержатели ставят на боковины или перегородки, не на фасад.",
      });
    }
  }
  return warnings;
}

/** Сколько петель обычно ставят на такую дверь — если меньше, подсказка. */
export function hingeCountHint(
  item: HardwareItem,
  length: number,
  width: number,
): DrillingWarning | null {
  if (item.kind !== "hinge") return null;
  const height = item.side === "top" || item.side === "bottom" ? length : width;
  const need = recommendedHinges(height);
  if (Math.round(item.count) >= need) return null;
  return {
    itemId: item.id,
    field: "count",
    level: "hint",
    text: `Для двери высотой ${fmt(height)} мм обычно ставят ${need} ${plural(need, "петлю", "петли", "петель")}, сейчас ${Math.round(item.count)}.`,
  };
}

/** Модель петли одной строкой: «Sensys 8645i, накладная · схема 52 × 5,5». */
export function hingeSummary(item: HardwareItem) {
  const model = hingeModel(item.model);
  if (!model) return "";
  const { spacing, offset } = model.pattern;
  return `${model.brand} ${model.name}, ${HINGE_MOUNT_LABELS[model.mount]}${model.b !== undefined ? ` (B ${fmt(model.b)})` : ""} · крепёж ${fmt(spacing)} × ${fmt(offset)} · планка на боковину: ${model.plate}`;
}
