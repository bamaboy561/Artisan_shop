// Замер помещения для конструктора: потолок, плинтус и то, что есть на
// стенах кухни (трубы, розетки, окно, батарея, короб). Детали это не
// меняет — даёт подсказки «что не встанет» и список «уточните на замере».
//
// Правила взяты из типовых требований производителей и сборщиков:
// - вытяжка над варочной панелью: не ниже 650 мм над электрической и
//   750 мм над газовой (инструкции вытяжек Bosch/Elica/Maunfeld);
// - высокий шкаф собирают лёжа и поднимают: диагональ боковины (высота и
//   глубина) должна пройти под потолком;
// - шланг слива посудомойки обычно 1,5 м: машину ставят рядом с мойкой.
// Точные цифры прибора — по его паспорту, об этом говорит подсказка.

import type {
  KitchenPlaced,
  KitchenResult,
  KitchenSpec,
} from "./kitchen-builder";

export type SiteObstacleKind =
  | "pipe"
  | "gas"
  | "socket"
  | "window"
  | "radiator"
  | "vent";

export const SITE_OBSTACLES: Record<
  SiteObstacleKind,
  {
    label: string;
    // Размер по умолчанию: ширина, низ от пола, высота, выступ от стены.
    size: { width: number; bottom: number; height: number; depth: number };
  }
> = {
  pipe: {
    label: "Трубы воды и канализации",
    size: { width: 150, bottom: 0, height: 600, depth: 60 },
  },
  gas: {
    label: "Газовая труба или счётчик",
    size: { width: 300, bottom: 900, height: 300, depth: 120 },
  },
  socket: {
    label: "Розетка или выключатель",
    size: { width: 80, bottom: 300, height: 80, depth: 0 },
  },
  window: {
    label: "Окно",
    size: { width: 1200, bottom: 900, height: 1400, depth: 0 },
  },
  radiator: {
    label: "Батарея",
    size: { width: 800, bottom: 100, height: 500, depth: 100 },
  },
  vent: {
    label: "Короб вентиляции",
    size: { width: 300, bottom: 0, height: 2700, depth: 300 },
  },
};

export type SiteObstacle = {
  kind: SiteObstacleKind;
  // Стена кухни: 0 — основная, 1 и 2 — боковые.
  wall: number;
  // От левого края основной стены или от угла у боковой, мм.
  from: number;
  width: number;
  bottom: number;
  height: number;
  // Насколько выступает от стены, мм.
  depth: number;
};

export type SiteRoom = {
  // Высота потолка в месте установки, мм.
  ceiling?: number;
  // Свободно перед мебелью до стены, двери или острова, мм: от фасадов
  // шкафа, у кухни — от края столешницы.
  front?: number;
  // Стена вплотную к боку мебели: у двери с петлями с этой стороны.
  walls?: { left?: boolean; right?: boolean };
  // Плинтус у пола: высота и толщина, мм.
  skirting?: { height: number; thickness: number };
  obstacles?: SiteObstacle[];
};

export type SiteNote = {
  level: "error" | "warning";
  text: string;
};

export const HOOD_MIN_ELECTRIC = 650;
export const HOOD_MIN_GAS = 750;
// Зазор над шкафом, меньше которого его не завести на место стоя.
export const CEILING_GAP_MIN = 20;
// Сколько оставить рядом с варочной до высокого шкафа (удобство, ожоги).
export const HOB_SIDE_SPACE = 300;

const fmt = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
const mm = (value: number) => `${fmt.format(Math.round(value))} мм`;

const positive = (value: number | undefined) =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;

export function obstacleDefaults(
  kind: SiteObstacleKind,
  wall = 0,
): SiteObstacle {
  return { kind, wall, from: 0, ...SITE_OBSTACLES[kind].size };
}

// Высокий корпус: стоит, поднимается из положения лёжа, зазор сверху.
function tallChecks(
  name: string,
  height: number,
  depth: number,
  ceiling: number,
  notes: SiteNote[],
) {
  if (height + CEILING_GAP_MIN > ceiling) {
    notes.push({
      level: "error",
      text: `${name} высотой ${mm(height)} не встанет под потолок ${mm(ceiling)}: нужен зазор хотя бы ${mm(CEILING_GAP_MIN)}. Уменьшите высоту.`,
    });
    return;
  }
  const diagonal = Math.hypot(height, depth);
  if (diagonal >= ceiling) {
    notes.push({
      level: "warning",
      text: `${name}: собранный лёжа корпус не поднять — диагональ боковины ${mm(diagonal)} больше потолка ${mm(ceiling)}. Собирать стоя на месте или сделать антресоль отдельным корпусом.`,
    });
  }
}

