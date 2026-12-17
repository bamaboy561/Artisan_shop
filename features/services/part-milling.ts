import {
  opProblem,
  operationsOf,
  opNames,
  mm,
  toolPath,
  type XY,
  readOperations,
  rotateRoute,
  routeMeters,
  operationText,
  isBore,
  type Route,
  type Operation,
  type WorkPart,
  boreItem,
} from "./part-operations";
// Фрезеровка детали из калькулятора: скругления углов и скосы торцов.
// Координаты как у присадки: x — вдоль длины, y — вдоль ширины, начало
// в левом нижнем углу, вид на лицевую пласть.

import type { GibLabContourElement } from "@/lib/bazis-b3d";
import { buildGibLabProject } from "@/lib/bazis-giblab";
import { hardwareHoles, type PartSide } from "./drilling-hardware";

export type PartCorner = "topLeft" | "topRight" | "bottomRight" | "bottomLeft";

// Паз в лицевой пласти на всю длину стороны side: под LED-профиль,
// заднюю стенку и т. п. indent — от края side до ближней стенки паза.
export type PartGroove = {
  side: PartSide;
  indent: number;
  width: number;
  depth: number;
};

// Прорезь (короткий паз со скруглёнными концами) в пласти: под навес
// шкафа в задней стенке (Italiana Ferramenta LIBRA H1 — 12 × 54,5) и
// т. п. x, y — центр, length — вдоль оси, vertical — ось вдоль ширины
// детали; depth 0 — насквозь.
export type PartSlot = {
  x: number;
  y: number;
  length: number;
  width: number;
  depth: number;
  vertical: boolean;
  label?: string;
};

export type PartMilling = {
  routes?: Route[];
  // Радиус скругления угла, мм; 0 — угол прямой.
  corners: Record<PartCorner, number>;
  // Скос торца, градусы; 0 — без скоса.
  bevels: Record<PartSide, number>;
  grooves?: PartGroove[];
  // Срез угла по прямой (диагональный модуль шкафа): катет leg по обеим
  // сторонам угла, edge — кромка по срезу.
  chamfers?: PartChamfer[];
  // Прямоугольный вырез угла (боковина подиума, ступеньки, Г-образная
  // деталь): along — вдоль длины детали, across — вдоль ширины, edge —
  // кромка по двум сторонам выреза.
  notches?: PartNotch[];
  slots?: PartSlot[];
};

export type PartChamfer = { corner: PartCorner; leg: number; edge: boolean };

export type PartNotch = {
  corner: PartCorner;
  along: number;
  across: number;
  edge: boolean;
};

// Вырез, который можно сделать: обе стороны больше нуля и меньше детали.
export function validNotches(
  milling: PartMilling | undefined,
  length = Infinity,
  width = Infinity,
) {
  return (milling?.notches ?? []).filter(
    (item) =>
      CORNERS.includes(item.corner) &&
      Number.isFinite(item.along) &&
      Number.isFinite(item.across) &&
      item.along > 0 &&
      item.across > 0 &&
      item.along < length &&
      item.across < width,
  );
}

// Длина реза выреза, мм: две его стороны.
export function notchLength(notch: Pick<PartNotch, "along" | "across">) {
  return notch.along + notch.across;
}

// Вырезы и срезы на одной стороне детали не должны заходить друг на
// друга: возвращает текст ошибки или "".
export function notchProblem(
  milling: PartMilling | undefined,
  length: number,
  width: number,
) {
  const raw = milling?.notches ?? [];
  for (const item of raw) {
    if (!(item.along > 0 && item.across > 0)) {
      return "У выреза укажите обе стороны больше нуля.";
    }
    if (item.along >= length || item.across >= width) {
      return `Вырез ${Math.round(item.along)}×${Math.round(item.across)} мм не меньше самой детали ${Math.round(length)}×${Math.round(width)} мм.`;
    }
  }
  const take = (corner: PartCorner) => {
    const notch = validNotches(milling, length, width).find(
      (item) => item.corner === corner,
    );
    if (notch) return { x: notch.along, y: notch.across };
    const chamfer = validChamfers(milling, length, width).find(
      (item) => item.corner === corner,
    );
    if (chamfer) return { x: chamfer.leg, y: chamfer.leg };
    const radius = cornerRadius(milling, corner, length, width);
    return { x: radius, y: radius };
  };
  const pairs: [PartCorner, PartCorner, "x" | "y", number][] = [
    ["bottomLeft", "bottomRight", "x", length],
    ["topLeft", "topRight", "x", length],
    ["bottomLeft", "topLeft", "y", width],
    ["bottomRight", "topRight", "y", width],
  ];
  for (const [a, b, axis, size] of pairs) {
    if (take(a)[axis] + take(b)[axis] > size + 1e-6) {
      return "Вырезы заходят друг на друга: уменьшите размеры.";
    }
  }
  // Вырезы в противоположных углах пересекаются внутри детали, если
  // заходят друг на друга и по длине, и по ширине.
  const diagonals: [PartCorner, PartCorner][] = [
    ["topLeft", "bottomRight"],
    ["topRight", "bottomLeft"],
  ];
  for (const [a, b] of diagonals) {
    if (
      take(a).x + take(b).x > length + 1e-6 &&
      take(a).y + take(b).y > width + 1e-6
    ) {
      return "Вырезы заходят друг на друга: уменьшите размеры.";
    }
  }
  return "";
}

