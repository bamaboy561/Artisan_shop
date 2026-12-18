import {mountFor,canSwing} from "./hinge-linkage";
import { divide, faceGaps } from "./part-geometry";
import type { GeometrySettings } from "./part-geometry";
import {
  runnerPlan,
  punch,
  toolProblem,
  type RunnerTools,
  type YouthSetup,
  type RunnerPlan,
} from "./runner-drilling";
// Конструктор корпуса: шкаф, тумба или навесной шкаф по габаритам.
// Собирает детали с кромкой и присадкой для калькулятора распила.
//
// Корпус: боковины на всю высоту, крыша и дно между боковинами на
// эксцентриках со шкантами или на конфирматах (joint), цоколь на
// евровинтах, дно над
// цоколем, полки на полкодержателях, накладные двери, задняя стенка ХДФ
// накладная (другой материал — отдельной строкой).
//
// Координаты деталей как у присадки (drilling-hardware): x — длина детали,
// y — ширина, сторона top — y = ширина. У боковины длина — высота шкафа
// (left — низ, right — верх), ширина — глубина (top — передний торец).
// У крыши, дна и полок длина — ширина шкафа, top — передний торец.
// У двери длина — высота, ширина — ширина двери, петли по нижнему или
// верхнему краю чертежа (левая и правая дверь).

import type { SiteRoom } from "./site-measure";
import {
  doorHingePlaces,
  hingeHeights as hingeHeightsAvoiding,
  hitsShelf,
  type ShelfZone,
} from "./hinge-clearance";
import type { ImportedDetail } from "./cut-list-import";
import { createHardware, type HardwareItem } from "./drilling-hardware";
import {
  SHELF_SUPPORTS,
  WINGLINE_L,
  drawerDepthAdvice,
  drawerSlide,
  drawerSystem,
  drawerSystemProblem,
  hingeSystem,
  hingeSystemProblem,
  wingLineHinges,
  type CabinetHardware,
  type DrawerSystem,
  type DrawerSystemId,
  type HingeSystem,
} from "./hardware-systems";
import { connectorModel } from "./connector-models";
import { LED_GROOVE, type PartMilling } from "./part-milling";
import {
  FALLBACK_SHEET,
  fitsSheet,
  sheetLabel,
  usableSheet,
  type SheetSize,
} from "./sheet-fit";

export type CabinetKind = "wardrobe" | "base" | "wall" | "kupe";

// Наполнение секции шкафа-купе (над ящиками или полкой для обуви).
export type KupeFill =
  | "shelves"
  | "rod"
  | "twoRods"
  | "rodShelves"
  | "rodTrousers";

export const KUPE_FILLS: Record<KupeFill, string> = {
  shelves: "Полки",
  rod: "Штанга (длинные вещи)",
  twoRods: "Две штанги",
  rodShelves: "Штанга и полки",
  rodTrousers: "Штанга и брючница",
};

// Зона секции купе: участок по высоте между двумя полками. Секция
// собирается из зон сверху вниз, между соседними зонами — полка.
export type ZoneKind =
  | "antresol"
  | "shelves"
  | "rod"
  | "drawers"
  | "trays"
  | "trousers"
  | "shoes"
  | "split";

export const ZONE_KINDS: Record<
  ZoneKind,
  {
    label: string;
    count?: { label: string; min: number; max: number; default: number };
  }
> = {
  antresol: { label: "Антресоль" },
  shelves: {
    label: "Полки",
    count: { label: "Полок внутри", min: 0, max: 8, default: 2 },
  },
  rod: { label: "Штанга (вешалки)" },
  drawers: {
    label: "Ящики",
    count: { label: "Ящиков", min: 1, max: 6, default: 2 },
  },
  trays: {
    label: "Выдвижные полки (рубашки)",
    count: { label: "Полок", min: 1, max: 6, default: 2 },
  },
  trousers: { label: "Брючница" },
  shoes: {
    label: "Обувь",
    count: { label: "Полок для обуви", min: 0, max: 4, default: 1 },
  },
  split: {
    label: "Полки в две колонки",
    count: { label: "Полок в колонке", min: 0, max: 6, default: 2 },
  },
};

// height — высота зоны в свету, мм; 0 или пусто — поровну с другими
// такими зонами. Ящики и выдвижные полки берут высоту по своему числу.
export type KupeZone = { kind: ZoneKind; count?: number; height?: number };

// Готовое наполнение секции: зоны сверху вниз.
const A: KupeZone = { kind: "antresol", height: 400 };
export const KUPE_SECTION_TEMPLATES: Array<{
  label: string;
  zones: KupeZone[];
}> = [
  { label: "Полки", zones: [A, { kind: "shelves", count: 4 }] },
  { label: "Длинная штанга", zones: [A, { kind: "rod" }] },
  { label: "Две штанги", zones: [A, { kind: "rod" }, { kind: "rod" }] },
  {
    label: "Штанга и полки",
    zones: [A, { kind: "rod", height: 1000 }, { kind: "shelves", count: 2 }],
  },
  {
    label: "Длинная штанга и 2 ящика",
    zones: [A, { kind: "rod" }, { kind: "drawers", count: 2 }],
  },
  {
    label: "Штанга и 4 ящика",
    zones: [A, { kind: "rod" }, { kind: "drawers", count: 4 }],
  },
  {
    label: "Полки и 3 ящика",
    zones: [A, { kind: "shelves", count: 3 }, { kind: "drawers", count: 3 }],
  },
  {
    label: "Полки, выдвижные полки и ящики",
    zones: [
      A,
      { kind: "shelves", count: 1 },
      { kind: "trays", count: 2 },
      { kind: "shelves", count: 0, height: 360 },
      { kind: "drawers", count: 2 },
    ],
  },
  {
    label: "Полки и 3 выдвижные полки",
    zones: [
      A,
      { kind: "shelves", count: 2 },
      { kind: "trays", count: 3 },
      { kind: "shelves", count: 0, height: 330 },
    ],
  },
  {
    label: "Полки и брючница",
    zones: [
      A,
      { kind: "shelves", count: 1 },
      { kind: "trousers", height: 920 },
    ],
  },
  {
    label: "Полки, ящик и брючница",
    zones: [
      A,
      { kind: "shelves", count: 1 },
      { kind: "drawers", count: 1 },
      { kind: "trousers", height: 920 },
    ],
  },
  {
    label: "Штанга и брючница",
    zones: [A, { kind: "rod" }, { kind: "trousers", height: 800 }],
  },
  {
    label: "Длинная штанга и обувь",
    zones: [A, { kind: "rod" }, { kind: "shoes", count: 1 }],
  },
  {
    label: "Штанга и полки в две колонки",
    zones: [A, { kind: "rod" }, { kind: "split", count: 2, height: 900 }],
  },
];

// Схемы шкафа с фото Султана: секции слева направо, ширина — доля от
// ширины внутри (последняя секция — остаток).
export const KUPE_SCHEMES: Array<{
  label: string;
  sections: Array<{ share?: number; zones: KupeZone[] }>;
}> = (() => {
  const twoRods: KupeZone[] = [A, { kind: "rod" }, { kind: "rod" }];
  const narrow = 564 / 1328;
  const left = (label: string, zones: KupeZone[]) => ({
    label,
    sections: [{ share: narrow, zones }, { zones: twoRods }],
  });
  const four = [564, 764, 818].map((width) => width / 2710);
  return [
    left("2 секции: длинная штанга и две штанги", [
      A,
      { kind: "rod", height: 1436 },
      { kind: "shelves", count: 0 },
    ]),
    left("2 секции: полки, 3 выдвижные полки и две штанги", [
      A,
      { kind: "shelves", count: 2 },
      { kind: "trays", count: 3 },
      { kind: "shelves", count: 0, height: 330 },
    ]),
    {
      label: "2 секции: штанга с брючницей и длинная штанга",
      sections: [
        {
          share: narrow,
          zones: [A, { kind: "rod", height: 1000 }, { kind: "trousers" }],
        },
        {
          zones: [
            A,
            { kind: "rod", height: 1464 },
            { kind: "shelves", count: 0 },
          ],
        },
      ],
    },
    left("2 секции: полки, выдвижные полки, ящики и две штанги", [
      A,
      { kind: "shelves", count: 1 },
      { kind: "trays", count: 2 },
      { kind: "shelves", count: 0, height: 360 },
      { kind: "drawers", count: 2 },
    ]),
    left("2 секции: полки с брючницей и две штанги", [
      A,
      { kind: "shelves", count: 1 },
      { kind: "trousers", height: 920 },
    ]),
    left("2 секции: штанга, 4 ящика и две штанги", [
      A,
      { kind: "rod", height: 914 },
      { kind: "drawers", count: 4 },
    ]),
    left("2 секции: длинная штанга, 2 ящика и две штанги", [
      A,
      { kind: "rod" },
      { kind: "drawers", count: 2 },
    ]),
    left("2 секции: полки, ящик, брючница и две штанги", [
      A,
      { kind: "shelves", count: 1 },
      { kind: "drawers", count: 1 },
      { kind: "trousers", height: 920 },
    ]),
    left("2 секции: полки и две штанги", [A, { kind: "shelves", count: 4 }]),
    {
      label:
        "4 секции: штанга с брючницей, две штанги, длинная, полки с брючницей",
      sections: [
        {
          share: four[0],
          zones: [A, { kind: "rod" }, { kind: "trousers", height: 772 }],
        },
        { share: four[1], zones: twoRods },
        {
          share: four[2],
          zones: [
            A,
            { kind: "rod", height: 1300 },
            { kind: "shelves", count: 0 },
          ],
        },
        {
          zones: [
            A,
            { kind: "shelves", count: 2 },
            { kind: "trousers", height: 772 },
          ],
        },
      ],
    },
    {
      label:
        "4 секции: полки с ящиками, две штанги, длинная, штанга с брючницей",
      sections: [
        {
          share: four[0],
          zones: [
            A,
            { kind: "shelves", count: 3 },
            { kind: "drawers", count: 4 },
          ],
        },
        { share: four[1], zones: twoRods },
        {
          share: four[2],
          zones: [
            A,
            { kind: "rod", height: 1300 },
            { kind: "shelves", count: 0 },
          ],
        },
        {
          zones: [A, { kind: "rod" }, { kind: "trousers", height: 772 }],
        },
      ],
    },
    {
      label: "3 секции: штанга с брючницей, штанга с ящиками, длинная штанга",
      sections: [
        {
          share: 1 / 3,
          zones: [A, { kind: "rod" }, { kind: "trousers", height: 800 }],
        },
        {
          share: 1 / 3,
          zones: [A, { kind: "rod" }, { kind: "drawers", count: 3 }],
        },
        {
          zones: [
            A,
            { kind: "rod", height: 1414 },
            { kind: "shelves", count: 0 },
          ],
        },
      ],
    },
  ];
})();

// Секции шкафа по схеме для ширины width и плиты t.
export function kupeSchemeSections(
  scheme: (typeof KUPE_SCHEMES)[number],
  width: number,
  t: number,
): KupeSection[] {
  const k = scheme.sections.length;
  const span = width - 2 * t - (k - 1) * t;
  return scheme.sections.map((section) => ({
    width: section.share ? Math.round(span * section.share) : 0,
    zones: section.zones.map((zone) => ({ ...zone })),
  }));
}

// Секция шкафа-купе: ширина (0 — поровну с другими) и зоны сверху вниз.
// Старые поля (fill, shelves, drawers, shoes, rod) читаются, если зон нет.
export type KupeSection = {
  width?: number;
  zones?: KupeZone[];
  fill?: KupeFill;
  shelves?: number;
  drawers?: number;
  shoes?: boolean;
  rod?: boolean;
};

// Как крыша и дно крепятся к боковинам.
export type CabinetJoint = "minifix" | "confirmat" | "confirmatDowel";

// Подсветка: паз под LED-профиль 10 × 10.
export type CabinetLed = "none" | "sides" | "shelves" | "bottom";

export const CABINET_LEDS: Record<CabinetLed, { label: string; hint: string }> =
  {
    none: { label: "Без подсветки", hint: "" },
    sides: {
      label: "В боковинах, вертикально",
      hint: "Паз 10×10 на всю высоту боковины изнутри, за планками петель.",
    },
    shelves: {
      label: "Под полками",
      hint: "Паз 10×10 вдоль переднего края каждой полки. Полку ставят пазом вниз.",
    },
    bottom: {
      label: "Под дном",
      hint: "Паз 10×10 вдоль переднего края дна, снаружи: свет на столешницу под навесными.",
    },
  };

// Перегородка: секция в свету не уже, мм.
export const PARTITION_MIN_SECTION = 150;
// Между полками (и до дна, крыши) в свету не меньше, мм.
export const SHELF_MIN_GAP = 60;

