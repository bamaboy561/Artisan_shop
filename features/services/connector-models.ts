// Стяжки из каталога artisan.shop.kg (7.12.2026): корпус в пласть полки,
// канал под шток в её торец, ответное отверстие — в боковину.
//
// verified: true — числа из схемы крепежа самого цеха в Базисе
// («Фурнитура/Italiana Ferramenta/Менсолодержатели/Схема крепежа
// Менсолодержатели.config», март 2026): «Эксцентрк Supra в комплекте»,
// «Эксцентрики Hettich» (Rastex 15 + Twister, Rastex + Rapid S, Rapid S
// 18 мм, VB 35). TARGET J10 — из технического справочника Italiana
// Ferramenta; глубину поперечного отверстия подтверждает технолог.

import type { HoleSpec } from "./drilling-hardware";

export type ConnectorModel = {
  id: string;
  brand: string;
  name: string;
  /** Корпус в пласть и (если есть) канал под шток в торец. */
  holes: HoleSpec[];
  /** От края до центра корпуса, мм. */
  indent: number;
  /** Ответное отверстие в боковине (под шток или дюбель). */
  partner: HoleSpec;
  /** Для какой толщины плиты. */
  thickness: [number, number];
  verified: boolean;
};

export const CONNECTOR_MODELS: ConnectorModel[] = [
  {
    id: "cam15-34",
    brand: "Эксцентрик",
    name: "Эксцентрик Ø15 + шток (комплект серии 153, CAM5000)",
    holes: [
      { diameter: 15, depth: 13 },
      { diameter: 8, depth: 34 },
    ],
    indent: 34,
    partner: { diameter: 5, depth: 12 },
    thickness: [15, 18],
    verified: true,
  },
  {
    id: "rastex15",
    brand: "Hettich",
    name: "Hettich Rastex 15 + дюбель Twister",
    holes: [
      { diameter: 15, depth: 13 },
      { diameter: 8, depth: 34 },
    ],
    indent: 34,
    partner: { diameter: 5, depth: 12 },
    thickness: [15, 16],
    verified: true,
  },
  {
    id: "rastex15-rapid",
    brand: "Hettich",
    name: "Hettich Rastex 15 + дюбель Rapid S",
    holes: [
      { diameter: 15, depth: 13 },
      { diameter: 8, depth: 32 },
    ],
    indent: 34,
    partner: { diameter: 8, depth: 12 },
    thickness: [15, 16],
    verified: true,
  },
  {
    id: "rastex-rapid-18",
    brand: "Hettich",
    name: "Hettich Rastex + Rapid S для плиты 18 мм",
    holes: [
      { diameter: 15, depth: 14 },
      { diameter: 8, depth: 34 },
    ],
    indent: 34,
    partner: { diameter: 8, depth: 12 },
    thickness: [18, 19],
    verified: true,
  },
  {
    // Стяжка-полкодержатель: корпус Ø20 у самого края полки, без канала
    // в торец, в боковину — дюбель Ø5 по сетке 37/32.
    id: "vb35",
    brand: "Hettich",
    name: "Hettich VB 35 M/16 (стяжка-полкодержатель)",
    holes: [{ diameter: 20, depth: 13 }],
    indent: 9.5,
    partner: { diameter: 5, depth: 12 },
    thickness: [16, 16],
    verified: true,
  },
  {
    // Titus SYSTEM 6 и стяжка-полкодержатель Д20 из каталога сайта: по
    // каталогу соединителей Titus корпус Ø20 глубиной 12,5 для плиты
    // 15/16 мм, у края полки, как VB 35; дюбель SYSTEM 6 6,3 × 11,5 —
    // в отверстие Ø5. Расстояние 9,5 мм от края в тексте каталога не
    // подписано — подтверждает технолог.
    id: "titus-s6-20",
    brand: "Titus",
    name: "Titus SYSTEM 6, стяжка-полкодержатель Ø20 (плита 16 мм)",
    holes: [{ diameter: 20, depth: 12.5 }],
    indent: 9.5,
    partner: { diameter: 5, depth: 11.5 },
    thickness: [15, 16],
    verified: false,
  },
  {
    // Справочник Italiana Ferramenta: корпус Ø10 длиной 40 в торец,
    // поперечное Ø10 в пласть на 20 мм от края, в ответную деталь Ø5
    // на 9 или 12 мм.
    id: "if-target-j10",
    brand: "Italiana Ferramenta",
    name: "Italiana Ferramenta TARGET J10",
    holes: [
      { diameter: 10, depth: 13 },
      { diameter: 10, depth: 40 },
    ],
    indent: 20,
    partner: { diameter: 5, depth: 12 },
    thickness: [15, 25],
    verified: false,
  },
];

const BY_ID = new Map(CONNECTOR_MODELS.map((model) => [model.id, model]));

export function connectorModel(id: string | undefined) {
  return id ? BY_ID.get(id) : undefined;
}

// Полкодержатели: отверстия в боковину рядом с шагом 32 мм.
export type ShelfPinModel = {
  id: string;
  name: string;
  hole: HoleSpec;
  indent: number;
  spacing: number;
  /** Что сверлят на самой полке, если нужно. */
  shelfNote?: string;
  source: string;
};

export const SHELF_PIN_MODELS: ShelfPinModel[] = [
  {
    id: "pin-5",
    name: "Полкодержатель Ø5",
    hole: { diameter: 5, depth: 12 },
    indent: 37,
    spacing: 32,
    source: "схема крепежа цеха в Базисе",
  },
  {
    id: "if-kintai",
    name: "Italiana Ferramenta KINTAI (скрытый)",
    hole: { diameter: 5, depth: 9 },
    indent: 37,
    spacing: 32,
    shelfNote:
      "На полке (от 16 мм): в торец Ø15 × 15 и дальше Ø8 до 37 мм, ось в 6 мм от низа полки. В калькуляторе — «KINTAI в торец полки».",
    source: "справочник Italiana Ferramenta",
  },
];

// Фурнитура, которая целиком сверлится в торец детали по одной оси.
// KINTAI — по установочной странице справочника Italiana Ferramenta
// (стр. 8, заводская 1.60): в торце полки Ø15 глубиной 15 и дальше Ø8 ещё
// на 22 (всего 37), ось в 6 мм от низа полки, полка от 16 мм; в боковине
// Ø5 × 9.
export type EdgeFittingModel = {
  id: string;
  name: string;
  holes: HoleSpec[];
  /** Ось отверстий от нижней пласти детали, мм. */
  axisFromBottom: number;
  /** Ответное отверстие в боковине. */
  partner: HoleSpec;
  minThickness: number;
  source: string;
};

export const EDGE_FITTING_MODELS: EdgeFittingModel[] = [
  {
    id: "if-kintai",
    name: "Italiana Ferramenta KINTAI",
    holes: [
      { diameter: 15, depth: 15 },
      { diameter: 8, depth: 37 },
    ],
    axisFromBottom: 6,
    partner: { diameter: 5, depth: 9 },
    minThickness: 16,
    source: "справочник Italiana Ferramenta, стр. 8",
  },
];

const EDGE_FITTINGS = new Map(
  EDGE_FITTING_MODELS.map((model) => [model.id, model]),
);

export function edgeFittingModel(id: string | undefined) {
  return id ? EDGE_FITTINGS.get(id) : undefined;
}