// Срез, который можно сделать: катет больше нуля и меньше сторон детали.
export function validChamfers(
  milling: PartMilling | undefined,
  length = Infinity,
  width = Infinity,
) {
  return (milling?.chamfers ?? []).filter(
    (item) =>
      CORNERS.includes(item.corner) &&
      Number.isFinite(item.leg) &&
      item.leg > 0 &&
      item.leg < length &&
      item.leg < width,
  );
}

// Длина среза угла, мм: гипотенуза по катетам.
export function chamferLength(chamfer: Pick<PartChamfer, "leg">) {
  return Math.SQRT2 * chamfer.leg;
}

// Паз под LED-профиль 10 × 10 мм.
export const LED_GROOVE = { width: 10, depth: 10 };

export const CORNERS: PartCorner[] = [
  "topLeft",
  "topRight",
  "bottomRight",
  "bottomLeft",
];

export const CORNER_LABELS: Record<PartCorner, string> = {
  topLeft: "Левый верхний",
  topRight: "Правый верхний",
  bottomRight: "Правый нижний",
  bottomLeft: "Левый нижний",
};

export const BEVEL_ANGLES = [0, 15, 22.5, 30, 45];

export function emptyMilling(): PartMilling {
  return {
    corners: { topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0 },
    bevels: { top: 0, right: 0, bottom: 0, left: 0 },
  };
}

export function hasMilling(milling: PartMilling | undefined) {
  return Boolean(
    milling &&
    (Object.values(milling.corners).some((radius) => radius > 0) ||
      Object.values(milling.bevels).some((angle) => angle > 0) ||
      (milling.grooves?.length ?? 0) > 0 ||
      (milling.chamfers?.length ?? 0) > 0 ||
      (milling.notches?.length ?? 0) > 0 ||
      (milling.slots?.length ?? 0) > 0 ||
      !!milling.routes?.length),
  );
}

// Радиус не больше половины меньшей стороны, иначе угол не построить.
export function cornerRadius(
  milling: PartMilling | undefined,
  corner: PartCorner,
  length: number,
  width: number,
) {
  const radius = milling?.corners[corner] ?? 0;
  return Math.max(0, Math.min(radius, Math.min(length, width) / 2));
}