// Шкаф: потолок и плинтус.
export function wardrobeSiteNotes(spec: {
  height: number;
  depth: number;
  room?: SiteRoom;
}): SiteNote[] {
  const notes: SiteNote[] = [];
  const ceiling = positive(spec.room?.ceiling);
  if (ceiling) {
    tallChecks("Шкаф", spec.height, spec.depth, ceiling, notes);
    const gap = ceiling - spec.height;
    if (gap >= 100 && spec.height + CEILING_GAP_MIN <= ceiling) {
      notes.push({
        level: "warning",
        text: `Над шкафом останется ${mm(gap)} до потолка: закройте планкой или сделайте шкаф выше (до ${mm(ceiling - CEILING_GAP_MIN * 2)}).`,
      });
    }
  }
  const skirting = spec.room?.skirting;
  if (skirting && positive(skirting.thickness) && positive(skirting.height)) {
    notes.push({
      level: "warning",
      text: `Плинтус ${fmt.format(skirting.height)}×${fmt.format(skirting.thickness)} мм: шкаф отойдёт от стены на ${mm(skirting.thickness)}, сверху будет щель. Либо снимите плинтус за шкафом, либо сделайте вырез в боковинах сзади снизу ${fmt.format(skirting.height + 5)}×${fmt.format(skirting.thickness + 5)} мм (фрезеровка в калькуляторе).`,
    });
  }
  return notes;
}

const overlap = (a0: number, a1: number, b0: number, b1: number) =>
  Math.min(a1, b1) - Math.max(a0, b0) > 0;

const touches = (item: KitchenPlaced, obstacle: SiteObstacle) =>
  item.wall === obstacle.wall &&
  overlap(
    item.at,
    item.at + item.width,
    obstacle.from,
    obstacle.from + obstacle.width,
  ) &&
  overlap(
    item.bottom,
    item.bottom + item.height,
    obstacle.bottom,
    obstacle.bottom + obstacle.height,
  );

const listCodes = (items: KitchenPlaced[]) =>
  items.map((item) => item.code).join(", ");