// Свои высоты полок: по порядку снизу вверх, каждая в пределах корпуса и
// не ближе SHELF_MIN_GAP к соседям.
export function placeShelves(
  heights: number[],
  from: number,
  roofBottom: number,
  t: number,
) {
  const sorted = [...heights].sort((a, b) => a - b);
  const n = sorted.length;
  const placed: number[] = [];
  sorted.forEach((value, index) => {
    const low =
      index === 0
        ? from + SHELF_MIN_GAP
        : placed[index - 1] + t + SHELF_MIN_GAP;
    const high = roofBottom - (n - index) * (t + SHELF_MIN_GAP);
    placed.push(round(Math.max(low, Math.min(value, high))));
  });
  return placed;
}

// Паз под профиль: от переднего торца. В боковине при дверях — за
// монтажными планками петель (они на 37 мм от края).
const LED_SIDE_INDENT = 20;
const LED_SIDE_INDENT_DOORS = 70;
const LED_SHELF_INDENT = 30;
// Под дном навесного: профиль за фасадом, свет падает на столешницу.
const LED_BOTTOM_INDENT = 30;

export const CABINET_JOINTS: Record<
  CabinetJoint,
  { label: string; hint: string }
> = {
  minifix: {
    label: "Минификс + шканты",
    hint: "Стяжка не видна снаружи, корпус можно разобрать.",
  },
  confirmat: {
    label: "Конфирматы",
    hint: "Быстро и крепко, шляпки видны на боковинах — закрывают заглушками.",
  },
  confirmatDowel: {
    label: "Конфирматы + шканты",
    hint: "Шканты держат детали ровно, пока закручивают конфирматы.",
  },
};

export type CabinetSpec = GeometrySettings & {
  kind: CabinetKind;
  // Замер помещения: потолок, плинтус. Детали не меняет, только подсказки.
  room?: SiteRoom;
  name: string;
  width: number;
  height: number;
  depth: number;
  plinth: number;
  shelves: number;
  doors: 0 | 1 | 2;
  // По умолчанию — минификс со шкантами.
  joint?: CabinetJoint;
  led?: CabinetLed;
  ledSlot?: { width: number; depth: number; indent: number };
  gola?: { upper: number; middle: number; recess: number };
  // Ящики внизу корпуса под накладными фасадами. У тумбы без дверей
  // фасады ящиков занимают всю высоту.
  drawers?: number;
  slideLength?: number;
  runnerTools?: RunnerTools;
  youthSetup?: YouthSetup;
  boxHeight?: number;
  // Шкаф-купе: раздвижные двери перед корпусом, по секции на дверь.
  slidingDoors?: 2 | 3 | 4;
  sections?: KupeSection[];
  // Старое поле: антресоль во всех секциях без своих зон.
  antresol?: boolean;
  // Кухонные модули. Одна дверь — на левой или правой боковине.
  hinge?: "left" | "right";
  // Глухая часть фасада у угла: дверь уже на width мм с этой стороны,
  // там прикручена заглушка.
  blind?: { side: "left" | "right"; width: number };
  // Тумба под мойку: вместо крыши две царги спереди и сзади.
  rails?: boolean;
  // Ящики внизу без дверей, выше открытая ниша (под духовку).
  openAbove?: boolean;
  // Подъёмная дверь навесного шкафа: без петель, на подъёмнике.
  lift?: boolean;
  // Без задней стенки (тумба под мойку: трубы).
  noBack?: boolean;
  // Выдвижной фасад (карго): без петель, крепится к механизму.
  pullOut?: boolean;
  // Выбранные системы фурнитуры: направляющие, петли, полкодержатели.
  hardware?: CabinetHardware;
  // Высота открытой ниши над ящиками (openAbove), мм: ящики
  // ужимаются, чтобы ниша была не ниже.
  niche?: number;
  // Распашные двери или складные (гармошка): каждая дверь из двух
  // створок, внешняя на петлях к боковине, внутренняя на петлях к ней и
  // на верхней направляющей.
  doorStyle?: DoorStyle;
  // Штанга для вешалок под верхней (шляпной) полкой вместо полок.
  rod?: boolean;
  // Свои высоты полок: низ каждой полки от низа корпуса, мм (как
  // shelvesAt). Берутся, когда их столько же, сколько полок; иначе полки
  // делят высоту поровну.
  shelfHeights?: number[];
  // Вертикальная перегородка: левая пласть от левого края корпуса, мм.
  // Между дном и крышей на конфирматах, полки с обеих сторон на тех же
  // высотах, отверстия под полкодержатели в ней сквозные. Только в
  // корпусе с крышей и без ящиков.
  partition?: number;
  // Шкаф из модулей (только kind "wardrobe"): модули вдоль главной
  // стены слева направо и, у углового, вдоль боковой стены от угла.
  shape?: WardrobeShape;
  // Угол шкафа: глухой (Г-образный) или диагональный модуль.
  cornerType?: WardrobeCorner;
  // Сам диагональный угловой модуль: сторона квадрата и где угол.
  diagonal?: { side: "left" | "right" };
  modules?: WardrobeModule[];
  sideModules?: WardrobeModule[];
  // Листы выбранных плит: корпус и фасады. По ним проверяется, что каждая
  // деталь помещается в лист за вычетом торцовки.
  sheets?: CabinetSheets;
};

export type CabinetSheets = { body?: SheetSize; facade?: SheetSize };

export type DoorStyle = "hinged" | "folding";

export const DOOR_STYLES: Record<DoorStyle, string> = {
  hinged: "Распашные",
  folding: "Складные",
};

// Прямой шкаф вдоль одной стены или угловой: боковая стена слева или
// справа от главной.
export type WardrobeShape = "line" | "cornerLeft" | "cornerRight";

export type WardrobeFill = "shelves" | "rod";

export type WardrobeCorner = "blind" | "diagonal";

export const WARDROBE_CORNERS: Record<WardrobeCorner, string> = {
  blind: "Г-образный",
  diagonal: "Диагональный",
};

// Модуль шкафа: свой корпус. fill — полки или штанга под шляпной полкой.
export type WardrobeModule = {
  width: number;
  doors: 0 | 1 | 2;
  fill: WardrobeFill;
  shelves: number;
  drawers: number;
};

export const CABINET_KINDS: Record<
  CabinetKind,
  { label: string; defaults: Omit<CabinetSpec, "kind"> }
> = {
  wardrobe: {
    label: "Шкаф",
    defaults: {
      name: "Шкаф",
      width: 800,
      height: 2100,
      depth: 580,
      plinth: 70,
      shelves: 4,
      doors: 2,
    },
  },
  base: {
    label: "Тумба",
    defaults: {
      name: "Тумба",
      width: 600,
      height: 820,
      depth: 560,
      plinth: 100,
      shelves: 1,
      doors: 2,
    },
  },
  wall: {
    label: "Навесной шкаф",
    defaults: {
      name: "Навесной",
      width: 600,
      height: 720,
      depth: 300,
      plinth: 0,
      shelves: 1,
      doors: 2,
    },
  },
  kupe: {
    label: "Шкаф-купе",
    defaults: {
      name: "Шкаф-купе",
      width: 1800,
      height: 2400,
      depth: 600,
      plinth: 70,
      shelves: 0,
      doors: 0,
      slidingDoors: 2,
      sections: [
        {
          zones: [
            { kind: "antresol", height: 400 },
            { kind: "shelves", count: 3 },
            { kind: "drawers", count: 2 },
          ],
        },
        {
          zones: [
            { kind: "antresol", height: 400 },
            { kind: "rod" },
            { kind: "rod" },
          ],
        },
      ],
    },
  },
};

// Двери-купе Hettich TopLine L перед корпусом. Перехлёст соседних дверей
// сверяет мастер. Высота — по чертежу каталога (Sliding & Folding,
// с. 17): верх двери на 2,5 мм выше крыши, низ не ниже 32,5 мм от пола
// (берём 35); под дном не меньше 60 мм — там нижняя направляющая, цоколь
// отступает от передней кромки дна на 46 мм.
export const KUPE_OVERLAP = 25;
export const KUPE_DOOR_OVER_ROOF = 2.5;
export const KUPE_DOOR_FLOOR_GAP = 35;
const KUPE_MIN_PLINTH = 60;
export const KUPE_PLINTH_SETBACK = 46;
const KUPE_DOOR_MIN_WIDTH = 550;
const KUPE_DOOR_MAX_WIDTH = 1500;
// В инструкции на 3 двери (MTA 9 288 579 02) двери шире 1350 мм нет.
const KUPE_DOOR_MAX_WIDTH_3 = 1350;
const KUPE_DOOR_MAX_HEIGHT = 2600;
// Двери на двух дорожках: задняя у корпуса, передняя перед ней.
const KUPE_TRACK_GAP = 5;
const KUPE_TRACK_STEP = 12;
// Антресоль и шляпная полка над штангой: на столько ниже крыши.
const KUPE_HAT_SPACE = 400;
const KUPE_ROD_BELOW_SHELF = 70;
// Висят: длинные вещи от 1300 мм, короткие от 800 мм (две штанги).
const KUPE_HANGING_LONG = 1300;
const KUPE_HANGING_SHORT = 800;
// Штанга и полки: под штангой 1000 мм, ниже полки.
const KUPE_ROD_ZONE = 1000;
// Полка для обуви над дном, мм.
const KUPE_SHOE_HEIGHT = 300;
// Выдвижная полка: шаг по высоте, бортик спереди, над нижней полкой.
const KUPE_TRAY_PITCH = 150;
export const KUPE_TRAY_BOX = 80;
const KUPE_TRAY_LIFT = 30;
// Зона короче этого не строится, мм.
const KUPE_MIN_ZONE = 100;
// Брючнице нужно места под полкой, мм.
const KUPE_TROUSERS_HEIGHT = 700;
const KUPE_MIN_SECTION = 250;
const KUPE_FRONT_GAP = 2; // вкладной фасад ящика от боковин секции, мм
const KUPE_DRAWER_FRONT = 180;
// Keep the modelled 36 mm pull behind the case edge, leaving the track gap free.
const KUPE_FRONT_SETBACK = 36;
// Зазор ящика до кромки двери-купе в открытом проёме, мм.
const KUPE_DOOR_CLEARANCE = 5;

const DEFAULT_SECTION: KupeSection = {
  zones: [{ kind: "shelves", count: 4 }],
};

// Зоны из старых полей секции: наполнение, ящики или обувь внизу,
// антресоль (или шляпная полка над штангой) сверху.
function legacyZones(section: KupeSection, antresol: boolean): KupeZone[] {
  const fill = section.fill ?? (section.rod ? "rod" : "shelves");
  const shelves = section.shelves ?? 0;
  const zones: KupeZone[] = [];
  if (antresol) zones.push({ kind: "antresol", height: KUPE_HAT_SPACE });
  else if (fill !== "shelves") {
    zones.push({ kind: "shelves", count: 0, height: KUPE_HAT_SPACE });
  }
  if (fill === "shelves") zones.push({ kind: "shelves", count: shelves });
  else if (fill === "rod") zones.push({ kind: "rod" });
  else if (fill === "twoRods") zones.push({ kind: "rod" }, { kind: "rod" });
  else if (fill === "rodTrousers") {
    zones.push({ kind: "rod" }, { kind: "trousers" });
  } else {
    zones.push(
      { kind: "rod", height: KUPE_ROD_ZONE },
      { kind: "shelves", count: shelves },
    );
  }
  const drawers = Math.round(section.drawers ?? 0);
  if (drawers > 0) zones.push({ kind: "drawers", count: drawers });
  else if (section.shoes) {
    zones.push({ kind: "shoes", count: 0, height: KUPE_SHOE_HEIGHT });
  }
  return zones;
}

function normalizeZone(zone: KupeZone): KupeZone {
  const kind: ZoneKind = zone.kind in ZONE_KINDS ? zone.kind : "shelves";
  const limits = ZONE_KINDS[kind].count;
  const height = Math.max(0, Math.round(zone.height || 0));
  return {
    kind,
    ...(limits
      ? {
          count: Math.max(
            limits.min,
            Math.min(limits.max, Math.round(zone.count ?? limits.default)),
          ),
        }
      : {}),
    ...(height > 0 ? { height } : {}),
  };
}

export function kupeDoorCount(spec: CabinetSpec): 2 | 3 | 4 {
  return spec.slidingDoors === 3 || spec.slidingDoors === 4
    ? spec.slidingDoors
    : 2;
}

