// Размеры в мм, начало координат слева снизу на A даже для оборота B.
// depth=0 всегда означает явно выбранную сквозную операцию.
import type { HardwareItem } from "./drilling-hardware";
import type { PartMilling } from "./part-milling";

export type XY = { x: number; y: number };
type Tool = { d: number; depth: number; back: boolean };
export type Bore = Tool & XY & { kind: "hole" | "punch" };
export type Route = Tool &
  (
    | { kind: "path"; points: XY[]; closed: boolean }
    | (XY & { kind: "slot"; length: number; angle: number })
    | (XY & { kind: "oval"; length: number; width: number; angle: number })
  );
export type Operation = Route | Bore;
export const opNames = {
  hole: "Отверстие",
  punch: "Кернение",
  slot: "Паз",
  oval: "Овал",
  path: "По точкам",
};
export const isBore = (o: Operation): o is Bore =>
  o.kind === "hole" || o.kind === "punch";
export const mm = (n: number) => Math.round(n * 100) / 100;
export const pointText = (p: XY) => mm(p.x) + " / " + mm(p.y);
const finite = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 100000;
function point(v: unknown): v is XY {
  return (
    !!v && typeof v === "object" && finite((v as XY).x) && finite((v as XY).y)
  );
}
export function readOperations(raw: unknown): Operation[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 200).flatMap((v): Operation[] => {
    if (!v || !finite(v.d) || !finite(v.depth) || typeof v.back !== "boolean")
      return [];
    const tool = { d: v.d, depth: v.depth, back: v.back };
    if (
      v.kind === "path" &&
      Array.isArray(v.points) &&
      v.points.length <= 256 &&
      v.points.every(point)
    )
      return [
        {
          ...tool,
          kind: "path",
          points: v.points.map(({ x, y }: XY) => ({ x, y })),
          closed: v.closed === true,
        },
      ];
    if (!point(v)) return [];
    const pos = { ...tool, x: v.x, y: v.y };
    const data = v as Operation;
    if (isBore(data)) return [{ ...pos, kind: data.kind }];
    if (data.kind === "path" || !finite(data.length) || !finite(data.angle))
      return [];
    const dims = { ...pos, length: data.length, angle: data.angle };
    if (data.kind === "slot") return [{ ...dims, kind: "slot" }];
    if (data.kind === "oval" && finite(data.width))
      return [{ ...dims, kind: "oval", width: data.width }];
    return [];
  });
}

export function rotateRoute(o: Route, length: number): Route {
  if (o.kind === "path")
    return {
      ...o,
      points: o.points.map((p) => ({ x: p.y, y: mm(length - p.x) })),
    };
  return { ...o, x: o.y, y: mm(length - o.x), angle: o.angle - 90 };
}