// Черновик калькулятора хранится в браузере: проверяем, что прочитали.
export function sanitizeMilling(value: unknown): PartMilling | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as {
    corners?: Record<string, unknown>;
    bevels?: Record<string, unknown>;
  };
  const milling = emptyMilling();
  const number = (input: unknown) =>
    typeof input === "number" && Number.isFinite(input) && input > 0
      ? input
      : 0;
  for (const corner of CORNERS) {
    milling.corners[corner] = Math.min(number(raw.corners?.[corner]), 5000);
  }
  for (const side of ["top", "right", "bottom", "left"] as PartSide[]) {
    const angle = number(raw.bevels?.[side]);
    milling.bevels[side] = BEVEL_ANGLES.includes(angle) ? angle : 0;
  }
  const rawGrooves = (value as { grooves?: unknown }).grooves;
  const grooves = Array.isArray(rawGrooves)
    ? rawGrooves.slice(0, 20).flatMap((item): PartGroove[] => {
        if (!item || typeof item !== "object") return [];
        const raw = item as Record<string, unknown>;
        const side = raw.side as PartSide;
        if (!["top", "right", "bottom", "left"].includes(side)) return [];
        const width = Math.min(number(raw.width), 100);
        const depth = Math.min(number(raw.depth), 50);
        if (!(width > 0 && depth > 0)) return [];
        const indent =
          typeof raw.indent === "number" &&
          Number.isFinite(raw.indent) &&
          raw.indent >= 0
            ? Math.min(raw.indent, 5000)
            : 0;
        return [{ side, indent, width, depth }];
      })
    : [];
  if (grooves.length > 0) milling.grooves = grooves;
  const rawChamfers = (value as { chamfers?: unknown }).chamfers;
  const chamfers = Array.isArray(rawChamfers)
    ? rawChamfers.slice(0, 4).flatMap((item): PartChamfer[] => {
        if (!item || typeof item !== "object") return [];
        const raw = item as Record<string, unknown>;
        const corner = raw.corner as PartCorner;
        if (!CORNERS.includes(corner)) return [];
        const leg = Math.min(number(raw.leg), 5000);
        if (!(leg > 0)) return [];
        return [{ corner, leg, edge: raw.edge === true }];
      })
    : [];
  if (chamfers.length > 0) milling.chamfers = chamfers;
  const rawNotches = (value as { notches?: unknown }).notches;
  const notches = Array.isArray(rawNotches)
    ? rawNotches.slice(0, 4).flatMap((item): PartNotch[] => {
        if (!item || typeof item !== "object") return [];
        const raw = item as Record<string, unknown>;
        const corner = raw.corner as PartCorner;
        if (!CORNERS.includes(corner)) return [];
        const along = Math.min(number(raw.along), 5000);
        const across = Math.min(number(raw.across), 5000);
        if (!(along > 0 && across > 0)) return [];
        return [{ corner, along, across, edge: raw.edge === true }];
      })
    : [];
  if (notches.length > 0) milling.notches = notches;
  const rawSlots = (value as { slots?: unknown }).slots;
  const slots = Array.isArray(rawSlots)
    ? rawSlots.slice(0, 20).flatMap((item): PartSlot[] => {
        if (!item || typeof item !== "object") return [];
        const raw = item as Record<string, unknown>;
        const finite = (input: unknown) =>
          typeof input === "number" && Number.isFinite(input) ? input : NaN;
        const x = finite(raw.x);
        const y = finite(raw.y);
        const length = Math.min(number(raw.length), 2000);
        const width = Math.min(number(raw.width), 100);
        const depth = Math.min(number(raw.depth), 50);
        if (!(x >= 0 && y >= 0 && length > 0 && width > 0)) return [];
        return [
          {
            x: Math.min(x, 5000),
            y: Math.min(y, 5000),
            length: Math.max(length, width),
            width,
            depth,
            vertical: raw.vertical === true,
            ...(typeof raw.label === "string"
              ? { label: raw.label.slice(0, 60) }
              : {}),
          },
        ];
      })
    : [];
  if (slots.length > 0) milling.slots = slots;
  const routes = readOperations((value as PartMilling).routes).filter(
    (o): o is Route => !isBore(o),
  );
  if (routes.length) milling.routes = routes;
  return hasMilling(milling) ? milling : undefined;
}

// Поворот детали на 90° при раскрое: углы и торцы переходят так же,
// как кромка (верх → право).
const ROTATED_CORNER: Record<PartCorner, PartCorner> = {
  topLeft: "topRight",
  topRight: "bottomRight",
  bottomRight: "bottomLeft",
  bottomLeft: "topLeft",
};
const ROTATED_SIDE: Record<PartSide, PartSide> = {
  top: "right",
  right: "bottom",
  bottom: "left",
  left: "top",
};

// length — длина детали до поворота: нужна прорезям, у которых место
// задано точкой.
export function rotateMilling(milling: PartMilling, length = 0): PartMilling {
  const rotated = emptyMilling();
  if (milling.routes?.length)
    rotated.routes = milling.routes.map((o) => rotateRoute(o, length));
  for (const corner of CORNERS) {
    rotated.corners[ROTATED_CORNER[corner]] = milling.corners[corner];
  }
  for (const side of Object.keys(milling.bevels) as PartSide[]) {
    rotated.bevels[ROTATED_SIDE[side]] = milling.bevels[side];
  }
  if (milling.grooves?.length) {
    rotated.grooves = milling.grooves.map((groove) => ({
      ...groove,
      side: ROTATED_SIDE[groove.side],
    }));
  }
  if (milling.chamfers?.length) {
    rotated.chamfers = milling.chamfers.map((chamfer) => ({
      ...chamfer,
      corner: ROTATED_CORNER[chamfer.corner],
    }));
  }
  if (milling.slots?.length) {
    rotated.slots = milling.slots.map((slot) => ({
      ...slot,
      x: slot.y,
      y: length - slot.x,
      vertical: !slot.vertical,
    }));
  }
  if (milling.notches?.length) {
    // Длина и ширина детали меняются местами — и стороны выреза тоже.
    rotated.notches = milling.notches.map((notch) => ({
      ...notch,
      corner: ROTATED_CORNER[notch.corner],
      along: notch.across,
      across: notch.along,
    }));
  }
  return rotated;
}