// Секции купе: по умолчанию по одной на дверь, можно от 1 до 5.
export function kupeSections(spec: CabinetSpec): KupeSection[] {
  const list = spec.sections?.length
    ? spec.sections.slice(0, 5)
    : Array.from({ length: kupeDoorCount(spec) }, () => DEFAULT_SECTION);
  const antresol = spec.antresol ?? true;
  return list.map((section) => {
    const source = section.zones?.length
      ? section.zones
      : legacyZones(section, antresol);
    const zones = source.slice(0, 8).map(normalizeZone);
    return {
      width: Math.max(0, Math.round(section.width || 0)),
      zones: zones.length > 0 ? zones : [{ kind: "shelves", count: 0 }],
    };
  });
}

// Высота зоны, которую задают ящики или выдвижные полки, мм в свету.
function zoneNaturalHeight(zone: KupeZone, t: number) {
  const count = zone.count ?? 0;
  if (zone.kind === "drawers") return count * (KUPE_DRAWER_FRONT + DOOR_GAP);
  if (zone.kind === "trays") return count * KUPE_TRAY_PITCH;
  if (zone.kind === "antresol") return KUPE_HAT_SPACE;
  if (zone.kind === "shoes") {
    return (count + 1) * KUPE_SHOE_HEIGHT + count * t;
  }
  return 0;
}

// Зазоры и отступы, принятые в мебельных программах по умолчанию.
const DOOR_GAP = 3; // между дверями и по краям, мм
export const FOLD_LEAF_MIN = 250;
export const FOLD_LEAF_MAX = 600;
const FOLD_MAX_HEIGHT = 2400;
const RAIL_WIDTH = 100; // царга тумбы под мойку, мм
const SHELF_SETBACK = 20; // полка короче глубины, мм
const SHELF_CLEARANCE = 1; // зазор полки с каждой стороны, мм
const PIN_BELOW_SHELF = 8; // центр полкодержателя под полкой, мм
const MINIFIX_OFFSET = 50; // от переднего и заднего торца, мм
const BACK_OVERLAP_GAP = 2; // ХДФ меньше корпуса с каждой стороны, мм
const HINGE_OFFSET = 100; // петля от верха и низа двери, мм
const DOWEL_OFFSET = 130; // шкант от переднего и заднего торца, мм
const DRAWER_FRONT = 180; // фасад ящика под дверями, мм
const DRAWER_LIFT = 10; // короб над нижним краем проёма, мм
const DRAWER_TOP_GAP = 30; // над коробом до следующего ящика, мм
const DRAWER_CONFIRMAT_OFFSET = 30; // конфирмат короба от верха и низа
// Конфирматы дна короба под скрытые направляющие: от торцов боковины, мм
// (дальше стенок короба и их конфирматов).
const DRAWER_BOTTOM_SCREW = 80;

export type CabinetDrawers = {
  count: number;
  // Фасад ящика: ширина и высота, низы фасадов от пола.
  frontWidth: number;
  heights?: number[];
  frontHeight: number;
  frontsAt: number[];
  // Направляющая (длина, мм) и система. Короб: длина боковин, высота,
  // ширина снаружи; низы коробов от пола.
  slide: number;
  drilling?: RunnerPlan;
  tools?: RunnerTools;
  system: DrawerSystemId;
  boxLength: number;
  boxHeight: number;
  boxWidth: number;
  boxesAt: number[];
  // Дно ящика из ХДФ, прибивается снизу короба.
  bottom: { length: number; width: number };
  // Полка над ящиками отделяет их от отделения за дверями (мм от пола).
  shelfAt: number | null;
  // Вкладные фасады внутри секции купе: на сколько мм утоплены от
  // передней кромки, чтобы ручки не задевали двери.
  inset?: number;
  // Проставки из той же плиты у стенок секции купе, мм с каждой стороны:
  // ящик выходит в проём между дверями, не задевая их.
  spacer?: number;
  // Купе: днища ящиков разных секций (ширина секций может различаться).
  bottoms?: Array<{ length: number; width: number; count: number }>;
  // Купе: выдвижных полок на тех же направляющих.
  trays?: number;
};

// Секция купе: внутренний проём от left шириной width, мм. Высоты — низ
// детали от пола.
export type CabinetSection = {
  index: number;
  left: number;
  width: number;
  // Зоны сверху вниз: низ зоны и высота в свету.
  zones: Array<KupeZone & { from: number; height: number }>;
  // Полки на полкодержателях: высота и вид полки. Полки колонок — со своим
  // левым краем и шириной.
  shelves: Array<{ at: number; kind: string; left?: number; width?: number }>;
  rods: number[];
  // Брючницы: низ полки, под которой висит рамка.
  trousers: number[];
  // Стойки зон «две колонки»: левая грань, низ, высота.
  stands: Array<{ left: number; at: number; height: number; kind?: string }>;
  drawers: number;
  trays: number;
  // Ящики и выдвижные полки секции: между проставками, в проёме двери.
  drawer: {
    frontLeft: number;
    frontWidth: number;
    boxLeft: number;
    boxWidth: number;
    spacerLeft: number;
    spacerRight: number;
    // Низы фасадов и коробов ящиков, низы выдвижных полок.
    frontsAt: number[];
    boxesAt: number[];
    traysAt: number[];
    // Блоки под проставки: низ и высота.
    drawerBlock: { at: number; height: number } | null;
    trayBlock: { at: number; height: number } | null;
  } | null;
};

export type KupeLayout = {
  sections: CabinetSection[];
  // Левые грани перегородок, мм от левого края шкафа.
  partitions: number[];
  doors: {
    count: number;
    width: number;
    height: number;
    bottom: number;
    overlap: number;
    // Отступ лицевой дорожки двери от передней кромки корпуса.
    tracks: number[];
  };
};

// Сдвинуть или вернуть на место дверь-купе index. shifts — насколько
// каждая дверь сейчас сдвинута от своего места, мм (минус — влево).
// Дверь едет по своей дорожке: передняя проходит перед соседней задней,
// задняя — за передней. Двери одной дорожки друг через друга не проходят,
// и дверь не выходит за края шкафа. Сдвигаемая дверь закрывает соседнюю
// с перехлёстом целиком, если ей хватает места; едет туда, где места
// больше (передняя при равенстве влево, задняя вправо). Закрытая дверь
// возвращается на место и отодвигает назад двери своей дорожки, которые
// заехали на её место.
export function slideKupeDoor(
  doors: Pick<KupeLayout["doors"], "count" | "width" | "overlap">,
  shifts: number[],
  index: number,
): number[] {
  const { count, width: w, overlap: o } = doors;
  const step = w - o;
  const total = count * w - (count - 1) * o;
  const next = Array.from({ length: count }, (_, j) => shifts[j] ?? 0);
  const at = (j: number) => j * step + next[j];
  if (index < 0 || index >= count) return next;

  const close = (j: number) => {
    next[j] = 0;
    if (j >= 2 && at(j - 2) + w > at(j)) close(j - 2);
    if (j + 2 < count && at(j + 2) < at(j) + w) close(j + 2);
  };
  if (next[index] !== 0) {
    close(index);
    return next.map((shift) => round(shift));
  }

  // Соседние двери другой дорожки сначала встают на место: иначе дверь
  // уедет за них или перед ними, и проём останется закрытым.
  for (const side of [index - 1, index + 1]) {
    if (side >= 0 && side < count && next[side] !== 0) close(side);
  }
  const x = at(index);
  const leftLimit = index >= 2 ? at(index - 2) + w : 0;
  const rightLimit = index + 2 < count ? at(index + 2) : total;
  const left = index > 0 ? Math.max(0, Math.min(step, x - leftLimit)) : 0;
  const right =
    index < count - 1 ? Math.max(0, Math.min(step, rightLimit - (x + w))) : 0;
  const front = index % 2 === 1;
  if (left === 0 && right === 0) return next;
  const goLeft = left > right || (left === right && front);
  next[index] = round(goLeft ? -left : right);
  return next;
}

// Части названия детали купе: «полка, секция 2».
export function sectionSuffix(index: number) {
  return `, секция ${index + 1}`;
}

export type CabinetPart = ImportedDetail & {
  hardware?: HardwareItem[];
  milling?: PartMilling;
};

// Фрезеровка детали с одним пазом под LED-профиль вдоль переднего торца
// (сторона top).
function ledMilling(indent: number, slot = LED_GROOVE): PartMilling {
  return {
    corners: { topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0 },
    bevels: { top: 0, right: 0, bottom: 0, left: 0 },
    grooves: [{ side: "top", indent, width: slot.width, depth: slot.depth }],
  };
}

// Один шкаф — одна группа: в калькуляторе клиент видит его габариты,
// а детали — только менеджер.
export function cabinetGroupLabel(spec: CabinetSpec) {
  const name = spec.name.trim() || CABINET_KINDS[spec.kind].label;
  const side =
    spec.kind === "wardrobe" &&
    (spec.shape === "cornerLeft" || spec.shape === "cornerRight")
      ? (spec.sideModules ?? []).reduce((sum, item) => sum + item.width, 0)
      : 0;
  if (side > 0) {
    return `${name} угловой ${spec.width} + ${side}×${spec.height}×${spec.depth} мм`;
  }
  return `${name} ${spec.width}×${spec.height}×${spec.depth} мм`;
}

export type CabinetResult = {
  parts: CabinetPart[];
  back: { length: number; width: number } | null;
  problems: string[];
  // Для рисунка вида спереди, мм от пола.
  shelvesAt: number[];
  // Где полки могут стоять: от верха дна (или полки над ящиками) до низа
  // крыши, мм от пола.
  shelfSpace?: [number, number];
  // Перегородка: левая пласть от левого края корпуса, мм.
  partitionAt?: number;
  doorWidth: number;
  doorHeight: number;
  drawers: CabinetDrawers | null;
  kupe: KupeLayout | null;
  // Левый край первой двери, если дверь сдвинута глухой частью, и
  // заглушка: левый край и ширина.
  gaps?: ReturnType<typeof faceGaps>;
  doorLeft?: number;
  blindPanel?: { left: number; width: number } | null;
  // Штанги шкафа (не купе): высота оси от пола.
  rods?: number[];
  // Складные двери: ширина створки.
  leafWidth?: number;
  // Диагональный угловой модуль: две задние стенки ХДФ, по стенам.
  diagonalBacks?: Array<{ length: number; width: number }>;
  // Шкаф из модулей: каждый модуль со своим корпусом и местом.
  set?: WardrobeSet;
};

export type WardrobePlaced = {
  // «М1» — модуль главной стены, «Б1» — боковой.
  code: string;
  // 0 — главная стена, 1 — боковая слева, 2 — боковая справа.
  wall: 0 | 1 | 2;
  // Отступ вдоль стены от её начала (у боковой — от угла), мм.
  at: number;
  spec: CabinetSpec;
  result: CabinetResult;
};

export type WardrobeSet = {
  modules: WardrobePlaced[];
  // Длина рядов: главной и боковой стены, мм.
  length: number;
  sideLength: number;
  backs: Array<{ length: number; width: number; count: number }>;
};

export function hingeCount(doorHeight: number) {
  if (doorHeight <= 900) return 2;
  if (doorHeight <= 1600) return 3;
  if (doorHeight <= 2000) return 4;
  return 5;
}

const round = (value: number) => Math.round(value * 10) / 10;

// Направляющая ящика на боковине корпуса: место по высоте от низа
// боковины, кернения от переднего торца.
export function slideItem(height: number, slide: number): HardwareItem {
  return {
    ...createHardware("slide", "top"),
    count: 1,
    offset: height,
    spacing: slide,
  };
}

// Присадка двери-купе Hettich TopLine L (каталог Sliding & Folding
// 2025, с. 17, чертёж двери): Ø5 × 12 под ходовой ролик сверху и
// направляющий элемент снизу — ряды в 10 и 42 мм от верхнего и нижнего
// края, по два отверстия в 68 и 132 мм от каждого бокового края.
export const TOPLINE_DOOR_ROWS = [10, 42];
export const TOPLINE_DOOR_COLUMNS = [68, 132];
export function topLineDoorHoles(doorWidth: number): HardwareItem[] {
  const places = [
    ...TOPLINE_DOOR_COLUMNS,
    ...TOPLINE_DOOR_COLUMNS.map((at) => round(doorWidth - at)).reverse(),
  ];
  if (doorWidth < 2 * TOPLINE_DOOR_COLUMNS[1] + 10) return [];
  return TOPLINE_DOOR_ROWS.map((row) => ({
    ...createHardware("hole", "left"),
    count: places.length,
    places,
    indent: row,
    mirror: true,
    holes: [{ diameter: 5, depth: 12 }],
  }));
}