// Кухня: потолок, техника, трубы, окно, батарея и короб.
export function kitchenSiteNotes(
  spec: KitchenSpec & { room?: SiteRoom },
  result: KitchenResult,
  wallLengths: number[],
): SiteNote[] {
  const notes: SiteNote[] = [];
  const room = spec.room;
  const ceiling = positive(room?.ceiling);
  const modules = result.modules;
  const base = modules.filter((item) => item.row === "base");
  // «Пусто» в верхнем ряду — место без шкафа: окну, розетке и коробу
  // не мешает.
  const top = modules.filter(
    (item) => item.row === "top" && item.type !== "none",
  );
  const legs = result.legs;

  if (ceiling) {
    const tall = base.filter(
      (item) => item.type === "tallPantry" || item.type === "tallOven",
    );
    for (const item of tall) {
      tallChecks(
        `Пенал ${item.code}`,
        legs + item.height,
        item.depth,
        ceiling,
        notes,
      );
    }
    const topOfWall = spec.topBottom + spec.topHeight;
    if (top.length > 0 && topOfWall + CEILING_GAP_MIN > ceiling) {
      notes.push({
        level: "error",
        text: `Навесные доходят до ${mm(topOfWall)}, а потолок ${mm(ceiling)}: опустите их или сделайте ниже.`,
      });
    }
  }

  // Вытяжка над варочной панелью.
  for (const hob of base.filter((item) => item.type === "hob")) {
    const above = top.filter(
      (item) =>
        item.wall === hob.wall &&
        overlap(item.at, item.at + item.width, hob.at, hob.at + hob.width),
    );
    const hood = above.find((item) => item.type === "hood");
    if (!hood) {
      if (above.length > 0) {
        notes.push({
          level: "warning",
          text: `Над варочной ${hob.code} стоит ${listCodes(above)}, а не шкаф над вытяжкой: поставьте «Над вытяжкой», иначе вытяжку некуда повесить.`,
        });
      }
      continue;
    }
    const space = hood.bottom - result.worktop;
    if (space < HOOD_MIN_ELECTRIC) {
      notes.push({
        level: "error",
        text: `От варочной ${hob.code} до шкафа над вытяжкой ${hood.code} только ${mm(space)}: низ вытяжки должен быть не ниже ${mm(HOOD_MIN_ELECTRIC)} над электрической и ${mm(HOOD_MIN_GAS)} над газовой панелью. Уменьшите высоту ${hood.code}.`,
      });
    } else if (space < HOOD_MIN_GAS) {
      notes.push({
        level: "warning",
        text: `Над варочной ${hob.code} до ${hood.code} ${mm(space)}: хватит для электрической панели, для газовой нужно ${mm(HOOD_MIN_GAS)}.`,
      });
    }
  }

  // Варочная рядом с пеналом или холодильником.
  for (const hob of base.filter((item) => item.type === "hob")) {
    const row = base
      .filter((item) => item.wall === hob.wall)
      .sort((a, b) => a.at - b.at);
    const index = row.indexOf(hob);
    for (const neighbour of [row[index - 1], row[index + 1]]) {
      if (
        neighbour &&
        (neighbour.type === "tallPantry" ||
          neighbour.type === "tallOven" ||
          neighbour.type === "fridge")
      ) {
        notes.push({
          level: "warning",
          text: `Варочная ${hob.code} вплотную к ${neighbour.label.toLowerCase()} ${neighbour.code}: оставьте между ними тумбу хотя бы ${mm(HOB_SIDE_SPACE)} — так безопаснее и есть куда поставить кастрюлю. Минимум — по паспорту панели.`,
        });
      }
    }
  }

  // Посудомойка далеко от мойки.
  const sinks = base.filter((item) => item.type === "sink");
  for (const washer of base.filter((item) => item.type === "dishwasher")) {
    const near = sinks.some(
      (sink) =>
        sink.wall === washer.wall &&
        Math.max(
          sink.at - (washer.at + washer.width),
          washer.at - (sink.at + sink.width),
        ) <= 600,
    );
    if (sinks.length > 0 && !near) {
      notes.push({
        level: "warning",
        text: `Посудомойка ${washer.code} далеко от мойки: шланг слива обычно 1,5 м. Поставьте её рядом с мойкой.`,
      });
    }
  }

  // Что есть на стенах.
  for (const obstacle of room?.obstacles ?? []) {
    const label = SITE_OBSTACLES[obstacle.kind]?.label ?? "Препятствие";
    const wallLength = wallLengths[obstacle.wall];
    if (wallLength === undefined) {
      notes.push({
        level: "warning",
        text: `${label}: такой стены нет в этой планировке.`,
      });
      continue;
    }
    if (obstacle.from + obstacle.width > wallLength) {
      notes.push({
        level: "warning",
        text: `${label}: выходит за стену ${mm(wallLength)} — проверьте отступ.`,
      });
    }
    const hitBase = base.filter((item) => touches(item, obstacle));
    const hitTop = top.filter((item) => touches(item, obstacle));
    const hit = [...hitBase, ...hitTop];
    switch (obstacle.kind) {
      case "window": {
        if (hitTop.length > 0) {
          notes.push({
            level: "error",
            text: `Окно попадает на навесные ${listCodes(hitTop)}: поставьте на это место «Пусто» или сдвиньте шкафы.`,
          });
        }
        const tallHit = hitBase.filter((item) => item.height > spec.baseHeight);
        if (tallHit.length > 0) {
          notes.push({
            level: "error",
            text: `Окно закрывает пенал ${listCodes(tallHit)}: перенесите пенал.`,
          });
        }
        if (obstacle.bottom < result.worktop + 20) {
          notes.push({
            level: "warning",
            text: `Подоконник на ${mm(obstacle.bottom)} от пола, а столешница на ${mm(result.worktop)}: столешница упрётся в подоконник или окно не откроется — уточните на замере.`,
          });
        }
        const hobs = base.filter(
          (item) =>
            item.type === "hob" &&
            item.wall === obstacle.wall &&
            overlap(
              item.at,
              item.at + item.width,
              obstacle.from,
              obstacle.from + obstacle.width,
            ),
        );
        if (hobs.length > 0) {
          notes.push({
            level: "warning",
            text: `Варочная ${listCodes(hobs)} под окном: огонь задувает, шторы и створки рядом с огнём. Лучше перенести.`,
          });
        }
        break;
      }
      case "pipe":
      case "gas": {
        const blocked = hit.filter(
          (item) =>
            item.type !== "sink" &&
            item.type !== "dishwasher" &&
            item.type !== "appliance" &&
            item.type !== "fridge",
        );
        if (blocked.length > 0) {
          notes.push({
            level: "warning",
            text:
              obstacle.kind === "gas"
                ? `Газовая труба или счётчик за ${listCodes(blocked)}: к ним нужен доступ — вырез в задней стенке и полке или шкаф без задней стенки. Газ нельзя зашивать наглухо.`
                : `Трубы за ${listCodes(blocked)}: нужен вырез в задней стенке и полке или тумба без задней стенки. Удобнее ставить мойку над трубами.`,
          });
        }
        if (obstacle.depth > 0 && blocked.length > 0) {
          notes.push({
            level: "warning",
            text: `${obstacle.kind === "gas" ? "Газовая труба выступает" : "Трубы выступают"} на ${mm(obstacle.depth)}: корпуса ${listCodes(blocked)} отойдут от стены, если не сделать вырез.`,
          });
        }
        break;
      }
      case "socket": {
        const behind = hitBase.filter(
          (item) =>
            item.type !== "appliance" &&
            item.type !== "fridge" &&
            item.type !== "dishwasher",
        );
        if (behind.length > 0) {
          notes.push({
            level: "warning",
            text: `Розетка за ${listCodes(behind)}: до неё не добраться. Перенесите выше столешницы (от ${mm(result.worktop + 150)} от пола) или сделайте вырез в задней стенке.`,
          });
        }
        const behindTop = hitTop;
        if (behindTop.length > 0) {
          notes.push({
            level: "warning",
            text: `Розетка за навесным ${listCodes(behindTop)}: нужна ли она там (подсветка, вытяжка)? Если нет — перенесите.`,
          });
        }
        break;
      }
      case "radiator": {
        if (hit.length > 0) {
          notes.push({
            level: "warning",
            text: `Батарея за ${listCodes(hit)}: тумба без задней стенки и решётка в цоколе, иначе тепло не выходит и ЛДСП сохнет.`,
          });
        }
        break;
      }
      case "vent": {
        if (hit.length > 0) {
          notes.push({
            level: "error",
            text: `Короб вентиляции глубиной ${mm(obstacle.depth)} упирается в ${listCodes(hit)}: на этом месте поставьте «Пусто» или сделайте корпуса мельче и уже.`,
          });
        }
        break;
      }
    }
  }

  const skirting = room?.skirting;
  if (
    skirting &&
    positive(skirting.thickness) &&
    positive(skirting.height) &&
    skirting.height > legs
  ) {
    notes.push({
      level: "warning",
      text: `Плинтус ${mm(skirting.height)} выше ножек ${mm(legs)}: тумбы отойдут от стены на ${mm(skirting.thickness)}. Столешница нужна глубже на столько же, или снимите плинтус за кухней.`,
    });
  }
  return notes;
}