// Ось инструмента. Для овала смещаем контур внутрь по нормали,
// а не уменьшаем две полуоси. Ломаная с шагом по углу до 2°.
export function toolPath(o: Route): XY[] {
  if (o.kind === "path")
    return o.closed && o.points.length ? [...o.points, o.points[0]] : o.points;
  const a = (o.angle * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  const pos = (x: number, y: number) => ({
    x: o.x + x * c - y * s,
    y: o.y + x * s + y * c,
  });
  const r = o.d / 2;
  if (o.kind === "slot")
    return [pos(-o.length / 2 + r, 0), pos(o.length / 2 - r, 0)];
  const rx = o.length / 2,
    ry = o.width / 2;
  const count = Math.min(
    2048,
    4 *
      Math.ceil(
        Math.max(45, (Math.PI * Math.sqrt(Math.max(rx, ry) / 0.06)) / 4),
      ),
  );
  return Array.from({ length: count + 1 }, (_, i) => {
    const t = ((i % count) * 2 * Math.PI) / count,
      u = Math.cos(t),
      v = Math.sin(t);
    const nx = ry * u,
      ny = rx * v,
      k = r / (Math.hypot(nx, ny) || 1);
    return pos(rx * u - nx * k, ry * v - ny * k);
  });
}
export function routeMeters(o: Route) {
  const points = toolPath(o);
  return (
    points
      .slice(1)
      .reduce(
        (sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.y - points[i].y),
        0,
      ) / 1000
  );
}
export function operationText(o: Operation) {
  const where =
    o.kind === "path"
      ? o.points.map(pointText).join(" → ") + (o.closed ? " → начало" : "")
      : "X" + mm(o.x) + " Y" + mm(o.y);
  const size =
    o.kind === "oval"
      ? `${o.length}×${o.width} мм, ${o.angle}°, `
      : o.kind === "slot"
        ? `${o.length}×${o.d} мм, ${o.angle}°, `
        : "";
  return `${opNames[o.kind]} · ${o.back ? "B" : "A"} · ${where} · ${size}Ø${o.d} · ${o.depth === 0 ? "насквозь" : "гл. " + o.depth + " мм"}`;
}

export function opProblem(
  o: Operation,
  l: number,
  w: number,
  t: number,
): string {
  if (![l, w, t, o.d].every((n) => finite(n) && n > 0) || o.d < 0.1)
    return "Укажите положительные размеры детали и диаметр от 0,1 мм.";
  if (
    !finite(o.depth) ||
    o.depth < 0 ||
    o.depth >= t - 0.05 ||
    (o.depth > 0 && o.depth < 0.1)
  )
    return "Глухая обработка должна быть от 0,1 мм и меньше толщины детали. Для прохода выберите «Насквозь».";
  if (o.kind === "punch" && !o.depth) return "Для кернения задайте глубину.";
  if (
    o.kind === "path" &&
    (o.points.length < (o.closed ? 3 : 2) || o.points.length > 256)
  )
    return "Нужны минимум две точки, для замкнутого контура — три. Максимум 256.";
  if (
    (o.kind === "oval" || o.kind === "slot") &&
    (!finite(o.angle) ||
      !finite(o.length) ||
      (o.kind === "oval" && !finite(o.width)))
  )
    return "Проверьте размеры и угол.";
  if (o.kind === "slot" && !(o.length > o.d))
    return "Длина паза должна быть больше его ширины.";
  if (o.kind === "oval") {
    const min = Math.min(o.length, o.width),
      max = Math.max(o.length, o.width);
    if (!(min > 0 && o.d * max < min * min))
      return "Для такого овала нужна фреза меньшего диаметра. Проверьте радиус на концах.";
  }
  if (o.kind === "oval") {
    const a = (o.angle * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    const dx = Math.hypot(o.length * c, o.width * s) / 2,
      dy = Math.hypot(o.width * c, o.length * s) / 2;
    if (
      o.x < dx - 1e-6 ||
      o.x > l - dx + 1e-6 ||
      o.y < dy - 1e-6 ||
      o.y > w - dy + 1e-6
    )
      return "Овал выходит за край детали.";
  }
  const pts = isBore(o) ? [o] : toolPath(o);
  const r = o.d / 2;
  if (
    pts.some(
      (p) =>
        !point(p) ||
        p.x < r - 1e-6 ||
        p.y < r - 1e-6 ||
        p.x > l - r + 1e-6 ||
        p.y > w - r + 1e-6,
    )
  )
    return "Обработка выходит за край детали. Проверьте координаты и радиус инструмента.";
  if (
    o.kind === "path" &&
    pts.some(
      (p, i) => i && Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) < 0.01,
    )
  )
    return "Уберите совпадающие соседние точки.";
  return "";
}

export function boreItem(b: Bore, id: string): HardwareItem {
  return {
    id,
    kind: "hole",
    manual: b.kind,
    side: "bottom",
    count: 1,
    offset: b.x,
    indent: b.y,
    spacing: 0,
    mirror: false,
    edge: false,
    ...(b.back ? { back: true } : {}),
    holes: [{ diameter: b.d, depth: b.depth }],
  };
}
export type WorkPart = { hardware?: HardwareItem[]; milling?: PartMilling };
export function operationsOf(part: WorkPart): Operation[] {
  const bores = (part.hardware ?? []).flatMap((h): Bore[] =>
    h.manual && h.kind === "hole" && !h.edge && h.holes[0]
      ? [
          {
            kind: h.manual,
            x: h.places?.[0] ?? h.offset,
            y: h.indent,
            d: h.holes[0].diameter,
            depth: h.holes[0].depth,
            back: !!h.back,
          },
        ]
      : [],
  );
  return [...bores, ...(part.milling?.routes ?? [])];
}

export function routeProgram(
  routes: Route[] | undefined,
  l: number,
  w: number,
  t: number,
  back = false,
) {
  const list = routes?.filter((o) => o.back === back);
  if (!list?.length) return null;
  const tools = new Set<number>();
  let body = "";
  for (const o of list) {
    const problem = opProblem(o, l, w, t);
    if (problem) throw Error(problem);
    tools.add(o.d);
    let prev = "";
    for (const p of toolPath(o)) {
      const xy = `x="${mm(p.x)}" y="${mm(w - p.y)}"`;
      if (xy === prev) continue;
      body += prev
        ? `<ml ${xy}/>`
        : `<ms ${xy} dp="${o.depth === 0 ? "throughBoreDepth" : o.depth}" name="Mill${o.d}" c="0"/>`;
      prev = xy;
    }
  }
  const xml = [...tools]
    .map((d) => `<tool name="Mill${d}" d="${d}" />`)
    .join("");
  const vars = list.some((o) => o.depth === 0)
    ? '<var name="throughBoreDepth" type="double" expr="dz+2"/>'
    : "";
  return `<?xml version="1.0" encoding="UTF-8"?><program dx="${l}" dy="${w}" dz="${t}">${xml}${vars}${body}</program>`;
}