// Стяжка не для этой толщины плиты.
export function jointConnectorProblem(
  joint: CabinetJoint,
  hardware: CabinetHardware | undefined,
  t: number,
) {
  if (joint !== "minifix" || !hardware?.connector) return null;
  const model = connectorModel(hardware.connector);
  if (!model) return null;
  const [min, max] = model.thickness;
  return t < min || t > max
    ? `${model.name}: плита ${min}–${max} мм, а у вас ${t} мм — выберите другую стяжку или конфирматы.`
    : null;
}

// Отверстие под полкодержатель выбранной системы: Ø5 × 12, у скрытого
// Italiana Ferramenta KINTAI — Ø5 × 9 (справочник Italiana Ferramenta).
export function shelfPinHole(hardware?: CabinetHardware) {
  const support = SHELF_SUPPORTS[hardware?.shelves ?? "pin"];
  return { diameter: 5, depth: support?.pinDepth ?? 12 };
}

// Петля на фасаде по системе: чашка своей глубины и, если у системы есть
// модель, отверстия под крепёж петли по её схеме (Hettich 52 × 5,5,
// Samet и Nuomi 48 × 6).
export function hingeItem(
  system: HingeSystem,
  side: "top" | "bottom",
  places: Partial<HardwareItem>,
): HardwareItem {
  return {
    ...createHardware("hinge", side),
    ...places,
    holes: [
      { diameter: 35, depth: system.cupDepth },
      ...(system.model && system.pilot ? [{ ...system.pilot }] : []),
    ],
    ...(system.model ? { model: system.model } : {}),
  };
}

// Фасады: двери, фасады ящиков и заглушки — из плиты фасадов.
export const isFacadePart = (part: Pick<CabinetPart, "title">) =>
  /: (дверь|фасад ящика|заглушка)/.test(part.title);

// Лист для детали: фасады — из листа фасадов, остальное — из листа
// корпуса. Плита неизвестна — лист 2750 × 1830.
export function partSheet(
  part: Pick<CabinetPart, "title">,
  sheets?: CabinetSheets,
): SheetSize {
  return (
    (isFacadePart(part) ? (sheets?.facade ?? sheets?.body) : sheets?.body) ??
    FALLBACK_SHEET
  );
}

// Деталь с текстурой режется длиной вдоль листа, без текстуры — как
// поместится. Размер листа — выбранной плиты за вычетом торцовки.
export function partFitsSheet(
  part: Pick<CabinetPart, "length" | "width" | "fixedGrain" | "title">,
  sheets?: CabinetSheets,
) {
  return fitsSheet(
    {
      length: part.length,
      width: part.width,
      grain: part.fixedGrain ? "fixed" : "free",
    },
    partSheet(part, sheets),
  );
}

// Ошибка, если хоть одна деталь не помещается в свой лист: такой заказ
// в распил не уходит.
export function sheetProblem(parts: CabinetPart[], sheets?: CabinetSheets) {
  const bad = parts.filter((part) => !partFitsSheet(part, sheets));
  if (bad.length === 0) return null;
  const bySheet = new Map<string, CabinetPart[]>();
  for (const part of bad) {
    const sheet = partSheet(part, sheets);
    const key = `${sheetLabel(sheet)}|${sheetLabel(usableSheet(sheet))}`;
    bySheet.set(key, [...(bySheet.get(key) ?? []), part]);
  }
  return [...bySheet.entries()]
    .map(([key, items]) => {
      const [full, usable] = key.split("|");
      return `Не помещается в лист ${full} (полезно ${usable} после торцовки, текстура вдоль длины): ${items
        .map(
          (part) =>
            `${part.title.replace(/^[^:]*: /, "").replace(/ \(.*\)$/, "")} ${Math.round(part.length)} × ${Math.round(part.width)}`,
        )
        .join(", ")}.`;
    })
    .concat("Уменьшите размер или выберите плиту с большим листом.")
    .join(" ");
}

// Крепёж корпуса: отверстия в боковинах и в торцах крыши и дна под
// выбранное соединение.
export function bodyJoints(
  joint: CabinetJoint,
  t: number,
  D: number,
  plinth: number,
  connector?: string,
) {
  // Модель стяжки: корпус и канал в крыше и дне, ответное отверстие в
  // боковине. По умолчанию — эксцентрик Ø15 с каналом Ø8 × 34.
  const model = connectorModel(connector) ?? connectorModel("cam15-34")!;
  // Шканты: два на стык (между эксцентриками), в неглубоком корпусе —
  // один посередине.
  const dowelPlaces =
    D >= 400 ? { count: 2, offset: DOWEL_OFFSET } : { count: 1, offset: 0 };
  const withDowels = joint !== "confirmat";
  // Конфирматов на стык: два, в глубоком корпусе — три.
  const confirmatPlaces =
    D >= 600
      ? { count: 3, offset: MINIFIX_OFFSET }
      : { count: 2, offset: MINIFIX_OFFSET };

  // Боковины: под минификс — отверстия под шток, под конфирмат — сквозные
  // Ø7 по центру толщины крыши (у верхнего торца) и дна (над цоколем).
  const sideHardware = (): HardwareItem[] => {
    const rows = (side: "left" | "right", indent: number): HardwareItem[] => {
      const fasteners =
        joint === "minifix"
          ? {
              ...createHardware("faceRow", side),
              indent,
              offset: MINIFIX_OFFSET,
              holes: [{ ...model.partner }],
            }
          : {
              ...createHardware("faceRow", side),
              ...confirmatPlaces,
              indent,
              holes: [{ diameter: 7, depth: 0 }],
            };
      // Шканты между крепежом: держат крышу и дно ровно, пока затягивают.
      const dowels = {
        ...createHardware("faceRow", side),
        ...dowelPlaces,
        indent,
        holes: [{ diameter: 8, depth: 12 }],
      };
      return withDowels ? [fasteners, dowels] : [fasteners];
    };
    // Цоколь крепится евровинтом насквозь через боковину у переднего края.
    const plinthScrew =
      plinth > 0
        ? [
            {
              ...createHardware("faceRow", "left"),
              count: 1,
              offset: round(D - t / 2),
              indent: round(plinth / 2),
              holes: [{ diameter: 7, depth: 0 }],
            },
          ]
        : [];
    return [
      ...rows("right", round(t / 2)),
      ...rows("left", round(plinth + t / 2)),
      ...plinthScrew,
    ];
  };

  // Крыша и дно: эксцентрики или конфирматы в торец к обеим боковинам.
  const fasteners = (): HardwareItem =>
    joint === "minifix"
      ? {
          ...createHardware("minifix", "left"),
          mirror: true,
          offset: MINIFIX_OFFSET,
          indent: model.indent,
          holes: model.holes.map((hole) => ({ ...hole })),
          ...(model.id !== "cam15-34" ? { model: model.id } : {}),
        }
      : {
          ...createHardware("confirmatEdge", "left"),
          ...confirmatPlaces,
          mirror: true,
        };
  const dowels = (): HardwareItem => ({
    ...createHardware("dowelEdge", "left"),
    ...dowelPlaces,
    mirror: true,
    holes: [{ diameter: 8, depth: 20 }],
  });
  const roofHardware = () =>
    withDowels ? [fasteners(), dowels()] : [fasteners()];
  return { sideHardware, roofHardware, confirmatPlaces };
}

// Короба ящиков: боковины по длине короба (по системе направляющих) и две
// стенки между ними на конфирматах (сквозные Ø7 в боковинах, в торец стенок).
//
// Под скрытые направляющие (system.box) дно — из плиты корпуса, между
// боковинами и стенками, поднято на bottomRecess над низом короба (там
// идёт направляющая). Крючки входят в наружную пласть задней стенки.
function drawerBoxParts(
  name: string,
  length: number,
  boxHeight: number,
  boxWidth: number,
  t: number,
  count: number,
  suffix = "",
  kind = "ящик",
  system?: DrawerSystem,
  plan?: RunnerPlan,
  tool = punch,
): CabinetPart[] {
  const bottomLength = round(boxWidth - 2 * t);
  const bottomWidth = round(length - 2 * t);
  const undermount = system?.box;
  const rise = undermount?.bottomRecess ?? 0;
  const wallHeight = round(boxHeight - rise);
  // Привязки под конфирматы общие для сопряжённых деталей. Уводим ось
  // от крючков (11 мм) и избегаем совпадения отверстий на низкой стенке.
  const off = Math.min(
    DRAWER_CONFIRMAT_OFFSET,
    Math.floor((wallHeight - 12) / 2),
  );
  const boxScrews = (side: "left" | "right") => ({
    ...createHardware("faceRow", side),
    count: 2,
    offset: off,
    places: [rise + off, boxHeight - off],
    indent: round(t / 2),
    holes: [{ diameter: 7, depth: 0 }],
  });
  const wallScrews = {
    ...createHardware("confirmatEdge", "left"),
    count: 2,
    offset: off,
    mirror: true,
  };
  const catches = plan?.catches;
  const catchHoles: HardwareItem[] = catches
    ? [
        {
          ...createHardware("hole", "bottom"),
          edge: true,
          z: catches.z,
          count: 4,
          places: [
            ...catches.x,
            ...catches.x.map((x) => round(bottomLength - x)),
          ],
          holes: [{ ...tool }],
        },
      ]
    : [];
  const hooks: HardwareItem[] = catches
    ? [
        {
          ...createHardware("faceRow", "bottom"),
          count: 2,
          offset: 7,
          indent: 11,
          holes: [{ diameter: 6, depth: 10 }],
        },
      ]
    : [];
  return [
    ...[false, ...(plan?.side.length ? [true] : [])].map(
      (left): CabinetPart => ({
        title: `${name}: ${kind} боковина${plan?.side.length ? (left ? " левая" : " правая") : ""}${suffix}`,
        length,
        width: boxHeight,
        quantity: plan?.side.length ? count : 2 * count,
        edgedSides: ["top"],
        fixedGrain: true,
        hardware: [
          boxScrews("left"),
          boxScrews("right"),
          ...(undermount
            ? [
                {
                  ...createHardware("faceRow", "bottom"),
                  count: 2,
                  offset: DRAWER_BOTTOM_SCREW,
                  indent: round(undermount.bottomRecess + t / 2),
                  holes: [{ diameter: 7, depth: 0 }],
                },
              ]
            : []),
          ...(plan?.side.length
            ? [
                {
                  ...createHardware("faceRow", "bottom"),
                  places: left
                    ? plan.side.map((x) => round(length - x))
                    : plan.side,
                  count: plan.side.length,
                  indent: round(boxHeight / 2),
                  holes: [{ ...tool }],
                },
              ]
            : []),
        ],
      }),
    ),
    ...(undermount
      ? [
          {
            title: `${name}: ${kind} дно${suffix}`,
            length: bottomLength,
            width: bottomWidth,
            quantity: count,
            edgedSides: [] as CabinetPart["edgedSides"],
            fixedGrain: false,
            hardware: [
              {
                ...createHardware("confirmatEdge", "left"),
                count: 2,
                offset: round(DRAWER_BOTTOM_SCREW - t),
                mirror: true,
              },
            ],
          },
        ]
      : []),
    ...[false, ...(undermount ? [true] : [])].map(
      (rear): CabinetPart => ({
        title: `${name}: ${kind} ${rear ? "задняя стенка" : "стенка"}${suffix}`,
        length: bottomLength,
        width: wallHeight,
        quantity: undermount ? count : 2 * count,
        edgedSides: ["top"],
        fixedGrain: true,
        hardware: [{ ...wallScrews }, ...(rear ? hooks : catchHoles)],
      }),
    ),
  ];
}