// Контур детали со скруглёнными углами, срезами и вырезами углов: обход
// против часовой стрелки от левого нижнего угла, как контур детали в Базисе.
export function roundedContour(
  length: number,
  width: number,
  milling: PartMilling | undefined,
): GibLabContourElement[] {
  // На одном углу: вырез важнее среза, срез важнее скругления.
  const notches = new Map(
    validNotches(milling, length, width).map((item) => [item.corner, item]),
  );
  const chamferLeg = new Map(
    validChamfers(milling, length, width).map((item) => [
      item.corner,
      item.leg,
    ]),
  );
  const elements: GibLabContourElement[] = [];
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    if (Math.abs(x1 - x2) > 1e-6 || Math.abs(y1 - y2) > 1e-6) {
      elements.push({ type: 1, x1, y1, x2, y2 });
    }
  };
  // Угол, направления внутрь детали, и приходим ли к нему по
  // горизонтальной стороне.
  const geometry: Record<
    PartCorner,
    { x: number; y: number; dx: number; dy: number; horizontalIn: boolean }
  > = {
    bottomRight: { x: length, y: 0, dx: -1, dy: 1, horizontalIn: true },
    topRight: { x: length, y: width, dx: -1, dy: -1, horizontalIn: false },
    topLeft: { x: 0, y: width, dx: 1, dy: -1, horizontalIn: true },
    bottomLeft: { x: 0, y: 0, dx: 1, dy: 1, horizontalIn: false },
  };
  const order: PartCorner[] = [
    "bottomRight",
    "topRight",
    "topLeft",
    "bottomLeft",
  ];
  const points = (corner: PartCorner) => {
    const g = geometry[corner];
    const notch = notches.get(corner);
    const leg = chamferLeg.get(corner);
    const radius = cornerRadius(milling, corner, length, width);
    const ox = notch ? notch.along : (leg ?? radius);
    const oy = notch ? notch.across : (leg ?? radius);
    const onHorizontal = { x: g.x + g.dx * ox, y: g.y };
    const onVertical = { x: g.x, y: g.y + g.dy * oy };
    const inner = { x: g.x + g.dx * ox, y: g.y + g.dy * oy };
    return {
      in: g.horizontalIn ? onHorizontal : onVertical,
      out: g.horizontalIn ? onVertical : onHorizontal,
      inner,
      kind: notch
        ? "notch"
        : leg !== undefined
          ? "chamfer"
          : radius > 0
            ? "arc"
            : "none",
    };
  };
  let previous = points("bottomLeft").out;
  for (const corner of order) {
    const p = points(corner);
    line(previous.x, previous.y, p.in.x, p.in.y);
    if (p.kind === "notch") {
      line(p.in.x, p.in.y, p.inner.x, p.inner.y);
      line(p.inner.x, p.inner.y, p.out.x, p.out.y);
    } else if (p.kind === "chamfer") {
      line(p.in.x, p.in.y, p.out.x, p.out.y);
    } else if (p.kind === "arc") {
      elements.push({
        type: 2,
        cx: p.inner.x,
        cy: p.inner.y,
        x1: p.in.x,
        y1: p.in.y,
        x2: p.out.x,
        y2: p.out.y,
        flag: 1,
      });
    }
    previous = p.out;
  }

  return elements;
}

function decodeAttribute(value: string) {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x2F;/gi, "/")
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCharCode(Number(code)),
    )
    .replace(/&amp;/g, "&");
}

// Программа фрезеровки контура для GibLab — тем же кодом, которым сайт
// выгружает проекты Базиса (сверен со скриптом Базиса). null — фрезеровать
// нечего.
export function contourMillingProgram(
  length: number,
  width: number,
  thickness: number,
  milling: PartMilling | undefined,
) {
  if (
    !CORNERS.some(
      (corner) => cornerRadius(milling, corner, length, width) > 0,
    ) &&
    validChamfers(milling, length, width).length === 0 &&
    validNotches(milling, length, width).length === 0
  ) {
    return null;
  }
  // Вырезы, которые заходят друг на друга, дают неверный контур: в станок
  // его не отдаём, деталь помечается ошибкой в калькуляторе.
  if (notchProblem(milling, length, width)) return null;
  const project = buildGibLabProject({
    modelName: "Artisan",
    orderName: "",
    modelCode: "",
    holes: [],
    panels: [
      {
        // Пазы калькулятора идут своей программой: grooveMillingProgram.
        cuts: [],
        name: "Деталь",
        artPos: "",
        material: "",
        thickness,
        // Текстура вдоль длины: деталь не поворачивается.
        texDir: 1,
        frontFace: null,
        matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
        elements: roundedContour(length, width, milling),
        butts: [],
      },
    ],
  });
  const match = project.match(/typeId="XNC"[^>]*?program="([^"]*)"/);
  return match ? decodeAttribute(match[1]) : null;
}

const GROOVE_EDGE: Record<PartSide, string> = {
  top: "верхнего",
  right: "правого",
  bottom: "нижнего",
  left: "левого",
};

