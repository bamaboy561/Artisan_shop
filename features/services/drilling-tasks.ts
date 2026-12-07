// «Что вы хотите сделать с этой деталью?» — задача покупателя превращается
// в фурнитуру на детали. Без терминов на входе: дверь, полка, ящик, ручка.

import { createHardware, type HardwareItem } from "./drilling-hardware";
import { minifixPlaces, type PartRole } from "./drilling-templates";
import { hingeModel, recommendedHinges } from "./hinge-models";

export type DrillingTask =
  | "door"
  | "shelfPins"
  | "fixedShelf"
  | "carcass"
  | "drawer"
  | "handle"
  | "hole";

export const DRILLING_TASKS: {
  id: DrillingTask;
  title: string;
  hint: string;
}[] = [
  {
    id: "door",
    title: "Повесить дверь",
    hint: "петли на дверь, планки на боковину",
  },
  {
    id: "shelfPins",
    title: "Съёмная полка",
    hint: "полкодержатели в боковине",
  },
  { id: "fixedShelf", title: "Неподвижная полка", hint: "на конфирматах" },
  { id: "carcass", title: "Собрать корпус", hint: "боковины с крышей и дном" },
  {
    id: "drawer",
    title: "Выдвижной ящик",
    hint: "направляющие или фасад ящика",
  },
  { id: "handle", title: "Ручка", hint: "два сквозных отверстия" },
  { id: "hole", title: "Своё отверстие", hint: "диаметр и место знаю сам" },
];

const round = (value: number) => Math.round(value * 10) / 10;

/** Петли на дверь: на какой стороне, какая модель из каталога. */
export function doorHinges(
  length: number,
  width: number,
  onLength: boolean,
  modelId?: string,
): HardwareItem {
  const model = hingeModel(modelId);
  const edge = onLength ? length : width;
  const hinge = createHardware("hinge", onLength ? "bottom" : "left");
  return {
    ...hinge,
    count: recommendedHinges(edge),
    offset: edge >= 300 ? 100 : Math.max(40, round(edge / 4)),
    model: model?.id,
    indent: model
      ? Math.min(Math.max(4, model.c[0]), model.c[1]) + 17.5
      : hinge.indent,
    holes: [
      { diameter: 35, depth: model?.cupDepth ?? 13 },
      { diameter: 3, depth: 5 },
    ],
  };
}

/** Полкодержатели посередине высоты боковины, у переднего и заднего края. */
export function shelfPinsOnSide(length: number): HardwareItem {
  const pins = createHardware("shelfPins", "top");
  return {
    ...pins,
    mirror: true,
    offset: Math.max(
      0,
      round(length / 2 - ((pins.count - 1) * pins.spacing) / 2),
    ),
  };
}

/**
 * Неподвижная полка на конфирматах. На боковине — ряд сквозных Ø7 на
 * высоте полки (посередине, дальше двигают), на самой полке — Ø5 в торцы.
 */
export function fixedShelf(
  part: "side" | "shelf",
  length: number,
  width: number,
  thickness: number,
): HardwareItem[] {
  const places = minifixPlaces(width);
  if (part === "side") {
    return [
      {
        ...createHardware("faceRow", "left"),
        ...places,
        indent: round(length / 2),
        holes: [{ diameter: 7, depth: 0 }],
      },
    ];
  }
  return [
    {
      ...createHardware("confirmatEdge", "left"),
      ...places,
      mirror: true,
      // Как в библиотеке Базиса для евровинта 7×50: вместе с боковиной
      // 51 мм, то есть в торец полки 51 − толщина боковины.
      holes: [{ diameter: 5, depth: Math.max(30, 51 - thickness) }],
    },
  ];
}

/** Направляющие ящика: кернения на боковине, по центру высоты. */
export function drawerSlides(width: number): HardwareItem {
  const slide = createHardware("slide", "top");
  // Длина направляющей — ближайшая стандартная, что влезает в глубину.
  const lengths = [550, 500, 450, 400, 350, 300, 250];
  const fit = lengths.find((value) => value <= width - 20) ?? 250;
  return { ...slide, spacing: fit };
}

export function handleCentered(
  length: number,
  width: number,
  role: PartRole | undefined,
): HardwareItem {
  const handle = createHardware("handle", "top");
  const door = role === "door";
  return {
    ...handle,
    count: 1,
    offset: 0,
    // На двери — у края, противоположного петлям; на фасаде — по центру.
    indent: door ? 50 : round(width / 2),
    spacing: length >= 250 ? 128 : 96,
  };
}