// Что спросить у клиента или проверить на замере: всё, что конструктор
// не знает, а от этого зависит, встанет ли мебель.
export function siteQuestions(
  product: "kitchen" | "wardrobe",
  room: SiteRoom | undefined,
  context: {
    corners?: number;
    hasSink?: boolean;
    hasHob?: boolean;
    hasDishwasher?: boolean;
    hasOven?: boolean;
    hasFridge?: boolean;
  } = {},
): string[] {
  const list: string[] = [];
  if (!positive(room?.ceiling)) {
    list.push("Высота потолка в месте установки — в двух-трёх точках.");
  }
  if (!room?.skirting) {
    list.push("Есть ли плинтус у пола: высота и толщина, можно ли снять.");
  }
  list.push("Перепад пола и завал стен по уровню: сколько мм на длину мебели.");
  if (!positive(room?.front)) {
    list.push(
      "Сколько свободно перед мебелью — до стены, двери или острова: хватит ли открыть двери и ящики.",
    );
  }
  if ((context.corners ?? 0) > 0 || product === "wardrobe") {
    list.push("Углы — 90° или нет (диагонали ниши).");
  }
  if (product === "wardrobe") {
    list.push(
      "Розетки, выключатели и вентиляция в нише: что окажется за шкафом.",
    );
    list.push("Ширина двери и коридора для заноса деталей.");
    return list;
  }
  const obstacles = room?.obstacles ?? [];
  const has = (kind: SiteObstacleKind) =>
    obstacles.some((item) => item.kind === kind);
  if (!has("pipe") && context.hasSink) {
    list.push("Где выход воды и канализации — от угла и от пола.");
  }
  if (!has("gas")) {
    list.push("Есть ли газ: труба, кран, счётчик — где и на какой высоте.");
  }
  if (!has("socket")) {
    list.push(
      "Розетки и выводы под технику: где сейчас и где нужны (варочная, духовка, посудомойка, вытяжка, холодильник).",
    );
  }
  if (!has("window")) {
    list.push("Окно: от угла, высота подоконника, куда открываются створки.");
  }
  if (!has("radiator")) list.push("Батарея: где и какого размера.");
  if (!has("vent")) list.push("Короба и выступы на стенах.");
  if (context.hasHob) {
    list.push("Варочная: газ или электричество, модель и вырез по паспорту.");
    list.push("Вытяжка: тип (встраиваемая, купольная), куда выводится воздух.");
  }
  if (context.hasOven) list.push("Духовка: модель и размер ниши по паспорту.");
  if (context.hasDishwasher) {
    list.push("Посудомойка: 45 или 60 см, модель для фасада.");
  }
  if (context.hasFridge) {
    list.push("Холодильник: ширина, высота, куда открывается дверь.");
  }
  return list;
}
