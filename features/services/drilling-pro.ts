// Инструменты для тех, кто делает присадку часто: таблица координат,
// зеркальная деталь (левая ↔ правая боковина), копирование с заменой или
// добавлением, свои шаблоны.

import {
  sanitizeHardware,
  type HardwareItem,
  type PartHole,
  type PartSide,
} from "./drilling-hardware";

const newId = () => `hw-${Math.random().toString(36).slice(2, 9)}`;

const SWAP: Record<PartSide, PartSide> = {
  top: "bottom",
  bottom: "top",
  left: "left",
  right: "right",
};

/**
 * Зеркальная деталь: перед и зад меняются местами (верхний край чертежа ↔
 * нижний). Так из левой боковины получается правая: смотрим на обе снаружи,
 * и передний край оказывается с другой стороны.
 */
export function mirrorItem(item: HardwareItem, width: number): HardwareItem {
  return {
    ...item,
    side: item.manual ? "bottom" : SWAP[item.side],
    ...(item.manual ? { indent: width - item.indent } : {}),
    points: item.points?.map((point): PartHole => {
      if (point.kind === "face") return { ...point, y: width - point.y };
      if (point.side === "left" || point.side === "right") {
        return { ...point, position: width - point.position };
      }
      return { ...point, side: SWAP[point.side] };
    }),
  };
}

/** Копия фурнитуры с новыми id; планки идут за петлями-копиями. */
export function cloneItems(
  items: HardwareItem[],
  options: { mirror?: boolean; width?: number } = {},
): HardwareItem[] {
  const ids = new Map(items.map((item) => [item.id, newId()]));
  return items.map((item) => {
    const copy: HardwareItem = {
      ...item,
      id: ids.get(item.id)!,
      holes: item.holes.map((hole) => ({ ...hole })),
      points: item.points?.map((point) => ({ ...point })),
      linkedFrom: item.linkedFrom
        ? (ids.get(item.linkedFrom) ?? item.linkedFrom)
        : undefined,
    };
    return options.mirror ? mirrorItem(copy, options.width ?? 0) : copy;
  });
}

export type CopyOptions = { mode: "replace" | "add"; mirror: boolean };

/** Присадка детали после копирования на неё. */
export function copyOnto(
  target: HardwareItem[] | undefined,
  source: HardwareItem[],
  options: CopyOptions,
  targetWidth: number,
): HardwareItem[] | undefined {
  const copies = cloneItems(source, {
    mirror: options.mirror,
    width: targetWidth,
  });
  const next = options.mode === "add" ? [...(target ?? []), ...copies] : copies;
  return next.length > 0 ? next : undefined;
}

export type HoleTableRow = {
  n: number;
  x: number;
  y: number;
  z: number | null;
  diameter: number;
  depth: number | "насквозь";
  face: string;
  purpose: string;
};

const round = (value: number) => Math.round(value * 10) / 10;

/**
 * Таблица отверстий в координатах от начала (левый нижний угол на
 * чертеже, пласть A). Торцевые: точка на торце и высота Z от пласти A.
 */
export function holeTable(
  groups: { label: string; holes: PartHole[] }[],
  length: number,
  width: number,
  thickness: number,
): HoleTableRow[] {
  const rows: HoleTableRow[] = [];
  for (const group of groups) {
    for (const hole of group.holes) {
      if (hole.kind === "face") {
        rows.push({
          n: rows.length + 1,
          x: round(hole.x),
          y: round(hole.y),
          z: null,
          diameter: round(hole.diameter),
          depth: hole.depth > 0 ? round(hole.depth) : "насквозь",
          face: hole.back ? "B" : "A",
          purpose: group.label,
        });
        continue;
      }
      const [x, y] =
        hole.side === "top"
          ? [hole.position, width]
          : hole.side === "bottom"
            ? [hole.position, 0]
            : hole.side === "left"
              ? [0, hole.position]
              : [length, hole.position];
      rows.push({
        n: rows.length + 1,
        x: round(x),
        y: round(y),
        z: round(hole.z ?? thickness / 2),
        diameter: round(hole.diameter),
        depth: round(hole.depth),
        face: `торец (${{ top: "верх", bottom: "низ", left: "лево", right: "право" }[hole.side]})`,
        purpose: group.label,
      });
    }
  }
  return rows;
}

/** Таблица текстом с табуляциями — вставляется в Excel и в Базис. */
export function holeTableText(rows: HoleTableRow[]) {
  const head = ["№", "X", "Y", "Z", "Ø", "Глубина", "Пласть", "Назначение"];
  const fmt = (value: number | string | null) =>
    value === null ? "" : String(value).replace(".", ",");
  return [
    head,
    ...rows.map((row) => [
      row.n,
      row.x,
      row.y,
      row.z,
      row.diameter,
      row.depth,
      row.face,
      row.purpose,
    ]),
  ]
    .map((cells) => cells.map(fmt).join("\t"))
    .join("\n");
}

// --- Свои шаблоны: хранятся в браузере мебельщика -------------------------

export type MyTemplate = {
  id: string;
  name: string;
  items: HardwareItem[];
  role?: string;
};

const TEMPLATES_KEY = "artisan:drilling-my-templates:v1";

export function loadMyTemplates(): MyTemplate[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(window.localStorage.getItem(TEMPLATES_KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((entry): MyTemplate[] => {
      if (!entry || typeof entry !== "object") return [];
      const name = typeof entry.name === "string" ? entry.name.trim() : "";
      const items = sanitizeHardware(entry.items);
      if (!name || !items?.length) return [];
      return [
        {
          id: typeof entry.id === "string" ? entry.id : newId(),
          name: name.slice(0, 60),
          items,
          role: typeof entry.role === "string" ? entry.role : undefined,
        },
      ];
    });
  } catch {
    return [];
  }
}

export function saveMyTemplates(templates: MyTemplate[]) {
  try {
    window.localStorage.setItem(
      TEMPLATES_KEY,
      JSON.stringify(templates.slice(0, 30)),
    );
  } catch {
    // Память браузера полна или закрыта — шаблон просто не сохранится.
  }
}