// Паз, который станок может сделать: ширина и глубина больше нуля.
// Недописанный паз из окна присадки не фрезеруется и не считается.
export function validGrooves(milling: PartMilling | undefined) {
  return (milling?.grooves ?? []).filter(
    (groove) =>
      Number.isFinite(groove.width) &&
      Number.isFinite(groove.depth) &&
      Number.isFinite(groove.indent) &&
      groove.width > 0 &&
      groove.depth > 0,
  );
}

// Паз на детали length × width: прямоугольник в координатах детали
// (x вдоль длины, y вдоль ширины) и ось, по которой идёт фреза.
export function grooveRect(groove: PartGroove, length: number, width: number) {
  const along = groove.side === "top" || groove.side === "bottom";
  const across = along ? width : length;
  const near = Math.max(0, Math.min(groove.indent, across - groove.width));
  // Отступ от стороны top/right считается от дальнего края.
  const start =
    groove.side === "top" || groove.side === "right"
      ? across - near - groove.width
      : near;
  return along
    ? { x: 0, y: start, w: length, h: groove.width, along }
    : { x: start, y: 0, w: groove.width, h: width, along };
}

const fixed = (value: number) => String(Math.round(value * 100) / 100);

// Прорезь, которую можно сделать: целиком на детали.
export function validSlots(
  milling: PartMilling | undefined,
  length = Infinity,
  width = Infinity,
) {
  return (milling?.slots ?? []).filter((slot) => {
    const rect = slotRect(slot);
    return (
      slot.width > 0 &&
      slot.length > 0 &&
      rect.x >= -0.01 &&
      rect.y >= -0.01 &&
      rect.x + rect.w <= length + 0.01 &&
      rect.y + rect.h <= width + 0.01
    );
  });
}

// Прорезь на детали: прямоугольник в координатах детали.
export function slotRect(slot: PartSlot) {
  const w = slot.vertical ? slot.width : slot.length;
  const h = slot.vertical ? slot.length : slot.width;
  return { x: slot.x - w / 2, y: slot.y - h / 2, w, h };
}

// Программа пазов для GibLab: фреза диаметром в ширину паза идёт по оси
// паза с края до края детали, без коррекции (c="0"). Паз шире фрезы
// Ø10 проходится несколькими проходами. У GibLab y идёт сверху вниз
// (как в программе присадки и в выгрузке Базиса), поэтому y переворачивается.
export function grooveMillingProgram(
  length: number,
  width: number,
  thickness: number,
  milling: PartMilling | undefined,
) {
  const grooves = validGrooves(milling);
  const slots = validSlots(milling, length, width);
  if (grooves.length === 0 && slots.length === 0) return null;
  const tools = new Map<string, number>();
  let body = "";
  let through = false;
  for (const groove of grooves) {
    const rect = grooveRect(groove, length, width);
    const tool = Math.min(groove.width, 10);
    const name = `Mill${fixed(tool)}`;
    tools.set(name, tool);
    const depth = Math.min(groove.depth, thickness - 2);
    const passes = Math.max(1, Math.ceil(groove.width / tool - 1e-6));
    for (let pass = 0; pass < passes; pass += 1) {
      // Центры проходов: от края паза + радиус до другого края − радиус.
      const span = (rect.along ? rect.h : rect.w) - tool;
      const offset =
        tool / 2 + (passes === 1 ? span / 2 : (span * pass) / (passes - 1));
      if (rect.along) {
        const y = width - (rect.y + offset);
        body += `<ms x="0" y="${fixed(y)}" dp="${fixed(depth)}" name="${name}" c="0"/><ml x="${fixed(length)}" y="${fixed(y)}"/>`;
      } else {
        const x = rect.x + offset;
        body += `<ms x="${fixed(x)}" y="${fixed(width)}" dp="${fixed(depth)}" name="${name}" c="0"/><ml x="${fixed(x)}" y="0"/>`;
      }
    }
  }
  // Прорезь: фреза идёт по оси от конца до конца, концы скругляются её
  // радиусом. Насквозь — на толщину + 2 мм, как сквозное отверстие.
  for (const slot of slots) {
    const tool = Math.min(slot.width, 10);
    const name = `Mill${fixed(tool)}`;
    tools.set(name, tool);
    const isThrough = !(slot.depth > 0) || slot.depth >= thickness - 0.05;
    through ||= isThrough;
    const depth = isThrough ? "throughBoreDepth" : fixed(slot.depth);
    const passes = Math.max(1, Math.ceil(slot.width / tool - 1e-6));
    const half = Math.max(0, slot.length / 2 - tool / 2);
    for (let pass = 0; pass < passes; pass += 1) {
      const span = slot.width - tool;
      const across =
        -span / 2 + (passes === 1 ? span / 2 : (span * pass) / (passes - 1));
      const [x1, y1, x2, y2] = slot.vertical
        ? [slot.x + across, slot.y - half, slot.x + across, slot.y + half]
        : [slot.x - half, slot.y + across, slot.x + half, slot.y + across];
      body += `<ms x="${fixed(x1)}" y="${fixed(width - y1)}" dp="${depth}" name="${name}" c="0"/><ml x="${fixed(x2)}" y="${fixed(width - y2)}"/>`;
    }
  }
  const toolXml = [...tools.entries()]
    .map(([name, d]) => `<tool name="${name}" d="${fixed(d)}" />`)
    .join("");
  const vars = through
    ? `<var comment="Глубина сквозного отверстия" name="throughBoreDepth" type="double" expr="dz+2"/>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8"?><program dx="${length.toFixed(2)}" dy="${width.toFixed(2)}" dz="${thickness.toFixed(2)}">${toolXml}${vars}${body}</program>`;
}

