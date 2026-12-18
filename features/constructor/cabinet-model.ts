import { mountFor } from "../services/hinge-linkage";
import { hingeFrame, hingeArticles } from "../services/motion-profiles";
// Объёмная модель корпуса из конструктора: те же детали, что уходят в
// раскрой (features/services/cabinet-builder.ts), разложенные в
// пространстве для просмотра в BazisViewer.
//
// Оси модели: X — ширина шкафа слева направо, Y — высота от пола,
// Z — глубина от задней стенки (0) к фасаду (D). Каждая деталь — брусок
// без поворота, кроме открытых дверей: они повёрнуты на петлях.

import type { InspectionBox } from "./inspection";
import { mapDrilling } from "./cabinet-drilling";
import {
  isFacadePart,
  KUPE_PLINTH_SETBACK,
  KUPE_TRAY_BOX,
  sectionSuffix,
  type CabinetPart,
  type CabinetResult,
  type CabinetSpec,
  type WardrobeSet,
} from "@/features/services/cabinet-builder";
import {
  drawerSystem,
  hingeSystem,
  openingAngle,
  runnerStroke,
} from "../services/hardware-systems";

// Номера материалов для цвета на макете.
export const TONE_BODY = 0;
export const TONE_FACADE = 1;
export const TONE_BACK = 2;
export const TONE_LED = 3;
// Двери-купе: декор фасадов, но без ручки.
export const TONE_SLIDING = 4;
export const TONE_ROD = 5;
// Фасад без ручки: заглушка углового модуля, цоколь кухни.
export const TONE_PLAIN = 8;
// LED-лента в профиле выступает из паза на столько, мм.
const LED_PROUD = 3;

export const BACK_THICKNESS = 3;
const BACK_GAP = 2;
const DOOR_GAP = 3;
const SHELF_CLEARANCE = 1;
// Насколько открыта дверь, градусов.
export const OPEN_DOOR_ANGLE = 100;

export type CabinetModelOptions = {
  // Насколько открыты двери: 0 — закрыты, 1 — открыты полностью.
  doorOpen: number;
  fullTravel?: boolean;
  interactiveSlides?: boolean;
  frontOpen?: Record<string, number>;
  moduleKey?: string;
  // Шкаф-купе: насколько сдвинута каждая дверь, мм (минус — влево).
  // Без него при doorOpen передние двери уезжают влево.
  kupeShift?: number[];
  bodyMaterial: string;
  facadeMaterial: string;
  facadeThickness?: number;
};

const round = (value: number) => Math.round(value * 10) / 10;