export function buildCabinet(
  spec: CabinetSpec,
  thickness: number,
  facadeThickness?: number,
): CabinetResult {
  const t = thickness > 0 ? thickness : 16;
  if (spec.kind === "kupe") return buildKupe(spec, t);
  const W = spec.width;
  const H = spec.height;
  const D = spec.depth;
  const plinth = Math.max(0, spec.plinth);
  const shelves = Math.max(0, Math.min(12, Math.round(spec.shelves)));
  const doors = spec.doors;
  const problems: string[] = [];
  const name = spec.name.trim() || CABINET_KINDS[spec.kind].label;

  if (!(W >= 2 * t + 100 && H >= 2 * t + plinth + 100 && D >= 100)) {
    problems.push("Слишком маленький корпус для такой толщины плиты.");
  }

  const innerWidth = W - 2 * t;
  const parts: CabinetPart[] = [];

  const joint: CabinetJoint = spec.joint ?? "minifix";
  // Паз 10 мм глубиной режем в плите от 14 мм: под пазом остаётся 4 мм.
  const slot =
    spec.led === "bottom" && spec.ledSlot ? spec.ledSlot : LED_GROOVE;
  const ledFits = t >= slot.depth + 4;
  const led: CabinetLed = ledFits ? (spec.led ?? "none") : "none";
  if (!ledFits && (spec.led ?? "none") !== "none") {
    problems.push(
      `Паз ${slot.width}×${slot.depth} под подсветку не сделать в плите ${t} мм: нужна толщина от ${slot.depth + 4} мм.`,
    );
  }
  const { sideHardware, roofHardware, confirmatPlaces } = bodyJoints(
    joint,
    t,
    D,
    plinth,
    spec.hardware?.connector,
  );
  const connectorProblem = jointConnectorProblem(joint, spec.hardware, t);
  if (connectorProblem) problems.push(connectorProblem);

  // Ящики: накладные фасады снизу вверх от цоколя с зазором DOOR_GAP.
  // У тумбы без дверей фасады делят всю высоту, иначе — по DRAWER_FRONT,
  // а над ними полка и двери.
  const drawerCount =
    spec.kind === "wall"
      ? 0
      : Math.max(0, Math.min(6, Math.round(spec.drawers ?? 0)));
  const fill =
    drawerCount > 0 && doors === 0 && spec.kind === "base" && !spec.openAbove;
  const gaps = faceGaps(spec);
  const upperGap = gaps.top;
  const frontGap = gaps.stack;
  let frontHeight =
    drawerCount === 0
      ? 0
      : fill
        ? round(
            (H -
              plinth -
              upperGap -
              gaps.bottom -
              (drawerCount - 1) * frontGap) /
              drawerCount,
          )
        : spec.openAbove && spec.niche
          ? Math.floor(
              ((H - t - plinth - gaps.bottom - spec.niche) / drawerCount -
                frontGap) *
                10,
            ) / 10
          : DRAWER_FRONT;

  let heights: number[] | undefined;
  if (fill && spec.drawerRows) {
    try {
      const custom = divide(
        spec.drawerRows,
        round(H - plinth - upperGap - gaps.bottom),
        frontGap,
      );
      if (custom.length !== drawerCount || custom.some((h) => h < 100))
        throw Error();
      heights = custom;
      frontHeight = Math.min(...custom);
    } catch {
      problems.push(
        "Проверьте высоты фасадов снизу вверх. Нужно " +
          drawerCount +
          " значений от 100 мм с учётом зазоров. Используйте * для остатка.",
      );
    }
  }
  const drawerBlock = heights
    ? round(H - plinth - upperGap - gaps.bottom + frontGap)
    : drawerCount * (frontHeight + frontGap);
  const bottomTop = plinth + t;
  const roofBottom = H - t;
  const fixedShelfAt =
    drawerCount > 0 && !fill
      ? round(plinth + gaps.bottom + drawerBlock - t)
      : null;
  if (drawerCount > 0 && !fill && H - plinth - drawerBlock < 300) {
    problems.push("Ящики занимают почти всю высоту: уменьшите число ящиков.");
  }
  if (drawerCount > 0 && led === "sides") {
    problems.push(
      "Направляющие ящиков закроют паз подсветки в боковинах: выберите подсветку под полками.",
    );
  }
  if (drawerCount > 0 && frontHeight < 100) {
    problems.push("Фасад ящика ниже 100 мм: уменьшите число ящиков.");
  }

  // Полки ровно делят пространство между дном (или полкой над ящиками) и
  // крышей. В тумбе, где ящики на всю высоту, полок нет.
  // Штанга: шляпная полка в KUPE_HAT_SPACE под крышей, штанга под ней,
  // ниже — место для одежды на вешалках до дна или полки над ящиками.
  const rod = Boolean(spec.rod) && spec.kind === "wardrobe" && !fill;
  const shelfCount = fill ? 0 : rod ? 1 : shelves;
  const shelvesFrom = fixedShelfAt !== null ? fixedShelfAt + t : bottomTop;
  const step = (roofBottom - shelvesFrom - shelfCount * t) / (shelfCount + 1);
  const ownHeights =
    !rod &&
    shelfCount > 0 &&
    spec.shelfHeights?.length === shelfCount &&
    spec.shelfHeights.every((value) => Number.isFinite(value))
      ? placeShelves(spec.shelfHeights, shelvesFrom, roofBottom, t)
      : null;
  const shelvesAt = rod
    ? [round(roofBottom - KUPE_HAT_SPACE - t)]
    : (ownHeights ??
      Array.from({ length: shelfCount }, (_, index) =>
        round(shelvesFrom + step * (index + 1) + t * index),
      ));
  // Перегородка: секции не уже PARTITION_MIN_SECTION в свету.
  const rails = Boolean(spec.rails);
  let partitionAt: number | null = null;
  if (spec.partition !== undefined && Number.isFinite(spec.partition)) {
    if (drawerCount > 0 || rod || spec.openAbove) {
      problems.push(
        "Перегородку ставим только в корпус без ящиков: уберите ящики или перегородку.",
      );
    } else if (innerWidth - t < 2 * PARTITION_MIN_SECTION) {
      problems.push(
        `Корпус узкий для перегородки: в каждой секции нужно от ${PARTITION_MIN_SECTION} мм.`,
      );
    } else {
      partitionAt = round(
        Math.min(
          Math.max(spec.partition, t + PARTITION_MIN_SECTION),
          W - t - PARTITION_MIN_SECTION - t,
        ),
      );
    }
  }
  // Крыша и дно: сквозные Ø7 под конфирматы перегородки, по центру её
  // толщины.
  const partitionScrews = (): HardwareItem[] =>
    partitionAt === null
      ? []
      : [
          {
            ...createHardware("faceRow", "left"),
            ...confirmatPlaces,
            indent: round(partitionAt + t / 2 - t),
            holes: [{ diameter: 7, depth: 0 }],
          },
        ];
  const rods = rod ? [round(shelvesAt[0] - KUPE_ROD_BELOW_SHELF)] : [];
  if (rod && rods[0] - shelvesFrom < KUPE_HANGING_SHORT) {
    problems.push(
      `Под штангой ${Math.round(rods[0] - shelvesFrom)} мм — короткая одежда не поместится (нужно от ${KUPE_HANGING_SHORT} мм): уберите ящики или выберите полки.`,
    );
  }
  const pins = [
    ...(fixedShelfAt !== null ? [fixedShelfAt] : []),
    ...shelvesAt,
  ].map((shelf) => ({
    ...createHardware("shelfPins", "top"),
    count: 1,
    offset: round(shelf - PIN_BELOW_SHELF),
    holes: [shelfPinHole(spec.hardware)],
  }));

  // Двери накладные: от верха ящиков (или цоколя) до верха корпуса с
  // зазором. Петли на фасаде стоят на отступе HINGE_OFFSET от концов двери,
  // ответные планки — на тех же высотах на боковине, к которой навешена
  // дверь.
  const doorBottom = round(plinth + gaps.bottom + drawerBlock);
  const doorHeight = round(H - doorBottom - (doors > 0 ? upperGap : 0));
  const blind =
    doors === 1 && spec.blind && spec.blind.width > 0
      ? {
          side: spec.blind.side,
          width: Math.min(spec.blind.width, W - 200),
        }
      : null;
  const doorWidth =
    doors > 0
      ? blind
        ? round(W - blind.width - 2 * DOOR_GAP)
        : round(
            (W - gaps.left - gaps.right - gaps.between * (doors - 1)) / doors,
          )
      : 0;
  // Одна дверь: петли на стороне без заглушки или по выбору.
  const hingeRight =
    doors === 1 && (blind ? blind.side === "left" : spec.hinge === "right");
  // Подъёмная или выдвижная дверь — без петель.
  const lift = Boolean(spec.lift || spec.pullOut) && doors === 1;
  if (spec.gaps && !blind && spec.doorStyle !== "folding") {
    if (
      !lift &&
      doors &&
      (((doors === 2 || !hingeRight) && gaps.left >= t) ||
        ((doors === 2 || hingeRight) && gaps.right >= t))
    )
      problems.push(
        "Со стороны петли фасад должен перекрывать боковину. Уменьшите боковой зазор.",
      );
    if (
      (doors === 2 && gaps.between === 0) ||
      ((drawerCount > 1 || (drawerCount && doors)) && frontGap === 0)
    )
      problems.push("Между подвижными фасадами нужен зазор.");
  }
  // Складные двери Hettich WingLine L: петель по высоте створки по их
  // таблице (до 1000 — 2, до 1700 — 3, до 2200 — 4, до 2400 — 5).
  const foldingDoor = spec.doorStyle === "folding" && doors > 0 && !lift;
  const hinges = foldingDoor
    ? wingLineHinges(doorHeight)
    : hingeCount(doorHeight);
  const hingeZones = [
    ...(fixedShelfAt !== null ? [fixedShelfAt] : []),
    ...shelvesAt,
  ].map((shelf): ShelfZone => [shelf, shelf + t]);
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
  if (doors > 0 && stuck !== undefined && !lift) {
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
  const plates = (): HardwareItem[] =>
    hingeHeights.map((height) => ({
      ...createHardware("hingePlate", "top"),
      count: 1,
      offset: height,
    }));
  // Одна дверь навешена на левую (или правую) боковину, две — каждая на
  // свою. Подъёмная дверь — без петель.
  const platesOn = (label: string) =>
    lift
      ? []
      : doors === 2 ||
          (doors === 1 && label === (hingeRight ? "правая" : "левая"))
        ? plates()
        : [];
  // Тумба под мойку: боковины сверху крепятся к царгам — по одному
  // сквозному Ø7 по центру каждой царги.
  const bodySide = (): HardwareItem[] =>
    rails
      ? [
          ...sideHardware().filter((item) => item.side !== "right"),
          {
            ...createHardware("faceRow", "right"),
            count: 2,
            offset: RAIL_WIDTH / 2,
            indent: round(t / 2),
            holes: [{ diameter: 7, depth: 0 }],
          },
        ]
      : sideHardware();

  for (const label of ["левая", "правая"]) {
    parts.push({
      title: `${name}: боковина ${label}`,
      length: H,
      width: D,
      quantity: 1,
      edgedSides: ["top"],
      fixedGrain: true,
      hardware: [...bodySide(), ...pins, ...platesOn(label)],
      ...(led === "sides"
        ? {
            milling: ledMilling(
              doors > 0 ? LED_SIDE_INDENT_DOORS : LED_SIDE_INDENT,
            ),
          }
        : {}),
    });
  }

  if (rails) {
    parts.push({
      title: `${name}: царга`,
      length: innerWidth,
      width: RAIL_WIDTH,
      quantity: 2,
      edgedSides: ["top"],
      fixedGrain: true,
      hardware: [
        {
          ...createHardware("confirmatEdge", "left"),
          count: 1,
          offset: 0,
          mirror: true,
        },
        // Перегородка сверху крепится к обеим царгам: Ø7 по центру.
        ...(partitionAt !== null
          ? [
              {
                ...createHardware("faceRow", "left"),
                count: 1,
                offset: 0,
                indent: round(partitionAt + t / 2 - t),
                holes: [{ diameter: 7, depth: 0 }],
              },
            ]
          : []),
      ],
    });
  } else {
    parts.push({
      title: `${name}: крыша`,
      length: innerWidth,
      width: D,
      quantity: 1,
      edgedSides: ["top"],
      fixedGrain: true,
      hardware: [...roofHardware(), ...partitionScrews()],
    });
  }
  parts.push({
    title: `${name}: дно`,
    length: innerWidth,
    width: D,
    quantity: 1,
    edgedSides: ["top"],
    fixedGrain: true,
    hardware: [...roofHardware(), ...partitionScrews()],
    ...(led === "bottom"
      ? { milling: ledMilling(spec.ledSlot?.indent ?? LED_BOTTOM_INDENT, slot) }
      : {}),
  });
  if (partitionAt !== null) {
    parts.push({
      title: `${name}: перегородка`,
      length: round(roofBottom - bottomTop),
      width: D,
      quantity: 1,
      edgedSides: ["top"],
      fixedGrain: true,
      hardware: [
        // Снизу — в дно; сверху — в крышу, а у тумбы с царгами — по
        // одному в переднюю и заднюю царгу.
        ...(rails
          ? [
              {
                ...createHardware("confirmatEdge", "left"),
                ...confirmatPlaces,
              },
              {
                ...createHardware("confirmatEdge", "right"),
                count: 2,
                offset: RAIL_WIDTH / 2,
              },
            ]
          : [
              {
                ...createHardware("confirmatEdge", "left"),
                ...confirmatPlaces,
                mirror: true,
              },
            ]),
        // Сквозные Ø5: полкодержатели с обеих сторон в одном отверстии.
        ...shelvesAt.map((shelf) => ({
          ...createHardware("shelfPins", "top"),
          count: 1,
          offset: round(shelf - PIN_BELOW_SHELF - bottomTop),
          holes: [{ diameter: 5, depth: 0 }],
        })),
      ],
    });
  }

  if (fixedShelfAt !== null) {
    parts.push({
      title: `${name}: полка над ящиками`,
      length: innerWidth - 2 * SHELF_CLEARANCE,
      width: D - SHELF_SETBACK,
      quantity: 1,
      edgedSides: ["top"],
      fixedGrain: true,
    });
  }

  if (shelfCount > 0) {
    // С перегородкой полки в обеих секциях: одной длины — одна строка.
    const lengths =
      partitionAt === null
        ? [innerWidth - 2 * SHELF_CLEARANCE]
        : [
            round(partitionAt - t - 2 * SHELF_CLEARANCE),
            round(W - t - partitionAt - t - 2 * SHELF_CLEARANCE),
          ];
    const same =
      lengths.length === 1 || Math.abs(lengths[0] - lengths[1]) < 0.5;
    (same ? [lengths[0]] : lengths).forEach((length, index) => {
      parts.push({
        title: `${name}: полка${index > 0 ? ", секция 2" : ""}`,
        length,
        width: D - SHELF_SETBACK,
        quantity: shelfCount * (same ? lengths.length : 1),
        edgedSides: ["top"],
        fixedGrain: true,
        ...(led === "shelves" ? { milling: ledMilling(LED_SHELF_INDENT) } : {}),
      });
    });
  }

  if (plinth > 0) {
    parts.push({
      title: `${name}: цоколь`,
      length: innerWidth,
      width: plinth,
      quantity: 1,
      edgedSides: ["top"],
      fixedGrain: true,
      hardware: [
        {
          ...createHardware("confirmatEdge", "left"),
          count: 1,
          offset: 0,
          mirror: true,
        },
      ],
    });
  }

  const hingeKind = hingeSystem(spec.hardware?.hinges);
  if(doors>0&&!lift&&!foldingDoor){
 const mount=mountFor(spec.hardware,t-(blind?DOOR_GAP:doors===2?Math.max(gaps.left,gaps.right):hingeRight?gaps.right:gaps.left))
 if(!canSwing(mount))problems.push("Недостаточно наложения для расчётной петли. Уменьшите боковой зазор или отступ чашки и проверьте планку.")
 if((spec.hardware?.cupGap??5)!==mount.cupGap||(spec.hardware?.plateHeight??0)!==mount.plateHeight)problems.push("Проверьте отступ чашки (3–7 мм) и высоту планки (0–6 мм).")
 }
  if (doors > 0 && !lift) {
    const hingeProblem = hingeSystemProblem(hingeKind, facadeThickness ?? t);
    if (hingeProblem) problems.push(hingeProblem);
    else if ((facadeThickness ?? t) <= hingeKind.cupDepth)
      problems.push(
        `Фасад слишком тонкий для чашки петли глубиной ${hingeKind.cupDepth} мм. Выберите более толстый фасад или другую петлю.`,
      );
  }
  // Складные двери: створки вдвое уже двери, механизм (WingLine L или
  // аналог) держит створку 250–600 мм и высотой до 2400 мм.
  const folding = spec.doorStyle === "folding" && doors > 0 && !lift;
  const leafWidth = folding ? round((doorWidth - DOOR_GAP) / 2) : 0;
  if (folding && (leafWidth < FOLD_LEAF_MIN || leafWidth > FOLD_LEAF_MAX)) {
    problems.push(
      `Створка складной двери ${leafWidth} мм: механизм держит створки от ${FOLD_LEAF_MIN} до ${FOLD_LEAF_MAX} мм — ${leafWidth < FOLD_LEAF_MIN ? "сделайте одну дверь на модуль или модуль шире" : "сделайте две двери или модуль уже"}.`,
    );
  }
  if (folding && (t < WINGLINE_L.door[0] || t > WINGLINE_L.door[1])) {
    problems.push(
      `Складные двери WingLine L — из плиты ${WINGLINE_L.door[0]}–${WINGLINE_L.door[1]} мм, а плита ${t} мм.`,
    );
  }
  if (folding && doorHeight > FOLD_MAX_HEIGHT) {
    problems.push(
      `Складная дверь высотой ${doorHeight} мм: механизм — до ${FOLD_MAX_HEIGHT} мм.`,
    );
  }
  if (doors > 0 && folding) {
    // Внешняя створка — на петлях к боковине (чашки у края, как у
    // двери). Внутренняя навешивается на внешнюю петлями механизма по его
    // шаблону: их не сверлим.
    const leaf = (label: string, hingeSide: "top" | "bottom" | null) => ({
      title: `${name}: дверь складная${label}`,
      length: doorHeight,
      width: leafWidth,
      quantity: 1,
      edgedSides: [
        "top",
        "right",
        "bottom",
        "left",
      ] as CabinetPart["edgedSides"],
      fixedGrain: true,
      hardware: hingeSide ? [hingeItem(hingeKind, hingeSide, hingePlaces)] : [],
    });
    if (doors === 1) {
      const side = hingeRight ? "top" : "bottom";
      // Левая и правая створка — зеркальные: подпись говорит, где петли.
      parts.push(
        leaf(
          `, створка у боковины (петли ${hingeRight ? "справа" : "слева"})`,
          side,
        ),
      );
      parts.push(leaf(", створка средняя", null));
    } else {
      parts.push(leaf(" левая, створка у боковины", "bottom"));
      parts.push(leaf(" левая, створка средняя", null));
      parts.push(leaf(" правая, створка средняя", null));
      parts.push(leaf(" правая, створка у боковины", "top"));
    }
  } else if (doors > 0) {
    const door = (label: string, hingeSide: "top" | "bottom") => ({
      title: `${name}: дверь${label}`,
      length: doorHeight,
      width: doorWidth,
      quantity: 1,
      edgedSides: [
        "top",
        "right",
        "bottom",
        "left",
      ] as CabinetPart["edgedSides"],
      fixedGrain: true,
      hardware: lift ? [] : [hingeItem(hingeKind, hingeSide,{...hingePlaces,indent:17.5+mountFor(spec.hardware,0).cupGap})],
    });
    if (doors === 1) {
      // Одна дверь — зеркальная деталь: подпись говорит, с какой стороны
      // петли, чтобы в цеху не перепутали сторону присадки.
      parts.push(
        door(
          lift ? "" : ` (петли ${hingeRight ? "справа" : "слева"})`,
          hingeRight ? "top" : "bottom",
        ),
      );
      if (blind) {
        parts.push({
          title: `${name}: заглушка`,
          length: doorHeight,
          width: round(blind.width - DOOR_GAP),
          quantity: 1,
          edgedSides: ["top", "right", "bottom", "left"],
          fixedGrain: true,
        });
      }
    } else {
      parts.push(door(" левая", "bottom"));
      parts.push(door(" правая", "top"));
    }
  }

  // Ящики: короб из боковин и двух стенок между ними на конфирматах,
  // дно ХДФ снизу, фасад накладной на саморезах изнутри.
  let drawers: CabinetDrawers | null = null;
  if (drawerCount > 0) {
    const system = drawerSystem(spec.hardware?.drawers);
    const longest = drawerSlide(system, D);
    const validLength =
      spec.slideLength === undefined ||
      (system.lengths.includes(spec.slideLength) &&
        spec.slideLength <= longest);
    const slide = validLength ? (spec.slideLength ?? longest) : 0;
    if (!validLength && longest)
      problems.push(
        `Направляющая ${spec.slideLength} мм не подходит. Выберите другую длину до ${longest} мм или автоматический подбор.`,
      );
    const boxLength = slide > 0 ? system.boxLength(slide) : 0;
    const lift = system.box
      ? system.box.minAxis - system.screwLine!
      : DRAWER_LIFT;
    const maxHeight = Math.floor(
      frontHeight -
        t -
        Math.max(
          DRAWER_TOP_GAP,
          system.box && drawerCount === 1 ? lift + t + 7 : lift + 7,
        ),
    );
    const plan = runnerPlan(system.id, slide, spec.youthSetup);
    const issue = toolProblem(spec.runnerTools, t, system.id);
    if (issue) problems.push(issue);
    const tools = spec.runnerTools ?? { cabinet: punch, drawer: punch };
    if (
      system.box &&
      (t < 12 ||
        system.box.bottomRecess + 50 >
          (spec.boxHeight ?? Math.floor(maxHeight / 10) * 10))
    )
      problems.push(
        "Для скрытых направляющих проверьте толщину плиты (от 12 мм) и высоту стенки над низом дна (от 50 мм).",
      );
    const autoHeight = Math.floor(maxHeight / 10) * 10;
    const validHeight =
      spec.boxHeight === undefined ||
      (Number.isInteger(spec.boxHeight) &&
        spec.boxHeight >= 60 &&
        spec.boxHeight <= maxHeight);
    if (!validHeight && maxHeight >= 60)
      problems.push(
        `Высота короба должна быть от 60 до ${maxHeight} мм. В макете показано ${autoHeight} мм.`,
      );
    const boxHeight = validHeight ? (spec.boxHeight ?? autoHeight) : autoHeight;
    const boxWidth = system.boxWidth(innerWidth, t);
    const depthAdvice = drawerDepthAdvice(system, D, t);
    if (depthAdvice) problems.push(depthAdvice);
    const systemProblem = drawerSystemProblem(system, t);
    if (systemProblem) problems.push(systemProblem);
    if (boxHeight < 60) problems.push("Фасад ящика слишком низкий для короба.");
    const frontsAt = Array.from({ length: drawerCount }, (_, index) =>
      round(
        plinth +
          gaps.bottom +
          index * frontGap +
          (heights
            ? heights.slice(0, index).reduce((a, b) => a + b, 0)
            : index * frontHeight),
      ),
    );
    const boxesAt = frontsAt.map((at, index) =>
      round(Math.max(at, index === 0 ? bottomTop : at) + lift),
    );
    if (system.box && boxWidth - 2 * t < 150)
      problems.push(
        "Между боковинами ящика нужно минимум 150 мм под фиксаторы.",
      );
    const active =
      slide > 0 &&
      !issue &&
      !plan.warning &&
      !systemProblem &&
      boxHeight >= 60 &&
      t >= 12 &&
      boxWidth - 2 * t >= 150 &&
      validHeight &&
      (!system.box || boxHeight - system.box.bottomRecess >= 50);
    drawers = {
      drilling: active
        ? plan
        : {
            ...plan,
            warning:
              plan.warning ?? "Проверьте параметры ящика. Присадка отключена.",
          },
      tools,
      count: drawerCount,
      frontWidth: round(W - gaps.left - gaps.right),
      ...(heights ? { heights } : {}),
      frontHeight,
      frontsAt,
      slide,
      system: system.id,
      boxLength,
      boxHeight,
      boxWidth,
      boxesAt,
      bottom: { length: boxLength, width: boxWidth },
      shelfAt: fixedShelfAt,
      // Под скрытые направляющие дно из плиты корпуса — ХДФ нет.
      ...(system.box ? { bottoms: [] } : {}),
    };
    if (active && plan.cabinet.length) {
      const runners = boxesAt.map((at) => ({
        ...slideItem(round(at + (system.screwLine ?? boxHeight / 2)), slide),
        depths: plan.cabinet,
        holes: [{ ...tools.cabinet }],
      }));
      for (const part of parts) {
        if (/: боковина (левая|правая)$/.test(part.title)) {
          part.hardware = [...(part.hardware ?? []), ...runners];
        }
      }
    }
    if (slide > 0 && boxHeight >= 60) {
      parts.push(
        ...drawerBoxParts(
          name,
          boxLength,
          boxHeight,
          boxWidth,
          t,
          drawerCount,
          "",
          "ящик",
          system,
          active ? plan : undefined,
          active ? tools.drawer : undefined,
        ),
      );
    }
    for (const [i, length] of (heights ?? [frontHeight]).entries())
      parts.push({
        title:
          `${name}: фасад ящика` + (heights ? " (ряд " + (i + 1) + ")" : ""),
        length,
        width: drawers.frontWidth,
        quantity: heights ? 1 : drawerCount,
        edgedSides: ["top", "right", "bottom", "left"],
        fixedGrain: true,
      });
  }

  const sheet = sheetProblem(parts, spec.sheets);
  if (sheet) problems.push(sheet);
  const back = spec.noBack
    ? null
    : {
        length: round(H - plinth - 2 * BACK_OVERLAP_GAP),
        width: round(W - 2 * BACK_OVERLAP_GAP),
      };

  return {
    parts,
    back,
    problems,
    shelvesAt,
    shelfSpace: [round(shelvesFrom), round(roofBottom)],
    ...(partitionAt !== null ? { partitionAt } : {}),
    doorWidth,
    doorHeight,
    drawers,
    kupe: null,
    gaps,
    doorLeft: blind?.side === "left" ? blind.width + DOOR_GAP : gaps.left,
    ...(rods.length ? { rods } : {}),
    ...(folding ? { leafWidth } : {}),
    blindPanel: blind
      ? {
          left: blind.side === "left" ? DOOR_GAP : W - blind.width,
          width: round(blind.width - DOOR_GAP),
        }
      : null,
  };
}

// Шкаф-купе: корпус с перегородками на конфирматах, секции своей ширины.
// В секции снизу ящики с вкладными фасадами или полка для обуви, выше
// наполнение (полки, штанги, брючница), сверху антресоль. Двери-купе
// TopLine L на двух дорожках перед корпусом.
function buildKupe(spec: CabinetSpec, t: number): CabinetResult {
  const W = spec.width;
  const H = spec.height;
  const D = spec.depth;
  const plinth = Math.max(0, spec.plinth);
  const problems: string[] = [];
  const name = spec.name.trim() || CABINET_KINDS.kupe.label;
  const config = kupeSections(spec);
  const k = config.length;
  const n = kupeDoorCount(spec);

  // Ширины секций: заданные как есть, остальное поровну.
  const span = W - 2 * t - (k - 1) * t;
  const fixed = config.reduce((sum, section) => sum + (section.width ?? 0), 0);
  const autoCount = config.filter((section) => !section.width).length;
  const autoWidth = autoCount > 0 ? (span - fixed) / autoCount : 0;
  const widths = config.map((section) =>
    round(section.width ? section.width : autoWidth),
  );
  const widthSum = widths.reduce((sum, width) => sum + width, 0);
  if (Math.abs(widthSum - span) > 1) {
    problems.push(
      `Сумма ширин секций ${Math.round(widthSum)} мм, а внутри шкафа ${Math.round(span)} мм: оставьте одну секцию «авто» или поправьте ширины.`,
    );
  }
  if (widths.some((width) => width < KUPE_MIN_SECTION)) {
    problems.push(
      `Секция уже ${KUPE_MIN_SECTION} мм — уменьшите число секций.`,
    );
  }
  if (H < 2 * t + plinth + 600 || D < 350) {
    problems.push("Слишком маленький шкаф-купе: высота или глубина.");
  }

  const joint: CabinetJoint = spec.joint ?? "minifix";
  const { sideHardware, roofHardware, confirmatPlaces } = bodyJoints(
    joint,
    t,
    D,
    plinth,
    spec.hardware?.connector,
  );
  const connectorProblem = jointConnectorProblem(joint, spec.hardware, t);
  if (connectorProblem) problems.push(connectorProblem);
  if ((spec.led ?? "none") !== "none") {
    problems.push(
      "Подсветку в шкафу-купе пока не считаем: добавьте профиль отдельно.",
    );
  }

  const bottomTop = plinth + t;
  const roofBottom = H - t;
  const lefts: number[] = [];
  widths.reduce((x, width) => {
    lefts.push(round(x));
    return x + width + t;
  }, t);
  const partitions = lefts.slice(1).map((left) => round(left - t));

  // Двери-купе: n дверей перекрывают ширину шкафа с перехлёстом.
  const doorWidth = round((W + (n - 1) * KUPE_OVERLAP) / n);
  const doorHeight = round(H + KUPE_DOOR_OVER_ROOF - KUPE_DOOR_FLOOR_GAP);
  if (plinth < KUPE_MIN_PLINTH) {
    problems.push(
      `Цоколь шкафа-купе ${plinth} мм: под дном нужно не меньше ${KUPE_MIN_PLINTH} мм — там стоит нижняя направляющая Hettich TopLine L.`,
    );
  }
  // Пределы Hettich TopLine L (каталог 2020, с. 14): ширина двери 550–1500 мм,
  // высота до 2600 мм, вес до 50 кг, толщина 10–30 мм.
  const maxDoor = n >= 3 ? KUPE_DOOR_MAX_WIDTH_3 : KUPE_DOOR_MAX_WIDTH;
  if (doorWidth < KUPE_DOOR_MIN_WIDTH || doorWidth > maxDoor) {
    problems.push(
      `Дверь-купе шириной ${doorWidth} мм: система Hettich TopLine L держит ${n >= 3 ? `при ${n} дверях ` : ""}двери от ${KUPE_DOOR_MIN_WIDTH} до ${maxDoor} мм — ${doorWidth < KUPE_DOOR_MIN_WIDTH ? "уменьшите" : "увеличьте"} число дверей.`,
    );
  }
  if (doorHeight > KUPE_DOOR_MAX_HEIGHT) {
    problems.push(
      `Дверь-купе высотой ${doorHeight} мм: Hettich TopLine L — до ${KUPE_DOOR_MAX_HEIGHT} мм.`,
    );
  }
  // Проём двери j, когда соседние сдвинуты: дверь без перехлёстов.
  const windows = Array.from({ length: n }, (_, j) => {
    const from = j * (doorWidth - KUPE_OVERLAP);
    return {
      from: from + (j > 0 ? KUPE_OVERLAP : 0),
      to: from + doorWidth - (j < n - 1 ? KUPE_OVERLAP : 0),
    };
  });

  // Ящики и выдвижные полки: одна направляющая и одна высота фасада во
  // всех секциях.
  const system = drawerSystem(spec.hardware?.drawers);
  const slide = drawerSlide(system, D - t - KUPE_FRONT_SETBACK);
  const boxLength = slide > 0 ? system.boxLength(slide) : 0;
  const frontHeight = KUPE_DRAWER_FRONT;
  const boxHeight = Math.floor((frontHeight - 40) / 10) * 10;

  const sections: CabinetSection[] = config.map((section, index) => {
    const left = lefts[index];
    const width = widths[index];
    const label = `Секция ${index + 1}`;
    const zones = section.zones!;
    const shelves: CabinetSection["shelves"] = [];
    const rods: number[] = [];
    const trousers: number[] = [];
    const stands: CabinetSection["stands"] = [];

    // Высоты зон: заданные, у ящиков и выдвижных полок — по их числу,
    // остальное поровну. Если «авто» зон нет, остаток берёт верхняя
    // зона без ящиков.
    const span = roofBottom - bottomTop - (zones.length - 1) * t;
    const given = zones.map((zone) => {
      const natural = zoneNaturalHeight(zone, t);
      if (zone.kind === "drawers" || zone.kind === "trays") {
        return Math.max(natural, zone.height ?? 0);
      }
      return zone.height || natural;
    });
    let auto = given.map((height) => height === 0);
    if (!auto.some(Boolean)) {
      const flexible = zones.findIndex(
        (zone) => zone.kind !== "drawers" && zone.kind !== "trays",
      );
      if (flexible >= 0) auto = auto.map((_, at) => at === flexible);
    }
    const fixedSum = given.reduce(
      (sum, height, at) => sum + (auto[at] ? 0 : height),
      0,
    );
    const autoCount = auto.filter(Boolean).length;
    const autoHeight = autoCount > 0 ? (span - fixedSum) / autoCount : 0;
    if (
      (autoCount > 0 && autoHeight < KUPE_MIN_ZONE) ||
      (autoCount === 0 && Math.abs(fixedSum - span) > 1)
    ) {
      problems.push(
        `${label}: зоны не помещаются по высоте (внутри ${Math.round(span)} мм) — уменьшите высоты или число зон.`,
      );
    }
    const heights = given.map((height, at) =>
      auto[at] ? Math.max(KUPE_MIN_ZONE, autoHeight) : height,
    );

    // Раскладка сверху вниз: между зонами полка.
    const placed: CabinetSection["zones"] = [];
    let cursor = roofBottom;
    zones.forEach((zone, at) => {
      const from = cursor - heights[at];
      placed.push({ ...zone, from: round(from), height: round(heights[at]) });
      if (at < zones.length - 1) {
        const next = zones[at + 1];
        const nearSplit = zone.kind === "split" || next.kind === "split";
        const kind = nearSplit
          ? "полка со стойкой"
          : next.kind === "drawers" || next.kind === "trays"
            ? "полка над ящиками"
            : zone.kind === "antresol"
              ? "полка антресоли"
              : next.kind === "shoes"
                ? "полка для обуви"
                : "полка";
        shelves.push({ at: round(from - t), kind });
        cursor = from - t;
      }
    });

    const spread = (
      count: number,
      low: number,
      high: number,
      kind: string,
      column?: { left: number; width: number },
    ) => {
      const step = (high - low - count * t) / (count + 1);
      if (count > 0 && step < 150) {
        problems.push(`${label}: полки чаще 150 мм — уменьшите число полок.`);
      }
      for (let shelf = 0; shelf < count; shelf += 1) {
        shelves.push({
          at: round(low + step * (shelf + 1) + t * shelf),
          kind,
          ...(column ?? {}),
        });
      }
    };

    let frontsAt: number[] = [];
    let traysAt: number[] = [];
    let drawerBlock: { at: number; height: number } | null = null;
    let trayBlock: { at: number; height: number } | null = null;
    for (const zone of placed) {
      const low = zone.from;
      const high = zone.from + zone.height;
      const count = zone.count ?? 0;
      if (zone.kind === "shelves") spread(count, low, high, "полка");
      else if (zone.kind === "shoes") {
        spread(count, low, high, "полка для обуви");
      } else if (zone.kind === "rod") {
        const rodAt = round(high - KUPE_ROD_BELOW_SHELF);
        rods.push(rodAt);
        if (rodAt - low < KUPE_HANGING_SHORT) {
          problems.push(
            `${label}: под штангой ${Math.round(rodAt - low)} мм, нужно от ${KUPE_HANGING_SHORT} мм (длинные вещи — от ${KUPE_HANGING_LONG} мм).`,
          );
        }
      } else if (zone.kind === "trousers") {
        trousers.push(round(high));
        if (zone.height < KUPE_TROUSERS_HEIGHT) {
          problems.push(
            `${label}: под брючницей ${Math.round(zone.height)} мм, нужно от ${KUPE_TROUSERS_HEIGHT} мм.`,
          );
        }
      } else if (zone.kind === "split") {
        const column = (width - t) / 2;
        const standLeft = round(left + column);
        stands.push({ left: standLeft, at: round(low), height: zone.height });
        spread(count, low, high, "полка в колонке", {
          left: round(left + SHELF_CLEARANCE),
          width: round(column - 2 * SHELF_CLEARANCE),
        });
        spread(count, low, high, "полка в колонке", {
          left: round(standLeft + t + SHELF_CLEARANCE),
          width: round(column - 2 * SHELF_CLEARANCE),
        });
        if (column < 200) {
          problems.push(`${label}: колонки уже 200 мм — секция узкая.`);
        }
      } else if (zone.kind === "drawers") {
        if (drawerBlock) {
          problems.push(`${label}: ящики — одной зоной на секцию.`);
          continue;
        }
        frontsAt = Array.from({ length: count }, (_, at) =>
          round(low + DOOR_GAP + at * (frontHeight + DOOR_GAP)),
        );
        drawerBlock = { at: round(low), height: round(zone.height) };
      } else if (zone.kind === "trays") {
        if (trayBlock) {
          problems.push(`${label}: выдвижные полки — одной зоной на секцию.`);
          continue;
        }
        traysAt = Array.from({ length: count }, (_, at) =>
          round(low + KUPE_TRAY_LIFT + at * KUPE_TRAY_PITCH),
        );
        trayBlock = { at: round(low), height: round(zone.height) };
      }
    }

    // Ящики и выдвижные полки выходят в проём двери, с которой секция
    // больше всего совпадает; где проём уже секции — проставки целыми
    // слоями плиты.
    let drawer: CabinetSection["drawer"] = null;
    if (drawerBlock || trayBlock) {
      const right = left + width;
      const best = windows.reduce((found, win) =>
        Math.min(right, win.to) - Math.max(left, win.from) >
        Math.min(right, found.to) - Math.max(left, found.from)
          ? win
          : found,
      );
      const layers = (intrusion: number) =>
        intrusion > -KUPE_DOOR_CLEARANCE
          ? Math.ceil((intrusion + KUPE_DOOR_CLEARANCE) / t) * t
          : 0;
      const spacerLeft = layers(best.from - left);
      const spacerRight = layers(right - best.to);
      const inner = width - spacerLeft - spacerRight;
      if (spacerLeft + spacerRight > 4 * t || inner < KUPE_MIN_SECTION) {
        problems.push(
          `${label}: ящик не проходит в проём между дверями — поставьте перегородку напротив перехлёста дверей.`,
        );
      }
      drawer = {
        frontLeft: round(left + spacerLeft + KUPE_FRONT_GAP),
        frontWidth: round(inner - 2 * KUPE_FRONT_GAP),
        boxLeft: round(
          left + spacerLeft + (inner - system.boxWidth(inner, t)) / 2,
        ),
        boxWidth: system.boxWidth(inner, t),
        spacerLeft,
        spacerRight,
        frontsAt,
        boxesAt: frontsAt.map((at) => round(at + DRAWER_LIFT)),
        traysAt,
        drawerBlock,
        trayBlock,
      };
    }

    return {
      index,
      left,
      width,
      zones: placed,
      shelves: shelves.sort((a, b) => a.at - b.at),
      rods,
      trousers,
      stands,
      drawers: frontsAt.length,
      trays: traysAt.length,
      drawer,
    };
  });

  // Полкодержатели: у боковины — от пола, у перегородки — от её низа (над
  // дном), отверстия в перегородке сквозные: держат полки с обеих сторон.
  // Полки колонок держатся с одной стороны на стенке секции, с другой —
  // на стойке.
  const heightsAt = (section: CabinetSection, edge: number) =>
    section.shelves
      .filter(
        (shelf) =>
          shelf.left === undefined ||
          Math.abs(shelf.left - edge) <= SHELF_CLEARANCE + 1 ||
          Math.abs(shelf.left + (shelf.width ?? 0) - edge) <=
            SHELF_CLEARANCE + 1,
      )
      .map((shelf) => shelf.at);
  const leftHeights = (section: CabinetSection) =>
    heightsAt(section, section.left);
  const rightHeights = (section: CabinetSection) =>
    heightsAt(section, section.left + section.width);
  const pinsAt = (heights: number[], base: number, through: boolean) =>
    [...new Set(heights)].map((height) => ({
      ...createHardware("shelfPins", "top"),
      count: 1,
      offset: round(height - PIN_BELOW_SHELF - base),
      holes: [
        through ? { diameter: 5, depth: 0 } : shelfPinHole(spec.hardware),
      ],
    }));

  const parts: CabinetPart[] = [];
  const sidePins = [leftHeights(sections[0]), rightHeights(sections[k - 1])];
  ["левая", "правая"].forEach((label, index) => {
    parts.push({
      title: `${name}: боковина ${label}`,
      length: H,
      width: D,
      quantity: 1,
      edgedSides: ["top"],
      fixedGrain: true,
      hardware: [...sideHardware(), ...pinsAt(sidePins[index], 0, false)],
    });
  });

  // Крыша и дно: крепёж к боковинам и сквозные Ø7 под конфирматы
  // перегородок (по центру толщины перегородки) и стоек у крыши или дна.
  const throughScrews = (centers: number[]): HardwareItem[] =>
    centers.map((center) => ({
      ...createHardware("faceRow", "left"),
      ...confirmatPlaces,
      indent: round(center - t),
      holes: [{ diameter: 7, depth: 0 }],
    }));
  const partitionCenters = partitions.map((left) => left + t / 2);
  // Стойка мельче крыши и дна на отступ полок и стоит у задней кромки:
  // отверстия под её конфирматы — по её глубине, от задней кромки.
  const standDepth = D - SHELF_SETBACK;
  const standPlaces =
    confirmatPlaces.count === 1
      ? [standDepth / 2]
      : Array.from(
          { length: confirmatPlaces.count },
          (_, index) =>
            confirmatPlaces.offset +
            ((standDepth - 2 * confirmatPlaces.offset) * index) /
              (confirmatPlaces.count - 1),
        );
  const standScrews = (level: number): HardwareItem[] =>
    sections.flatMap((section) =>
      section.stands
        .filter(
          (stand) =>
            Math.abs(stand.at - level) < 1 ||
            Math.abs(stand.at + stand.height - level) < 1,
        )
        .flatMap((stand) =>
          standPlaces.map((place) => ({
            ...createHardware("faceRow", "left"),
            count: 1,
            offset: round(place),
            indent: round(stand.left + t / 2 - t),
            holes: [{ diameter: 7, depth: 0 }],
          })),
        ),
    );
  for (const [title, level] of [
    ["крыша", roofBottom],
    ["дно", bottomTop],
  ] as const) {
    parts.push({
      title: `${name}: ${title}`,
      length: round(W - 2 * t),
      width: D,
      quantity: 1,
      edgedSides: ["top"],
      fixedGrain: true,
      hardware: [
        ...roofHardware(),
        ...throughScrews(partitionCenters),
        ...standScrews(level),
      ],
    });
  }

  partitions.forEach((_, index) => {
    parts.push({
      title: `${name}: перегородка ${index + 1}`,
      length: round(roofBottom - bottomTop),
      width: D,
      quantity: 1,
      edgedSides: ["top"],
      fixedGrain: true,
      hardware: [
        {
          ...createHardware("confirmatEdge", "left"),
          ...confirmatPlaces,
          mirror: true,
        },
        ...pinsAt(
          [
            ...rightHeights(sections[index]),
            ...leftHeights(sections[index + 1]),
          ],
          bottomTop,
          true,
        ),
      ],
    });
  });

  if (plinth > 0) {
    parts.push({
      title: `${name}: цоколь`,
      length: round(W - 2 * t),
      width: plinth,
      quantity: 1,
      edgedSides: ["top"],
      fixedGrain: true,
      hardware: [
        {
          ...createHardware("confirmatEdge", "left"),
          count: 1,
          offset: 0,
          mirror: true,
        },
      ],
    });
  }

  // Полки секции: по строке на вид полки. Полка со стойкой — со сквозными
  // Ø7 под конфирматы стойки.
  for (const section of sections) {
    const suffix = sectionSuffix(section.index);
    const kinds = new Map<string, { quantity: number; width: number }>();
    for (const shelf of section.shelves) {
      const entry = kinds.get(shelf.kind);
      kinds.set(shelf.kind, {
        quantity: (entry?.quantity ?? 0) + 1,
        width: shelf.width ?? section.width - 2 * SHELF_CLEARANCE,
      });
    }
    const standX = section.stands[0]
      ? section.stands[0].left + t / 2 - section.left - SHELF_CLEARANCE
      : 0;
    for (const [kind, { quantity, width }] of kinds) {
      parts.push({
        title: `${name}: ${kind}${suffix}`,
        length: round(width),
        width: D - SHELF_SETBACK,
        quantity,
        edgedSides: ["top"],
        fixedGrain: true,
        ...(kind === "полка со стойкой"
          ? {
              hardware: [
                {
                  ...createHardware("faceRow", "left"),
                  ...confirmatPlaces,
                  indent: round(standX),
                  holes: [{ diameter: 7, depth: 0 }],
                },
              ],
            }
          : {}),
      });
    }
    // Стойки колонок: на конфирматах к полкам сверху и снизу, сквозные
    // полкодержатели под полки обеих колонок.
    // Одинаковые стойки (высота и полкодержатели) — одной строкой.
    const standGroups = new Map<
      string,
      {
        height: number;
        at: number;
        pins: number[];
        stands: typeof section.stands;
      }
    >();
    for (const stand of section.stands) {
      const pins = section.shelves
        .filter(
          (shelf) =>
            shelf.kind === "полка в колонке" &&
            shelf.at > stand.at &&
            shelf.at < stand.at + stand.height,
        )
        .map((shelf) => round(shelf.at - stand.at));
      const key = `${stand.height}|${[...new Set(pins)].join(",")}`;
      const group = standGroups.get(key) ?? {
        height: stand.height,
        at: stand.at,
        pins,
        stands: [],
      };
      group.stands.push(stand);
      standGroups.set(key, group);
    }
    [...standGroups.values()].forEach((group, place) => {
      const kind = place === 0 ? "стойка" : `стойка ${place + 1}`;
      for (const stand of group.stands) stand.kind = kind;
      const { height, at } = group;
      const own = group.pins.map((pin) => pin + at);
      parts.push({
        title: `${name}: ${kind}${suffix}`,
        length: round(height),
        width: standDepth,
        quantity: group.stands.length,
        edgedSides: ["top"],
        fixedGrain: true,
        hardware: [
          {
            ...createHardware("confirmatEdge", "left"),
            ...confirmatPlaces,
            mirror: true,
          },
          ...pinsAt(own, at, true),
        ],
      });
    });
  }

  // Ящики и выдвижные полки по секциям.
  const drawerCount = sections.reduce(
    (sum, section) => sum + section.drawers,
    0,
  );
  const trayCount = sections.reduce((sum, section) => sum + section.trays, 0);
  let drawers: CabinetDrawers | null = null;
  if (drawerCount + trayCount > 0) {
    const depthAdvice = drawerDepthAdvice(
      system,
      D - t - KUPE_FRONT_SETBACK,
      t,
      t + KUPE_FRONT_SETBACK,
    );
    if (depthAdvice) problems.push(depthAdvice);
    const systemProblem = drawerSystemProblem(system, t);
    if (systemProblem) problems.push(systemProblem);
    const withBoxes = sections.filter((section) => section.drawer);
    const withDrawers = sections.filter((section) => section.drawers > 0);
    const first = withBoxes[0].drawer!;
    const frontsAll = withDrawers.flatMap(
      (section) => section.drawer!.frontsAt,
    );
    drawers = {
      count: drawerCount,
      frontWidth: first.frontWidth,
      frontHeight,
      frontsAt: frontsAll,
      slide,
      system: system.id,
      boxLength,
      boxHeight,
      boxWidth: first.boxWidth,
      boxesAt: frontsAll.map((at) => round(at + DRAWER_LIFT)),
      bottom: { length: boxLength, width: first.boxWidth },
      shelfAt: null,
      inset: KUPE_FRONT_SETBACK,
      spacer: first.spacerLeft,
      trays: trayCount,
      bottoms: system.box
        ? []
        : withBoxes.map((section) => ({
            length: boxLength,
            width: section.drawer!.boxWidth,
            count: section.drawers + section.trays,
          })),
    };
    for (const section of withBoxes) {
      const suffix = sectionSuffix(section.index);
      const box = section.drawer!;
      if (section.drawers > 0) {
        if (slide > 0) {
          parts.push(
            ...drawerBoxParts(
              name,
              boxLength,
              boxHeight,
              box.boxWidth,
              t,
              section.drawers,
              suffix,
              "ящик",
              system,
            ),
          );
        }
        parts.push({
          title: `${name}: фасад ящика${suffix}`,
          length: frontHeight,
          width: box.frontWidth,
          quantity: section.drawers,
          edgedSides: ["top", "right", "bottom", "left"],
          fixedGrain: true,
        });
      }
      if (section.trays > 0 && slide > 0) {
        // Выдвижная полка: низкий короб без фасада на тех же
        // направляющих, передняя стенка — бортик.
        parts.push(
          ...drawerBoxParts(
            name,
            boxLength,
            KUPE_TRAY_BOX,
            box.boxWidth,
            t,
            section.trays,
            suffix,
            "выдвижная полка",
            system,
          ),
        );
      }
      // Проставки: по высоте блока ящиков или выдвижных полок, на
      // глубину направляющей.
      const layers = (box.spacerLeft + box.spacerRight) / t;
      for (const [kind, block] of [
        ["проставка ящиков", box.drawerBlock],
        ["проставка выдвижных полок", box.trayBlock],
      ] as const) {
        if (layers > 0 && block) {
          parts.push({
            title: `${name}: ${kind}${suffix}`,
            length: slide,
            width: block.height,
            quantity: layers,
            edgedSides: ["left"],
            fixedGrain: true,
          });
        }
      }
    }
  }

  parts.push({
    title: `${name}: дверь купе`,
    length: doorHeight,
    width: doorWidth,
    quantity: n,
    edgedSides: ["top", "right", "bottom", "left"],
    fixedGrain: true,
    hardware: topLineDoorHoles(doorWidth),
  });
  const sheet = sheetProblem(parts, spec.sheets);
  if (sheet) problems.push(sheet);

  return {
    parts,
    back: {
      length: round(H - plinth - 2 * BACK_OVERLAP_GAP),
      width: round(W - 2 * BACK_OVERLAP_GAP),
    },
    problems,
    shelvesAt: sections.flatMap((section) =>
      section.shelves.map((shelf) => shelf.at),
    ),
    doorWidth,
    doorHeight,
    drawers,
    kupe: {
      sections,
      partitions,
      doors: {
        count: n,
        width: doorWidth,
        height: doorHeight,
        bottom: KUPE_DOOR_FLOOR_GAP,
        overlap: KUPE_OVERLAP,
        tracks: Array.from({ length: n }, (_, index) =>
          index % 2 === 0
            ? KUPE_TRACK_GAP
            : KUPE_TRACK_GAP + t + KUPE_TRACK_STEP,
        ),
      },
    },
  };
}