// Сводит присадку и фрезеровку в одну программу станка: инструменты,
// затем переменные, затем обработка — как в программах Базиса.
export function mergePrograms(first: string | null, second: string | null) {
  if (!first) return second;
  if (!second) return first;
  const head = first.match(/^[\s\S]*?<program[^>]*>/)?.[0] ?? "";
  const tools = new Map<string, string>();
  const vars = new Map<string, string>();
  let body = "";
  for (const program of [first, second]) {
    const inner = program
      .replace(/^[\s\S]*?<program[^>]*>/, "")
      .replace(/<\/program>\s*$/, "");
    for (const tool of inner.match(/<tool [^>]*\/>/g) ?? []) {
      tools.set(tool.match(/name="([^"]*)"/)?.[1] ?? tool, tool);
    }
    for (const item of inner.match(/<var [^>]*\/>/g) ?? []) {
      vars.set(item.match(/name="([^"]*)"/)?.[1] ?? item, item);
    }
    body += inner.replace(/<tool [^>]*\/>/g, "").replace(/<var [^>]*\/>/g, "");
  }
  return `${head}${[...tools.values()].join("")}${[...vars.values()].join("")}${body}</program>`;
}

// Сколько метров фрезеровать на одной детали: дуги скруглённых углов
// и длина торцов со скосом. Прайс — за погонный метр.
export function millingMeters(
  length: number,
  width: number,
  milling: PartMilling | undefined,
) {
  if (!milling || !(length > 0 && width > 0))
    return { curve: 0, bevel: 0, groove: 0, chamfer: 0, chamferEdge: 0 };
  const chamfers = validChamfers(milling, length, width);
  const notches = validNotches(milling, length, width);
  const chamferCorners = new Set([
    ...chamfers.map((item) => item.corner),
    ...notches.map((item) => item.corner),
  ]);
  const routeLength = (groove: boolean) =>
    (milling.routes ?? []).reduce(
      (sum, o) =>
        sum + ((o.kind === "slot") === groove ? routeMeters(o) * 1000 : 0),
      0,
    );
  const curve =
    routeLength(false) +
    CORNERS.reduce(
      (sum, corner) =>
        chamferCorners.has(corner)
          ? sum
          : sum + (Math.PI * cornerRadius(milling, corner, length, width)) / 2,
      0,
    );
  // Вырезы углов режутся той же фрезой по прямой, что и срезы, и
  // считаются вместе с ними по цене «Срез угла» за метр.
  const notchCorners = new Set(notches.map((item) => item.corner));
  const plainChamfers = chamfers.filter(
    (item) => !notchCorners.has(item.corner),
  );
  const chamfer =
    plainChamfers.reduce((sum, item) => sum + chamferLength(item), 0) +
    notches.reduce((sum, item) => sum + notchLength(item), 0);
  const chamferEdge =
    plainChamfers.reduce(
      (sum, item) => (item.edge ? sum + chamferLength(item) : sum),
      0,
    ) +
    notches.reduce(
      (sum, item) => (item.edge ? sum + notchLength(item) : sum),
      0,
    );
  const bevel = (Object.keys(milling.bevels) as PartSide[]).reduce(
    (sum, side) =>
      milling.bevels[side] > 0
        ? sum + (side === "top" || side === "bottom" ? length : width)
        : sum,
    0,
  );
  const groove =
    routeLength(true) +
    validGrooves(milling).reduce(
      (sum, item) =>
        sum + (item.side === "top" || item.side === "bottom" ? length : width),
      0,
    ) +
    validSlots(milling, length, width).reduce(
      (sum, item) => sum + item.length,
      0,
    );
  return {
    curve: curve / 1000,
    bevel: bevel / 1000,
    groove: groove / 1000,
    chamfer: chamfer / 1000,
    chamferEdge: chamferEdge / 1000,
  };
}