// Кромка словами для таблицы деталей и инструкции. У деталей корпуса
// сторона top — передний (лицевой) торец.
export function edgeDescription(sides: CabinetPart["edgedSides"]) {
  if (sides.length === 0) return "без кромки";
  if (sides.length === 4) return "по кругу";
  const alongLength = sides.filter((s) => s === "top" || s === "bottom").length;
  const alongWidth = sides.filter((s) => s === "left" || s === "right").length;
  if (alongLength === 1 && alongWidth === 0 && sides[0] === "top") {
    return "по длине 1 (лицевой торец)";
  }
  return [
    alongLength ? `по длине ${alongLength}` : "",
    alongWidth ? `по ширине ${alongWidth}` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

function frontPose(options: CabinetModelOptions, type: string, index: number) {
  const motionKey = `${options.moduleKey ?? "0"}/${type}/${index}`;
  const value = options.frontOpen?.[motionKey] ?? options.doorOpen;
  const open = Math.max(0, Math.min(1, value));
  return { motionKey, open, angle: (open * OPEN_DOOR_ANGLE * Math.PI) / 180 };
}

function translate(x: number, y: number, z: number) {
  return [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
}

// Брусок от (x, y, z) размером sx × sy × sz.
function brick(
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  tone: number,
  info: InspectionBox["info"],
): InspectionBox {
  return {
    x: 0,
    y: 0,
    sizeX: sx,
    sizeY: sy,
    thickness: sz,
    matrix: translate(x, y, z),
    tone,
    info,
  };
}

export function buildCabinetModel(
  spec: CabinetSpec,
  thickness: number,
  result: CabinetResult,
  options: CabinetModelOptions,
): InspectionBox[] {
  const t = thickness > 0 ? thickness : 16;
  if (result.set) return wardrobeSetModel(result.set, t, options);
  if (spec.diagonal) return diagonalModel(spec, t, result, options);
  const W = spec.width;
  const H = spec.height;
  const D = spec.depth;
  const plinth = Math.max(0, spec.plinth);
  const boxes: InspectionBox[] = [];
  const byTitle = (suffix: string) =>
    result.parts.find((part) => part.title.endsWith(`: ${suffix}`));
  const kupe = result.kupe;

  const info = (
    part: CabinetPart | undefined,
    fallbackName: string,
    material: string,
  ): InspectionBox["info"] => {
    if (!part) {
      return { name: fallbackName, length: 0, width: 0, thickness: t };
    }
    return {
      name: part.title,
      material,
      length: part.length,
      width: part.width,
      thickness: isFacadePart(part) ? frontT : t,
      edges: edgeDescription(part.edgedSides),
      textured: part.fixedGrain,
    };
  };

  const body = options.bodyMaterial;
  const facade = options.facadeMaterial;
  const frontT = options.facadeThickness ?? t;

  // Боковины на всю высоту.
  boxes.push(
    brick(
      0,
      0,
      0,
      t,
      H,
      D,
      TONE_BODY,
      info(byTitle("боковина левая"), "Боковина", body),
    ),
    brick(
      W - t,
      0,
      0,
      t,
      H,
      D,
      TONE_BODY,
      info(byTitle("боковина правая"), "Боковина", body),
    ),
  );
  // Дно над цоколем и крыша между боковинами.
  boxes.push(
    brick(
      t,
      plinth,
      0,
      W - 2 * t,
      t,
      D,
      TONE_BODY,
      info(byTitle("дно"), "Дно", body),
    ),
  );
  const rail = byTitle("царга");
  if (rail) {
    // Тумба под мойку: царги сзади и спереди вместо крыши.
    for (const z of [0, D - rail.width - (spec.gola?.recess ?? 0)]) {
      boxes.push(
        brick(
          t,
          H - t,
          z,
          W - 2 * t,
          t,
          rail.width,
          TONE_BODY,
          info(rail, "Царга", body),
        ),
      );
    }
  } else {
    boxes.push(
      brick(
        t,
        H - t,
        0,
        W - 2 * t,
        t,
        D,
        TONE_BODY,
        info(byTitle("крыша"), "Крыша", body),
      ),
    );
  }
  // Полки короче глубины: стоят от задней стенки.
  const shelf = byTitle("полка");
  const partition = result.partitionAt;
  const shelf2 = byTitle("полка, секция 2") ?? shelf;
  if (shelf && !kupe) {
    result.shelvesAt.forEach((at, index) => {
      const spans: Array<[number, CabinetPart]> =
        partition === undefined
          ? [[t + SHELF_CLEARANCE, shelf]]
          : [
              [t + SHELF_CLEARANCE, shelf],
              [partition + t + SHELF_CLEARANCE, shelf2!],
            ];
      for (const [x, part] of spans) {
        const box = brick(
          x,
          at,
          0,
          part.length,
          t,
          part.width,
          TONE_BODY,
          info(part, "Полка", body),
        );
        box.handle = { kind: "shelf", index, axis: "y" };
        boxes.push(box);
      }
    });
  }
  // Перегородка между дном и крышей.
  const partitionPart = byTitle("перегородка");
  if (partition !== undefined && partitionPart && !kupe) {
    const box = brick(
      partition,
      plinth + t,
      0,
      t,
      partitionPart.length,
      partitionPart.width,
      TONE_BODY,
      info(partitionPart, "Перегородка", body),
    );
    box.handle = { kind: "partition", index: 0, axis: "x" };
    boxes.push(box);
  }
  // Штанга шкафа под шляпной полкой.
  if (!kupe) {
    for (const at of result.rods ?? []) {
      const rodLength = W - 2 * t - 4;
      boxes.push(
        brick(t + 2, at - 12, D / 2 - 12, rodLength, 24, 24, TONE_ROD, {
          name: `${spec.name || "Шкаф"}: штанга`,
          material: "Фурнитура",
          length: Math.round(rodLength),
          width: 25,
          thickness: 25,
        }),
      );
    }
  }
  // Полка над ящиками.
  const drawerShelf = byTitle("полка над ящиками");
  if (drawerShelf && !kupe && result.drawers?.shelfAt != null) {
    boxes.push(
      brick(
        t + SHELF_CLEARANCE,
        result.drawers.shelfAt,
        0,
        drawerShelf.length,
        t,
        drawerShelf.width,
        TONE_BODY,
        info(drawerShelf, "Полка над ящиками", body),
      ),
    );
  }

  // Ящики: фасад и короб выезжают вместе, когда открыты двери.
  const drawers = kupe ? null : result.drawers;
  if (drawers) {
    const boxSide = byTitle("ящик боковина") ?? byTitle("ящик боковина левая");
    const rightSide = byTitle("ящик боковина правая") ?? boxSide;
    const rearWall = byTitle("ящик задняя стенка");
    const boxWall = byTitle("ящик стенка");
    const system = drawerSystem(drawers.system);
    const left = t + (W - 2 * t - drawers.boxWidth) / 2;
    drawers.frontsAt.forEach((at, index) => {
      const front = byTitle(
        "фасад ящика" + (drawers.heights ? " (ряд " + (index + 1) + ")" : ""),
      );
      const { motionKey, open } = frontPose(options, "drawer", index);
      const out =
        open *
        runnerStroke(drawers.system, drawers.slide) *
        (options.fullTravel ? 1 : 0.75);
      const z = D + out;
      const first = boxes.length;
      if (front) {
        boxes.push(
          brick(
            result.gaps?.left ?? DOOR_GAP,
            at,
            z,
            drawers.frontWidth,
            drawers.heights?.[index] ?? drawers.frontHeight,
            frontT,
            TONE_FACADE,
            info(front, "Фасад ящика", facade),
          ),
        );
      }
      if (front) boxes[first].motionKey = motionKey;
      if (!boxSide || !boxWall || !rightSide) return;
      const sideStart = boxes.length;
      const y = drawers.boxesAt[index];
      const h = drawers.boxHeight;
      const back = z - drawers.boxLength;
      boxes.push(
        brick(
          left,
          y,
          back,
          t,
          h,
          drawers.boxLength,
          TONE_BODY,
          info(boxSide, "Ящик", body),
        ),
        brick(
          left + drawers.boxWidth - t,
          y,
          back,
          t,
          h,
          drawers.boxLength,
          TONE_BODY,
          info(rightSide, "Ящик", body),
        ),
        brick(
          left + t,
          y + h - boxWall.width,
          z - t,
          drawers.boxWidth - 2 * t,
          boxWall.width,
          t,
          TONE_BODY,
          info(boxWall, "Ящик", body),
        ),
        brick(
          left + t,
          y + h - boxWall.width,
          back,
          drawers.boxWidth - 2 * t,
          boxWall.width,
          t,
          TONE_BODY,
          info(rearWall ?? boxWall, "Ящик", body),
        ),
      );
      for (const right of [false, true]) {
        boxes[sideStart + Number(right)].runner = {
          right,
          out,
          length: drawers.slide,
          system: system.id,
          name: system.label,
          recess: system.box?.bottomRecess,
          line: system.screwLine ?? h / 2,
        };
      }
      // Под скрытые направляющие дно из плиты, поднято внутри короба;
      // иначе ХДФ прибит снизу.
      const undermount = drawerSystem(drawers.system).box;
      const boardBottom = undermount ? byTitle("ящик дно") : undefined;
      boxes.push(
        undermount && boardBottom
          ? brick(
              left + t,
              y + undermount.bottomRecess,
              back + t,
              drawers.boxWidth - 2 * t,
              t,
              drawers.boxLength - 2 * t,
              TONE_BODY,
              info(boardBottom, "Дно ящика", body),
            )
          : brick(
              left,
              y - BACK_THICKNESS,
              back,
              drawers.boxWidth,
              BACK_THICKNESS,
              drawers.boxLength,
              TONE_BACK,
              {
                name: `${spec.name || "Корпус"}: дно ящика`,
                material: "ХДФ (считает менеджер)",
                length: drawers.bottom.length,
                width: drawers.bottom.width,
                thickness: BACK_THICKNESS,
              },
            ),
      );
      for (let i = first; i < boxes.length; i++) boxes[i].motionKey = motionKey;
    });
  }

  if (kupe) {
    boxes.push(...kupeInterior(spec, t, result, options, info, byTitle));
  }

  // Подсветка: светящаяся полоса в пазу под LED-профиль.
  const ledInfo = (length: number): InspectionBox["info"] => ({
    name: `${spec.name || "Корпус"}: подсветка`,
    material: "Профиль и лента — фурнитура",
    length: Math.round(length),
    width: spec.ledSlot?.width ?? 10,
    thickness: spec.ledSlot?.depth ?? 10,
  });
  const grooveOf = (part: CabinetPart | undefined) =>
    part?.milling?.grooves?.find((groove) => groove.side === "top");
  const sideGroove = grooveOf(byTitle("боковина левая"));
  if (sideGroove) {
    const z = D - sideGroove.indent - sideGroove.width;
    const y = plinth + t;
    const height = H - t - y;
    boxes.push(
      brick(
        t,
        y,
        z,
        LED_PROUD,
        height,
        sideGroove.width,
        TONE_LED,
        ledInfo(height),
      ),
      brick(
        W - t - LED_PROUD,
        y,
        z,
        LED_PROUD,
        height,
        sideGroove.width,
        TONE_LED,
        ledInfo(height),
      ),
    );
  }
  // Под дном навесного: полоса снизу у переднего края.
  const bottomPart = byTitle("дно");
  const bottomGroove = grooveOf(bottomPart);
  if (bottomPart && bottomGroove) {
    boxes.push(
      brick(
        t,
        plinth - LED_PROUD,
        D - bottomGroove.indent - bottomGroove.width,
        W - 2 * t,
        LED_PROUD,
        bottomGroove.width,
        TONE_LED,
        ledInfo(W - 2 * t),
      ),
    );
  }
  const shelfGroove = grooveOf(shelf);
  if (shelf && shelfGroove) {
    const spans: Array<[number, CabinetPart]> =
      result.partitionAt === undefined
        ? [[t + SHELF_CLEARANCE, shelf]]
        : [
            [t + SHELF_CLEARANCE, shelf],
            [
              result.partitionAt + t + SHELF_CLEARANCE,
              byTitle("полка, секция 2") ?? shelf,
            ],
          ];
    for (const at of result.shelvesAt) {
      for (const [x, part] of spans) {
        boxes.push(
          brick(
            x,
            at - LED_PROUD,
            part.width - shelfGroove.indent - shelfGroove.width,
            part.length,
            LED_PROUD,
            shelfGroove.width,
            TONE_LED,
            ledInfo(part.length),
          ),
        );
      }
    }
  }

  // Цоколь спереди под дном; у купе — с отступом под нижнюю направляющую.
  const plinthPart = byTitle("цоколь");
  if (plinthPart && plinth > 0) {
    boxes.push(
      brick(
        t,
        0,
        D - t - (result.kupe ? KUPE_PLINTH_SETBACK : 0),
        W - 2 * t,
        plinth,
        t,
        TONE_BODY,
        info(plinthPart, "Цоколь", body),
      ),
    );
  }
  // Задняя стенка ХДФ накладная, за корпусом.
  if (result.back) {
    boxes.push(
      brick(
        BACK_GAP,
        plinth + BACK_GAP,
        -BACK_THICKNESS,
        result.back.width,
        result.back.length,
        BACK_THICKNESS,
        TONE_BACK,
        {
          name: `${spec.name || "Корпус"}: задняя стенка`,
          material: "ХДФ (считает менеджер)",
          length: result.back.length,
          width: result.back.width,
          thickness: BACK_THICKNESS,
        },
      ),
    );
  }

  // Двери накладные, на петлях с краю. Открытая дверь повёрнута вокруг
  // вертикальной оси петель наружу.
  const leaves = kupe
    ? []
    : result.parts.filter((part) => /: дверь складная/.test(part.title));
  const doors =
    kupe || leaves.length
      ? []
      : result.parts.filter((part) => /: дверь/.test(part.title));
  const doorBottom = round(
    H - result.doorHeight - (result.gaps?.top ?? spec.gola?.upper ?? 0),
  );

  const singleRight =
    (leaves.length ? leaves.length === 2 : doors.length === 1) &&
    (spec.blind ? spec.blind.side === "left" : spec.hinge === "right");
  doors.forEach((door, index) => {
    const {
      motionKey,
      open,
      angle: defaultAngle,
    } = frontPose(options, "door", index);
    const degrees = openingAngle(spec.hardware?.hinges);
    const angle = spec.lift ? defaultAngle : (open * degrees * Math.PI) / 180;
    const left =
      (result.doorLeft ?? DOOR_GAP) +
      index * (result.doorWidth + (result.gaps?.between ?? DOOR_GAP));
    const hingeOnRight = (doors.length === 2 && index === 1) || singleRight;
    const a = hingeOnRight ? angle : -angle;
    const articles = hingeArticles[hingeSystem(spec.hardware?.hinges).id];
    const sku =
      articles.find((v) => v === spec.hardware?.hingeSku) ?? articles[0];
    const hingeX = hingeOnRight ? left + result.doorWidth : left;
    const mount = mountFor(
      spec.hardware,
      t - (hingeOnRight ? W - hingeX : hingeX),
    );
    // Выдвижной фасад карго уезжает вперёд вместе с корзиной.
    if (spec.pullOut && doors.length === 1) {
      boxes.push({
        x: 0,
        y: 0,
        sizeX: result.doorWidth,
        sizeY: result.doorHeight,
        thickness: frontT,
        matrix: [
          1,
          0,
          0,
          left,
          0,
          1,
          0,
          doorBottom,
          0,
          0,
          1,
          D + open * (D - 60),
        ],
        tone: TONE_FACADE,
        motionKey,
        info: info(door, "Дверь", facade),
      });
      return;
    }
    // Подъёмная дверь поворачивается вверх вокруг верхнего края.
    if (spec.lift) {
      const up = Math.min(angle, (85 * Math.PI) / 180);
      const c = Math.cos(up);
      const s = Math.sin(up);
      boxes.push({
        x: 0,
        y: -result.doorHeight,
        sizeX: result.doorWidth,
        sizeY: result.doorHeight,
        thickness: frontT,
        motionKey,
        matrix: [
          1,
          0,
          0,
          left,
          0,
          c,
          s,
          H - (result.gaps?.top ?? 0) - s * frontT,
          0,
          -s,
          c,
          D + (1 - c) * frontT,
        ],
        tone: TONE_FACADE,
        info: info(door, "Дверь", facade),
      });
      return;
    }
    boxes.push({
      motionKey,
      hinge: {
        name: hingeSystem(spec.hardware?.hinges).label,
        mount,
        oppositeOverlay:
          doors.length === 1
            ? t - (hingeOnRight ? left : W - left - result.doorWidth)
            : undefined,
        sku,
        angle: a,
        degrees,
        right: hingeOnRight,
      },
      x: hingeOnRight ? -result.doorWidth : 0,
      y: 0,
      sizeX: result.doorWidth,
      sizeY: result.doorHeight,
      thickness: frontT,
      matrix: hingeFrame(
        sku,
        hingeOnRight,
        a,
        frontT,
        hingeX,
        doorBottom,
        D,
        mount,
      ),
      tone: TONE_FACADE,
      info: info(door, "Дверь", facade),
    });
  });
  // Складные двери: внешняя створка поворачивается на петлях у боковины,
  // внутренняя складывается к ней, её край едет по направляющей у фасада.
  if (leaves.length && result.leafWidth) {
    const count = leaves.length / 2;
    const w = result.leafWidth;
    const y = doorBottom;
    for (let index = 0; index < count; index += 1) {
      const { motionKey, angle } = frontPose(options, "fold", index);
      const fold = Math.min(angle, (85 * Math.PI) / 180);
      const cos = Math.cos(fold);
      const sin = Math.sin(fold);
      const left =
        (result.doorLeft ?? DOOR_GAP) + index * (result.doorWidth + DOOR_GAP);
      const onRight = (count === 2 && index === 1) || singleRight;
      // В деталях: у двух дверей левая (у боковины, средняя), правая
      // (средняя, у боковины); у одной — у боковины, средняя.
      const outer = count === 2 ? leaves[index === 0 ? 0 : 3] : leaves[0];
      const inner = count === 2 ? leaves[index === 0 ? 1 : 2] : leaves[1];
      const leafBox = (
        x: number,
        z: number,
        c: number,
        s: number,
        part: CabinetPart,
        from: number,
      ): InspectionBox => ({
        motionKey,
        x: from,
        y: 0,
        sizeX: w,
        sizeY: result.doorHeight,
        thickness: frontT,
        matrix: [c, 0, s, x, 0, 1, 0, y, -s, 0, c, z],
        tone: TONE_FACADE,
        info: info(part, "Створка", facade),
      });
      if (!onRight) {
        boxes.push(leafBox(left, D, cos, -sin, outer, 0));
        boxes.push(
          leafBox(left + w * cos + DOOR_GAP, D + w * sin, cos, sin, inner, 0),
        );
      } else {
        const hinge = left + result.doorWidth;
        boxes.push(leafBox(hinge, D, cos, sin, outer, -w));
        boxes.push(
          leafBox(
            hinge - w * cos - DOOR_GAP,
            D + w * sin,
            cos,
            -sin,
            inner,
            -w,
          ),
        );
      }
    }
  }
  const blindPart = byTitle("заглушка");
  if (blindPart && result.blindPanel) {
    boxes.push(
      brick(
        result.blindPanel.left,
        doorBottom,
        D,
        result.blindPanel.width,
        result.doorHeight,
        frontT,
        TONE_PLAIN,
        info(blindPart, "Заглушка", facade),
      ),
    );
  }

  const byName = new Map(result.parts.map((part) => [part.title, part]));
  for (const box of boxes) {
    if (!box.info) continue;
    const part = byName.get(box.info.name);
    if (!part?.hardware?.length) continue;
    const holes = mapDrilling(box, part, box.info.thickness);
    box.info.drillHoles = holes;
    box.info.holes = holes.length || undefined;
  }
  return boxes;
}

type PartInfo = (
  part: CabinetPart | undefined,
  fallbackName: string,
  material: string,
) => InspectionBox["info"];

// Начинка шкафа-купе: перегородки, полки, штанги, брючницы, ящики с
// вкладными фасадами между проставками и двери-купе на двух дорожках.
// Каждая дверь сдвигается по своей дорожке (slideKupeDoor), ящики
// открытых секций выдвигаются.
function kupeInterior(
  spec: CabinetSpec,
  t: number,
  result: CabinetResult,
  options: CabinetModelOptions,
  info: PartInfo,
  byTitle: (suffix: string) => CabinetPart | undefined,
): InspectionBox[] {
  const kupe = result.kupe!;
  const D = spec.depth;
  const plinth = Math.max(0, spec.plinth);
  const body = options.bodyMaterial;
  const facade = options.facadeMaterial;
  const open = Math.max(0, Math.min(1, options.doorOpen));
  const boxes: InspectionBox[] = [];
  const bottomTop = plinth + t;
  const name = spec.name || "Шкаф-купе";
  const { doors } = kupe;
  const step = doors.width - doors.overlap;
  const shifts =
    options.kupeShift ??
    Array.from({ length: doors.count }, (_, index) =>
      index % 2 === 1 ? -open * step : 0,
    );
  // Ящики выдвигаются вслед за дверью: насколько уехала самая
  // сдвинутая дверь.
  const moved = Math.min(
    1,
    Math.max(0, ...shifts.map((shift) => Math.abs(shift ?? 0))) / step,
  );

  kupe.partitions.forEach((left, index) => {
    boxes.push(
      brick(
        left,
        bottomTop,
        0,
        t,
        spec.height - t - bottomTop,
        D,
        TONE_BODY,
        info(byTitle(`перегородка ${index + 1}`), "Перегородка", body),
      ),
    );
  });

  // Какие участки по ширине открыты: там, где сейчас нет ни одной двери.
  const doorSpans = Array.from({ length: doors.count }, (_, index) => {
    const x = index * step + (shifts[index] ?? 0);
    return [x, x + doors.width];
  });
  const isOpen = (from: number, to: number) =>
    doorSpans.every(([x0, x1]) => x1 <= from + 1 || x0 >= to - 1);

  const drawers = result.drawers;
  for (const section of kupe.sections) {
    const suffix = sectionSuffix(section.index);
    for (const shelf of section.shelves) {
      const part = byTitle(`${shelf.kind}${suffix}`);
      if (!part) continue;
      boxes.push(
        brick(
          shelf.left ?? section.left + SHELF_CLEARANCE,
          shelf.at,
          0,
          part.length,
          t,
          part.width,
          TONE_BODY,
          info(part, "Полка", body),
        ),
      );
    }
    for (const stand of section.stands) {
      const part = byTitle(`${stand.kind ?? "стойка"}${suffix}`);
      boxes.push(
        brick(
          stand.left,
          stand.at,
          0,
          t,
          stand.height,
          part?.width ?? D - 20,
          TONE_BODY,
          info(part, "Стойка", body),
        ),
      );
    }
    const rodLength = section.width - 4;
    for (const at of section.rods) {
      boxes.push(
        brick(
          section.left + 2,
          at - 12,
          D / 2 - 12,
          rodLength,
          24,
          24,
          TONE_ROD,
          {
            name: `${name}: штанга${suffix}`,
            material: "Фурнитура",
            length: Math.round(rodLength),
            width: 25,
            thickness: 25,
          },
        ),
      );
    }
    for (const at of section.trousers) {
      // Брючница: рамка с перекладинами под полкой.
      const frame = Math.min(section.width - 20, 560);
      const x = section.left + (section.width - frame) / 2;
      boxes.push(
        brick(x, at - 40, 40, frame, 30, D - 120, TONE_ROD, {
          name: `${name}: брючница${suffix}`,
          material: "Фурнитура",
          length: Math.round(D - 120),
          width: Math.round(frame),
          thickness: 30,
        }),
      );
    }

    const box = section.drawer;
    if (!drawers || !box) continue;
    const accessible = isOpen(box.frontLeft, box.frontLeft + box.frontWidth);
    const out = accessible
      ? (options.fullTravel ? open : moved * 0.75) *
        runnerStroke(drawers.system, drawers.slide)
      : 0;
    const spacerZ = D - (drawers.inset ?? 0) - drawers.slide;
    for (const [kind, block] of [
      ["проставка ящиков", box.drawerBlock],
      ["проставка выдвижных полок", box.trayBlock],
    ] as const) {
      const spacerPart = byTitle(`${kind}${suffix}`);
      if (!block || !spacerPart) continue;
      for (const [x, width] of [
        [section.left, box.spacerLeft],
        [section.left + section.width - box.spacerRight, box.spacerRight],
      ]) {
        if (width <= 0) continue;
        boxes.push(
          brick(
            x,
            block.at,
            spacerZ,
            width,
            block.height,
            drawers.slide,
            TONE_BODY,
            info(spacerPart, "Проставка", body),
          ),
        );
      }
    }
    // Короб ящика или выдвижной полки: боковины, стенки, дно ХДФ.
    const boxAt = (
      y: number,
      h: number,
      z: number,
      kind: "ящик" | "выдвижная полка",
      extension: number,
    ) => {
      const boxSide = byTitle(`${kind} боковина${suffix}`);
      const boxWall = byTitle(`${kind} стенка${suffix}`);
      const rearWall = byTitle(`${kind} задняя стенка${suffix}`);
      if (!boxSide || !boxWall) return;
      const back = z - drawers.boxLength;
      const sideStart = boxes.length;
      const left = box.boxLeft;
      const label = kind === "ящик" ? "Ящик" : "Выдвижная полка";
      boxes.push(
        brick(
          left,
          y,
          back,
          t,
          h,
          drawers.boxLength,
          TONE_BODY,
          info(boxSide, label, body),
        ),
        brick(
          left + box.boxWidth - t,
          y,
          back,
          t,
          h,
          drawers.boxLength,
          TONE_BODY,
          info(boxSide, label, body),
        ),
        brick(
          left + t,
          y + h - boxWall.width,
          z - t,
          box.boxWidth - 2 * t,
          boxWall.width,
          t,
          TONE_BODY,
          info(boxWall, label, body),
        ),
        brick(
          left + t,
          y + h - boxWall.width,
          back,
          box.boxWidth - 2 * t,
          boxWall.width,
          t,
          TONE_BODY,
          info(rearWall ?? boxWall, label, body),
        ),
      );
      const system = drawerSystem(drawers.system);
      for (const right of [false, true]) {
        boxes[sideStart + Number(right)].runner = {
          right,
          out: extension,
          length: drawers.slide,
          system: system.id,
          name: system.label,
          recess: system.box?.bottomRecess,
          line: system.screwLine ?? h / 2,
        };
      }
      const undermount = system.box;
      const boardBottom = undermount
        ? byTitle(`${kind} дно${suffix}`)
        : undefined;
      boxes.push(
        undermount && boardBottom
          ? brick(
              left + t,
              y + undermount.bottomRecess,
              back + t,
              box.boxWidth - 2 * t,
              t,
              drawers.boxLength - 2 * t,
              TONE_BODY,
              info(boardBottom, label, body),
            )
          : brick(
              left,
              y - BACK_THICKNESS,
              back,
              box.boxWidth,
              BACK_THICKNESS,
              drawers.boxLength,
              TONE_BACK,
              {
                name: `${name}: ${kind === "ящик" ? "дно ящика" : "дно выдвижной полки"}${suffix}`,
                material: "ХДФ (считает менеджер)",
                length: drawers.boxLength,
                width: box.boxWidth,
                thickness: BACK_THICKNESS,
              },
            ),
      );
    };
    const closedZ = D - t - (drawers.inset ?? 0);
    const front = byTitle(`фасад ящика${suffix}`);
    box.frontsAt.forEach((at, index) => {
      const first = boxes.length;
      const { motionKey, open } = frontPose(
        options,
        `section-${section.index}`,
        index,
      );
      // В режиме инструкции сохраняем автоматическое выдвижение.
      const extension = options.interactiveSlides
        ? open * runnerStroke(drawers.system, drawers.slide)
        : options.frontOpen
          ? open * out
          : out;
      const z = closedZ + extension;
      if (front) {
        boxes.push(
          brick(
            box.frontLeft,
            at,
            z,
            box.frontWidth,
            drawers.frontHeight,
            t,
            TONE_FACADE,
            info(front, "Фасад ящика", facade),
          ),
        );
      }
      boxAt(box.boxesAt[index], drawers.boxHeight, z, "ящик", extension);
      if (accessible || options.interactiveSlides) {
        for (let i = first; i < boxes.length; i++)
          boxes[i].motionKey = motionKey;
      }
    });
    box.traysAt.forEach((at, index) => {
      const first = boxes.length;
      const { open, motionKey } = frontPose(
        options,
        "tray-" + section.index,
        index,
      );
      const extension = options.interactiveSlides
        ? open * runnerStroke(drawers.system, drawers.slide)
        : out;
      boxAt(
        at,
        KUPE_TRAY_BOX,
        closedZ + extension + t,
        "выдвижная полка",
        extension,
      );
      if (options.interactiveSlides)
        for (let i = first; i < boxes.length; i++)
          boxes[i].motionKey = motionKey;
    });
  }

  // Двери-купе: чётные на задней дорожке, нечётные — на передней.
  const door = byTitle("дверь купе");
  doorSpans.forEach(([x], index) => {
    boxes.push(
      brick(
        x,
        doors.bottom,
        D + doors.tracks[index],
        doors.width,
        doors.height,
        t,
        TONE_SLIDING,
        info(door, "Дверь купе", facade),
      ),
    );
    if (options.interactiveSlides)
      boxes[boxes.length - 1].motionKey = "slide/" + index;
  });
  return boxes;
}

// Поворот и сдвиг модуля к своей стене: локальные x (вдоль ряда),
// y (вверх), z (от стены к фасаду). Стена 0 — главная, 1 — боковая слева
// (ряд идёт от угла по +z), 2 — боковая справа.
function wallMatrix(wall: number, at: number, width: number, length: number) {
  if (wall === 1) return [0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, at + width];
  if (wall === 2) return [0, 0, -1, length, 0, 1, 0, 0, 1, 0, 0, at];
  return [1, 0, 0, at, 0, 1, 0, 0, 0, 0, 1, 0];
}

export function composeMatrix(outer: number[], inner: number[]) {
  const out: number[] = [];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      let value =
        outer[row * 4] * inner[col] +
        outer[row * 4 + 1] * inner[4 + col] +
        outer[row * 4 + 2] * inner[8 + col];
      if (col === 3) value += outer[row * 4 + 3];
      out.push(value);
    }
  }
  return out;
}

// Шкаф из модулей: каждый модуль своим корпусом на своём месте.
function wardrobeSetModel(
  set: WardrobeSet,
  t: number,
  options: CabinetModelOptions,
): InspectionBox[] {
  return set.modules.flatMap((item, index) => {
    const outer = wallMatrix(item.wall, item.at, item.spec.width, set.length);
    return buildCabinetModel(item.spec, t, item.result, {
      ...options,
      moduleKey: String(index),
    }).map((box) => ({
      ...box,
      matrix: composeMatrix(outer, box.matrix),
    }));
  });
}

// Диагональный угловой модуль. Точки на полу (x, z): угол комнаты в
// (0, 0), главная стена вдоль x, боковая вдоль z. Угол справа —
// зеркально: x → S − x. Повёрнутые детали строим от отрезка a → b:
// толщина откладывается в сторону toward.
function diagonalModel(
  spec: CabinetSpec,
  t: number,
  result: CabinetResult,
  options: CabinetModelOptions,
): InspectionBox[] {
  const S = spec.width;
  const H = spec.height;
  const D = spec.depth;
  const plinth = Math.max(0, spec.plinth);
  const right = spec.diagonal?.side === "right";
  const mx = (x: number) => (right ? S - x : x);
  const boxes: InspectionBox[] = [];
  const body = options.bodyMaterial;
  const facade = options.facadeMaterial;
  const find = (kind: string) =>
    result.parts.find((part) =>
      part.title.replace(/^[^:]*: /, "").startsWith(kind),
    );
  const info = (
    part: CabinetPart | undefined,
    fallback: string,
    material: string,
  ): InspectionBox["info"] => ({
    name: part?.title ?? fallback,
    material,
    length: part?.length ?? 0,
    width: part?.width ?? 0,
    thickness: t,
    ...(part ? { edges: edgeDescription(part.edgedSides) } : {}),
  });

  // Деталь от a до b (в плане), высотой sizeY от y, толщиной depth в
  // сторону toward (вектор в плане, до зеркала).
  const slab = (
    a: [number, number],
    b: [number, number],
    y: number,
    sizeY: number,
    depth: number,
    toward: [number, number],
    tone: number,
    boxInfo: InspectionBox["info"],
  ) => {
    let p0: [number, number] = [mx(a[0]), a[1]];
    let p1: [number, number] = [mx(b[0]), b[1]];
    const dir: [number, number] = [right ? -toward[0] : toward[0], toward[1]];
    let ux = p1[0] - p0[0];
    let uz = p1[1] - p0[1];
    let n: [number, number] = [-uz, ux];
    if (n[0] * dir[0] + n[1] * dir[1] < 0) {
      [p0, p1] = [p1, p0];
      ux = -ux;
      uz = -uz;
      n = [-uz, ux];
    }
    const length = Math.hypot(ux, uz);
    if (length <= 0) return;
    const u = [ux / length, uz / length];
    const nn = [n[0] / length, n[1] / length];
    boxes.push({
      x: 0,
      y: 0,
      sizeX: length,
      sizeY,
      thickness: depth,
      matrix: [u[0], 0, nn[0], p0[0], 0, 1, 0, y, u[1], 0, nn[1], p0[1]],
      tone,
      info: boxInfo,
    });
  };
  const inward: [number, number] = [-1, -1];

  // Боковины: у главного ряда (x = S − t) и у бокового (z = S − t).
  const mainSide = find(right ? "боковина левая" : "боковина правая");
  const sideSide = find(right ? "боковина правая" : "боковина левая");
  slab(
    [S - t, 0],
    [S - t, D],
    0,
    H,
    t,
    [1, 0],
    TONE_BODY,
    info(mainSide, "Боковина", body),
  );
  slab(
    [0, S - t],
    [D, S - t],
    0,
    H,
    t,
    [0, 1],
    TONE_BODY,
    info(sideSide, "Боковина", body),
  );

  // Пятиугольник: два прямоугольника и треугольник у среза.
  const pentagon = (
    y: number,
    front: number,
    part: CabinetPart | undefined,
    fallback: string,
  ) => {
    const edge = S - t;
    const boxInfo = info(part, fallback, body);
    slab([0, 0], [edge, 0], y, t, front, [0, 1], TONE_BODY, boxInfo);
    slab([0, front], [0, edge], y, t, front, [1, 0], TONE_BODY, boxInfo);
    const leg = edge - front;
    if (leg > 0) {
      slab(
        [edge, front],
        [front, edge],
        y,
        t,
        leg / Math.SQRT2 + 1,
        inward,
        TONE_BODY,
        boxInfo,
      );
    }
  };
  pentagon(plinth, D, find("дно"), "Дно");
  pentagon(H - t, D, find("крыша"), "Крыша");
  const shelf = find("полка");
  for (const at of result.shelvesAt) {
    pentagon(at, D - 20, shelf, "Полка");
  }
  if (plinth > 0) {
    slab(
      [S - t, D],
      [D, S - t],
      0,
      plinth,
      t,
      inward,
      TONE_BODY,
      info(find("цоколь"), "Цоколь", body),
    );
  }
  // Задние стенки ХДФ по обеим стенам.
  const backInfo = {
    name: `${spec.name || "Корпус"}: задняя стенка`,
    material: "ХДФ",
    length: result.diagonalBacks?.[0]?.length ?? 0,
    width: result.diagonalBacks?.[0]?.width ?? 0,
    thickness: BACK_THICKNESS,
  };
  slab(
    [0, 0],
    [S, 0],
    plinth,
    H - plinth,
    BACK_THICKNESS,
    [0, -1],
    TONE_BACK,
    backInfo,
  );
  slab(
    [0, 0],
    [0, S],
    plinth,
    H - plinth,
    BACK_THICKNESS,
    [-1, 0],
    TONE_BACK,
    backInfo,
  );

  // Двери по диагонали от боковины главного ряда (S, D) к боковине
  // бокового (D, S). Открытая дверь повёрнута на петле наружу.
  const doors = result.parts.filter((part) => /: дверь/.test(part.title));
  const q1: [number, number] = [S, D];
  const q2: [number, number] = [D, S];
  const span = Math.hypot(q2[0] - q1[0], q2[1] - q1[1]);
  const along: [number, number] = [
    (q2[0] - q1[0]) / span,
    (q2[1] - q1[1]) / span,
  ];
  const out: [number, number] = [Math.SQRT1_2, Math.SQRT1_2];

  const width = result.doorWidth;
  const bottom = Math.round((H - result.doorHeight) * 10) / 10;
  doors.forEach((door, index) => {
    const { motionKey, angle } = frontPose(options, "diagonal", index);
    // Петли у q1 (первая дверь) или у q2 (вторая из двух).
    const fromEnd = doors.length === 2 && index === 1;
    const hinge: [number, number] = fromEnd
      ? [q2[0] - along[0] * DOOR_GAP, q2[1] - along[1] * DOOR_GAP]
      : [q1[0] + along[0] * DOOR_GAP, q1[1] + along[1] * DOOR_GAP];
    const d: [number, number] = fromEnd ? [-along[0], -along[1]] : along;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const dir: [number, number] = [
      cos * d[0] + sin * out[0],
      cos * d[1] + sin * out[1],
    ];
    const normal: [number, number] = [
      cos * out[0] - sin * d[0],
      cos * out[1] - sin * d[1],
    ];
    slab(
      hinge,
      [hinge[0] + dir[0] * width, hinge[1] + dir[1] * width],
      bottom,
      result.doorHeight,
      t,
      normal,
      TONE_FACADE,
      info(door, "Дверь", facade),
    );
    boxes[boxes.length - 1].motionKey = motionKey;
  });
  return boxes;
}
