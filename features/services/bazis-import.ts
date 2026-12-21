import type {
  ImportedDetail,
  ImportedEdgeSide,
} from "@/features/services/cut-list-import";
import {
  createHardware,
  type PartHole,
} from "@/features/services/drilling-hardware";

// Строка проекта Базиса в том виде, в каком её отдаёт /api/bazis/parts.
export type BazisImportRow = {
  name: string;
  position: string;
  material: string;
  thickness: number;
  length: number;
  width: number;
  quantity: number;
  edgedLengthSides: number;
  edgedWidthSides: number;
  // Кромка одной детали по лентам из Базиса, мм (длина по контуру, дуги
  // по дуге). Без неё метраж считается по сторонам детали.
  edgeBands?: Array<{ material: string; thickness: number | null; mm: number }>;
  complexContour: boolean;
  textured?: boolean;
  // Отверстия присадки по диаметрам на все детали строки.
  drill?: Record<string, number>;
  // Те же отверстия одной детали на своих местах (чертёж в калькуляторе).
  partHoles?: PartHole[];
};

export type BazisMaterialGroup = {
  material: string;
  thickness: number;
  pieces: number;
  areaM2: number;
  complexCount: number;
  // Метраж кромки материала на все детали, м.
  edgeMeters: number;
  // Тот же метраж по лентам Базиса (материал и толщина кромки).
  edgeBands: ImportEdgeBand[];
  details: ImportedDetail[];
};

export type ImportEdgeBand = {
  material: string;
  thickness: number | null;
  meters: number;
};

// Метраж по сторонам детали: длинные стороны — длина, короткие — ширина.
export function detailEdgeMeters(detail: ImportedDetail) {
  const mm = detail.edgedSides.reduce(
    (sum, side) =>
      sum + (side === "top" || side === "bottom" ? detail.length : detail.width),
    0,
  );
  return (mm * detail.quantity) / 1000;
}

function roundMeters(value: number) {
  return Math.round(value * 10) / 10;
}

// Ленты нескольких материалов вместе: одна строка на материал и толщину,
// самая длинная первой.
export function sumEdgeBands(bands: ImportEdgeBand[]): ImportEdgeBand[] {
  const merged = new Map<string, ImportEdgeBand>();
  for (const band of bands) {
    const key = `${band.material}\u0000${band.thickness ?? ""}`;
    const current = merged.get(key) ?? { ...band, meters: 0 };
    current.meters += band.meters;
    merged.set(key, current);
  }
  return [...merged.values()]
    .map((band) => ({ ...band, meters: roundMeters(band.meters) }))
    .filter((band) => band.meters > 0)
    .sort((left, right) => right.meters - left.meters);
}

export type BazisImportResponse =
  | { ok: true; orderName: string; groups: BazisMaterialGroup[] }
  | { ok: false; error: string };

const LONG_SIDES: ImportedEdgeSide[] = ["top", "bottom"];
const SHORT_SIDES: ImportedEdgeSide[] = ["right", "left"];
const SIDE_ORDER: ImportedEdgeSide[] = ["top", "right", "bottom", "left"];

export function bazisRowToDetail(row: BazisImportRow): ImportedDetail {
  const sides = new Set<ImportedEdgeSide>([
    ...LONG_SIDES.slice(0, Math.min(row.edgedLengthSides, 2)),
    ...SHORT_SIDES.slice(0, Math.min(row.edgedWidthSides, 2)),
  ]);
  const position = row.position ? ` (поз. ${row.position})` : "";

  return {
    title: `${row.name || "Деталь"}${position}${
      row.complexContour ? ", сложный контур" : ""
    }`.slice(0, 120),
    length: Math.round(row.length),
    width: Math.round(row.width),
    quantity: row.quantity,
    edgedSides: SIDE_ORDER.filter((side) => sides.has(side)),
    fixedGrain: row.textured === true,
    // Присадка с местами из Базиса: видна на чертеже детали, цена по ней же.
    ...(row.partHoles?.length
      ? {
          hardware: [
            {
              ...createHardware("bazis", "left"),
              points: row.partHoles,
            },
          ],
        }
      : // В калькулятор идёт присадка одной детали: количество там меняют.
        row.drill && Object.keys(row.drill).length > 0
        ? {
            drill: Object.fromEntries(
              Object.entries(row.drill).map(([diameter, count]) => [
                diameter,
                count / row.quantity,
              ]),
            ),
          }
        : {}),
  };
}

// Калькулятор считает один материал за раз, поэтому делим детали по
// материалу и толщине. Самый большой по площади идёт первым.
export function groupBazisRowsByMaterial(
  rows: BazisImportRow[],
): BazisMaterialGroup[] {
  const groups = new Map<string, BazisMaterialGroup>();

  for (const row of rows) {
    if (!(row.length > 0 && row.width > 0 && row.quantity > 0)) continue;

    const key = `${row.material}\u0000${row.thickness}`;
    const group = groups.get(key) ?? {
      material: row.material || "Материал не указан",
      thickness: row.thickness,
      pieces: 0,
      areaM2: 0,
      complexCount: 0,
      edgeMeters: 0,
      edgeBands: [],
      details: [],
    };

    const detail = bazisRowToDetail(row);
    group.pieces += row.quantity;
    group.areaM2 += (row.length * row.width * row.quantity) / 1_000_000;
    if (row.complexContour) group.complexCount += row.quantity;
    if (row.edgeBands) {
      for (const band of row.edgeBands) {
        const meters = (band.mm * row.quantity) / 1000;
        group.edgeMeters += meters;
        group.edgeBands.push({
          material: band.material,
          thickness: band.thickness,
          meters,
        });
      }
    } else {
      group.edgeMeters += detailEdgeMeters(detail);
    }
    group.details.push(detail);
    groups.set(key, group);
  }

  return [...groups.values()]
    .map((group) => ({
      ...group,
      areaM2: Math.round(group.areaM2 * 100) / 100,
      edgeMeters: roundMeters(group.edgeMeters),
      edgeBands: sumEdgeBands(group.edgeBands),
    }))
    .sort((left, right) => right.areaM2 - left.areaM2);
}

// Таблица деталей с колонкой материала (выгрузка OpenCutList из SketchUp):
// делим так же, как проект Базиса, чтобы считать по одному материалу.
export function groupDetailsByMaterial(
  details: ImportedDetail[],
): BazisMaterialGroup[] {
  const groups = new Map<string, BazisMaterialGroup>();

  for (const detail of details) {
    const material = detail.material?.trim() || "Материал не указан";
    const thickness = detail.thicknessMm ?? 0;
    const key = `${material}\u0000${thickness}`;
    const group = groups.get(key) ?? {
      material,
      thickness,
      pieces: 0,
      areaM2: 0,
      complexCount: 0,
      edgeMeters: 0,
      edgeBands: [],
      details: [],
    };

    group.pieces += detail.quantity;
    group.areaM2 +=
      (detail.length * detail.width * detail.quantity) / 1_000_000;
    group.edgeMeters += detailEdgeMeters(detail);
    group.details.push(detail);
    groups.set(key, group);
  }

  return [...groups.values()]
    .map((group) => ({
      ...group,
      areaM2: Math.round(group.areaM2 * 100) / 100,
      edgeMeters: roundMeters(group.edgeMeters),
    }))
    .sort((left, right) => right.areaM2 - left.areaM2);
}