// Срезы углов для цеха: «срез угла 1592×1592 мм правый верхний, кромка
// по срезу 2251 мм».
export function describeChamfers(milling: PartMilling | undefined) {
  const notchCorners = new Set(
    validNotches(milling).map((item) => item.corner),
  );
  return [
    ...validChamfers(milling)
      .filter((item) => !notchCorners.has(item.corner))
      .map(
        (item) =>
          `срез угла ${Math.round(item.leg)}×${Math.round(item.leg)} мм ${CORNER_LABELS[item.corner].toLowerCase()}${item.edge ? `, кромка по срезу ${Math.round(chamferLength(item))} мм` : ""}`,
      ),
    ...validNotches(milling).map(
      (item) =>
        `вырез угла ${fixed(item.along).replace(".", ",")}×${fixed(item.across).replace(".", ",")} мм ${CORNER_LABELS[item.corner].toLowerCase()} (по длине × по ширине)${item.edge ? `, кромка по вырезу ${Math.round(notchLength(item))} мм` : ""}`,
    ),
  ].join("; ");
}

// Скосы торцов для цеха: «скос 45° слева, скос 45° справа». Станок с ЧПУ
// их не делает: торец режут пилой с наклоном.
export function describeBevels(milling: PartMilling | undefined) {
  if (!milling) return "";
  const names: Record<PartSide, string> = {
    top: "по верхнему краю",
    right: "по правому торцу",
    bottom: "по нижнему краю",
    left: "по левому торцу",
  };
  return (Object.keys(milling.bevels) as PartSide[])
    .filter((side) => milling.bevels[side] > 0)
    .map(
      (side) =>
        `скос ${String(milling.bevels[side]).replace(".", ",")}° ${names[side]}`,
    )
    .join(", ");
}

// Есть ли на детали кромка по срезу или вырезу — её в GibLab не задать.
export function hasCutEdge(milling: PartMilling | undefined) {
  return Boolean(
    milling?.chamfers?.some((item) => item.edge) ||
    milling?.notches?.some((item) => item.edge),
  );
}

// Обработка, которая не идёт программой станка (скосы торцов), и пазы со
// скруглениями для справки. Срезы углов идут программой контура и
// описываются отдельно: describeChamfers.
export function describeMilling(milling: PartMilling | undefined) {
  if (!milling) return "";
  const chamferCorners = new Set([
    ...validChamfers(milling).map((item) => item.corner),
    ...validNotches(milling).map((item) => item.corner),
  ]);
  const corners = CORNERS.filter(
    (corner) => milling.corners[corner] > 0 && !chamferCorners.has(corner),
  ).map(
    (corner) =>
      `R${milling.corners[corner]} ${CORNER_LABELS[corner].toLowerCase()}`,
  );
  const sideNames: Record<PartSide, string> = {
    top: "верх",
    right: "право",
    bottom: "низ",
    left: "лево",
  };
  const bevels = (Object.keys(milling.bevels) as PartSide[])
    .filter((side) => milling.bevels[side] > 0)
    .map(
      (side) =>
        `скос ${String(milling.bevels[side]).replace(".", ",")}° ${sideNames[side]}`,
    );
  const grooves = (milling.grooves ?? []).map(
    (groove) =>
      `паз ${fixed(groove.width).replace(".", ",")}×${fixed(groove.depth).replace(".", ",")} в ${fixed(groove.indent).replace(".", ",")} мм от ${GROOVE_EDGE[groove.side]} края`,
  );
  const slots = (milling.slots ?? []).map(
    (slot) =>
      `${slot.label ? `${slot.label}: ` : ""}прорезь ${fixed(slot.width).replace(".", ",")}×${fixed(slot.length).replace(".", ",")}${slot.depth > 0 ? ` глубиной ${fixed(slot.depth).replace(".", ",")}` : " насквозь"}`,
  );
  return [
    ...corners,
    ...bevels,
    ...grooves,
    ...slots,
    ...(milling.routes ?? []).map(operationText),
  ].join(", ");
}

export function applyOperations(
  part: WorkPart,
  ops: Operation[],
  prefix: string,
): WorkPart {
  const hardware = [
    ...(part.hardware ?? []).filter((h) => !h.manual),
    ...ops.filter(isBore).map((b, i) => boreItem(b, prefix + "-" + i)),
  ];
  const routes = ops.filter((o): o is Route => !isBore(o));
  const milling = { ...(part.milling ?? emptyMilling()) };
  if (routes.length) milling.routes = routes;
  else delete milling.routes;
  return {
    hardware: hardware.length ? hardware : undefined,
    milling: hasMilling(milling) ? milling : undefined,
  };
}

// Контур детали в координатах SVG (y вниз): тот же контур, что уходит
// фрезеровкой в GibLab — скругления, срезы и вырезы углов.
export function outlinePath(
  length: number,
  width: number,
  milling?: PartMilling,
) {
  const elements = roundedContour(length, width, milling);
  if (elements.length === 0) return "";
  const flip = (y: number) => width - y;
  const first = elements[0];
  if (first.type === 3) return "";
  const parts = [`M ${first.x1} ${flip(first.y1)}`];
  for (const item of elements) {
    if (item.type === 3) continue;
    if (item.type === 2) {
      const r = Math.hypot(item.x1 - item.cx, item.y1 - item.cy);
      // Обход против часовой в координатах детали — по часовой на экране
      // с перевёрнутой осью y не совпадает: флаг дуги 0.
      parts.push(`A ${r} ${r} 0 0 0 ${item.x2} ${flip(item.y2)}`);
    } else {
      parts.push(`L ${item.x2} ${flip(item.y2)}`);
    }
  }
  parts.push("Z");
  return parts.join(" ");
}

// Проверяем весь след инструмента, включая отрезки над вырезанным углом.
function clearsCorners(
  pts: XY[],
  r: number,
  l: number,
  w: number,
  m: PartMilling,
) {
  const notches = validNotches(m, l, w),
    chamfers = validChamfers(m, l, w);
  for (const corner of CORNERS) {
    const notch = notches.find((n) => n.corner === corner),
      cut = chamfers.find((c) => c.corner === corner),
      radius = cornerRadius(m, corner, l, w);
    if (!notch && !cut && !radius) continue;
    const local = pts.map((p) => ({
      x: corner.endsWith("Right") ? l - p.x : p.x,
      y: corner.startsWith("top") ? w - p.y : p.y,
    }));
    if (notch) {
      const { along: a, across: b } = notch;
      for (const [i, p] of local.entries()) {
        const q = local[i + 1] ?? p;
        const dx = q.x - p.x,
          dy = q.y - p.y;
        // Минимум расстояния до прямоугольника достигается на конце,
        // при пересечении границы или в проекции внутреннего угла.
        const projection =
          ((a - p.x) * dx + (b - p.y) * dy) / (dx * dx + dy * dy);
        for (const f of [0, 1, projection, (a - p.x) / dx, (b - p.y) / dy]) {
          if (
            f >= 0 &&
            f <= 1 &&
            Math.hypot(
              Math.max(0, p.x + f * dx - a),
              Math.max(0, p.y + f * dy - b),
            ) <
              r - 1e-6
          )
            return false;
        }
      }
    } else if (cut) {
      if (local.some((p) => p.x + p.y < cut.leg + Math.SQRT2 * r - 1e-6))
        return false;
    } else if (
      radius > r &&
      local.some(
        (p) =>
          Math.hypot(Math.max(0, radius - p.x), Math.max(0, radius - p.y)) >
          radius - r + 1e-6,
      )
    )
      return false;
  }
  return true;
}

export function operationErrors(
  ops: Operation[],
  l: number,
  w: number,
  t: number,
  part: WorkPart,
) {
  const seen = new Set<string>();
  const base = hardwareHoles(
    part.hardware?.filter((h) => !h.manual),
    l,
    w,
    t,
  );
  return ops.map((o) => {
    const error = opProblem(o, l, w, t);
    if (error) return error;
    const pts = isBore(o) ? [o] : toolPath(o);
    const key = JSON.stringify([
      isBore(o),
      o.back,
      o.d,
      o.depth,
      pts.map((p) => [mm(p.x), mm(p.y)]),
    ]);
    if (seen.has(key))
      return "Такая операция уже есть. Измените координаты или удалите копию.";
    seen.add(key);
    if (
      isBore(o) &&
      base.some(
        (h) =>
          h.kind === "face" &&
          !!h.back === o.back &&
          h.x === o.x &&
          h.y === o.y &&
          h.diameter === o.d &&
          h.depth === (o.depth || t),
      )
    )
      return "Это отверстие уже есть в исходной присадке.";
    if (part.milling && !clearsCorners(pts, o.d / 2, l, w, part.milling))
      return "Инструмент выходит за контур детали у обработанного угла.";
    return "";
  });
}
export function workProblem(part: WorkPart, l: number, w: number, t: number) {
  const ops = operationsOf(part);
  if (ops.length > 200) return "На одной детали допускается до 200 операций.";
  if (!ops.length) return "";
  const errors = operationErrors(ops, l, w, t, part);
  const i = errors.findIndex(Boolean);
  return i < 0 ? "" : opNames[ops[i].kind] + " №" + (i + 1) + ". " + errors[i];
}
