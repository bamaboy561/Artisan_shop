import {
  toolPath,
  operationsOf,
  operationText,
} from "@/features/services/part-operations";
// «Комплект для цеха»: одна страница на печать (или в PDF) со всем, что
// нужно, чтобы изготовить и собрать мебель: материалы, детали с кромкой,
// присадкой и фрезеровкой, чертёж каждой детали с отверстиями и
// размерами, фурнитура и порядок сборки.
//
// Чертёж — вид на лицевую пласть (сторона A), как в калькуляторе: x вдоль
// длины детали слева направо, y вдоль ширины снизу вверх, начало в левом
// нижнем углу. Отверстия с обратной стороны — пунктиром, в торцах —
// пунктирным каналом от края.

import {
  hardwareHoles,
  SIDE_LABELS,
  type HardwareItem,
  type PartHole,
  type PartSide,
} from "@/features/services/drilling-hardware";
import {
  describeChamfers,
  describeMilling,
  grooveRect,
  hasMilling,
  roundedContour,
  validGrooves,
  type PartMilling,
} from "@/features/services/part-milling";

import type { AssemblyStep, FittingLine } from "./assembly";

export type WorkshopPart = {
  manual?: string;
  name: string;
  length: number;
  width: number;
  thickness: number;
  quantity: number;
  edgedSides: PartSide[];
  edgeText: string;
  material: string;
  hardware?: HardwareItem[];
  milling?: PartMilling;
  fixedGrain?: boolean;
};

export type WorkshopSheetLine = {
  name: string;
  size: string;
  count: number;
};

const fmt = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
const n = (value: number) => fmt.format(Math.round(value * 100) / 100);

const escape = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ] ?? char,
  );

const EDGE_COLOR = "#d9822b";
const HOLE_COLOR = "#1f5fa8";
const DRAW_W = 560;
const DRAW_H = 300;
const PAD = 34;

// Точки контура детали: прямые и дуги (скругления) ломаной.
function contourPoints(
  length: number,
  width: number,
  milling: PartMilling | undefined,
): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  for (const element of roundedContour(length, width, milling)) {
    if (element.type === 1) {
      points.push([element.x1, element.y1], [element.x2, element.y2]);
    } else if (element.type === 2) {
      const r = Math.hypot(element.x1 - element.cx, element.y1 - element.cy);
      let from = Math.atan2(element.y1 - element.cy, element.x1 - element.cx);
      let to = Math.atan2(element.y2 - element.cy, element.x2 - element.cx);
      // Контур идёт против часовой: выпуклые скругления — тоже.
      if (element.flag === 2 || element.flag < 0) {
        if (from < to) from += Math.PI * 2;
      } else if (to < from) {
        to += Math.PI * 2;
      }
      const steps = 8;
      for (let index = 0; index <= steps; index += 1) {
        const angle = from + ((to - from) * index) / steps;
        points.push([
          element.cx + r * Math.cos(angle),
          element.cy + r * Math.sin(angle),
        ]);
      }
    }
  }
  if (points.length === 0) {
    points.push([0, 0], [length, 0], [length, width], [0, width]);
  }
  return points;
}

function holeWhere(hole: PartHole) {
  if (hole.kind === "face") return hole.back ? "обратная пласть" : "пласть A";
  return `торец ${SIDE_LABELS[hole.side].toLowerCase()}`;
}

// Чертёж детали: контур, кромка, пазы, отверстия и размеры. SVG-строка.
export function partDrawingSvg(part: WorkshopPart, holes: PartHole[]) {
  const L = part.length;
  const W = part.width;
  const k = Math.min((DRAW_W - PAD * 2) / L, (DRAW_H - PAD * 2) / W);
  const width = L * k + PAD * 2;
  const height = W * k + PAD * 2;
  const X = (x: number) => PAD + x * k;
  const Y = (y: number) => PAD + (W - y) * k;
  const svg: string[] = [];

  const outline = contourPoints(L, W, part.milling)
    .map(
      ([x, y], index) =>
        `${index ? "L" : "M"}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`,
    )
    .join(" ");
  svg.push(
    `<path d="${outline} Z" fill="#f6f2ea" stroke="#1d1a16" stroke-width="1.2"/>`,
  );

  for (const op of part.milling?.routes ?? []) {
    const points = toolPath(op)
      .map((p) => X(p.x).toFixed(2) + "," + Y(p.y).toFixed(2))
      .join(" ");
    svg.push(
      `<polyline points="${points}" fill="none" stroke="${op.back ? "#166177" : "#923917"}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${op.d * k}"/>`,
    );
  }
  // Кромка — толстой линией по стороне.
  const sides: Record<PartSide, [number, number, number, number]> = {
    bottom: [0, 0, L, 0],
    top: [0, W, L, W],
    left: [0, 0, 0, W],
    right: [L, 0, L, W],
  };
  for (const side of part.edgedSides) {
    const [x1, y1, x2, y2] = sides[side];
    svg.push(
      `<line x1="${X(x1)}" y1="${Y(y1)}" x2="${X(x2)}" y2="${Y(y2)}" stroke="${EDGE_COLOR}" stroke-width="4" stroke-linecap="square" opacity=".85"/>`,
    );
  }

  for (const groove of validGrooves(part.milling)) {
    const rect = grooveRect(groove, L, W);
    svg.push(
      `<rect x="${X(rect.x)}" y="${Y(rect.y + rect.h)}" width="${rect.w * k}" height="${Math.max(1, rect.h * k)}" fill="#9a8f80" fill-opacity=".25" stroke="#7a7166" stroke-dasharray="3 2"/>`,
    );
  }

  holes.forEach((hole, index) => {
    const label = index + 1;
    if (hole.kind === "face") {
      const r = Math.max(1.6, (hole.diameter / 2) * k);
      const through = hole.depth >= part.thickness - 0.05;
      svg.push(
        `<circle cx="${X(hole.x)}" cy="${Y(hole.y)}" r="${r.toFixed(1)}" fill="${through ? HOLE_COLOR : "none"}" fill-opacity="${through ? 0.35 : 0}" stroke="${HOLE_COLOR}" stroke-width="1"${hole.back ? ' stroke-dasharray="2 1.5"' : ""}/>`,
        `<text x="${X(hole.x) + r + 1.5}" y="${Y(hole.y) - r - 1}" class="hn">${label}</text>`,
      );
      return;
    }
    const depth = Math.max(4, hole.depth * k);
    const half = Math.max(1.2, (hole.diameter / 2) * k);
    const alongX = hole.side === "top" || hole.side === "bottom";
    const x = alongX ? hole.position : hole.side === "left" ? 0 : L;
    const y = alongX ? (hole.side === "bottom" ? 0 : W) : hole.position;
    const dx = hole.side === "left" ? 1 : hole.side === "right" ? -1 : 0;
    const dy = hole.side === "bottom" ? -1 : hole.side === "top" ? 1 : 0;
    const rx = dx ? (dx > 0 ? X(x) : X(x) - depth) : X(x) - half;
    const ry = dy ? (dy < 0 ? Y(y) - depth : Y(y)) : Y(y) - half;
    svg.push(
      `<rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${(dx ? depth : half * 2).toFixed(1)}" height="${(dy ? depth : half * 2).toFixed(1)}" fill="none" stroke="${HOLE_COLOR}" stroke-dasharray="2 1.5"/>`,
      `<text x="${(rx + (dx ? depth : half * 2) + 1.5).toFixed(1)}" y="${(ry - 1).toFixed(1)}" class="hn">${label}</text>`,
    );
  });

  // Размеры: длина снизу, ширина слева.
  svg.push(
    `<line x1="${X(0)}" y1="${Y(0) + 16}" x2="${X(L)}" y2="${Y(0) + 16}" stroke="#7a7166" marker-start="url(#a)" marker-end="url(#a)"/>`,
    `<text x="${X(L / 2)}" y="${Y(0) + 29}" text-anchor="middle" class="d">${n(L)}</text>`,
    `<line x1="${X(0) - 16}" y1="${Y(0)}" x2="${X(0) - 16}" y2="${Y(W)}" stroke="#7a7166" marker-start="url(#a)" marker-end="url(#a)"/>`,
    `<text x="${X(0) - 21}" y="${Y(W / 2)}" text-anchor="middle" class="d" transform="rotate(-90 ${X(0) - 21} ${Y(W / 2)})">${n(W)}</text>`,
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width.toFixed(0)} ${height.toFixed(0)}" width="${width.toFixed(0)}" height="${height.toFixed(0)}"><defs><marker id="a" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 2 L10 5 L0 8 z" fill="#7a7166"/></marker></defs>${svg.join("")}</svg>`;
}

// Таблица отверстий под чертежом: номер, где, координаты, Ø × глубина.
function holeTable(holes: PartHole[], thickness: number) {
  if (holes.length === 0) return `<p class="m">Без присадки.</p>`;
  const rows = holes
    .map((hole, index) => {
      const place =
        hole.kind === "face"
          ? `${n(hole.x)}</td><td>${n(hole.y)}`
          : `${n(hole.position)}</td><td>z ${n(hole.z ?? thickness / 2)}`;
      const depth =
        hole.kind === "face" && hole.depth >= thickness - 0.05
          ? "насквозь"
          : n(hole.depth);
      return `<tr><td class="n">${index + 1}</td><td>${holeWhere(hole)}</td><td>${place}</td><td>Ø${n(hole.diameter)} × ${depth}</td></tr>`;
    })
    .join("");
  return `<table class="h"><tr><th>№</th><th>Где</th><th>X / вдоль</th><th>Y / z</th><th>Ø × глубина</th></tr>${rows}</table>`;
}

// Фрезеровка целиком: срезы и вырезы углов с размерами и кромкой по ним,
// скругления, скосы, пазы.
function millingText(milling: PartMilling | undefined) {
  if (!hasMilling(milling)) return "";
  return [
    describeChamfers(milling),
    describeMilling(milling ? { ...milling, routes: undefined } : milling),
    milling?.routes?.length
      ? `Фрезеровка по чертежу · ${milling.routes.length}`
      : "",
  ]
    .filter(Boolean)
    .join("; ");
}

// Счёт отверстий: «Ø5 × 12 — 16 шт.».
function holeSummary(holes: PartHole[], thickness: number) {
  const counts = new Map<string, number>();
  for (const hole of holes) {
    const depth =
      hole.kind === "face" && hole.depth >= thickness - 0.05
        ? "скв."
        : n(hole.depth);
    const key = `Ø${n(hole.diameter)}×${depth}${hole.kind === "edge" ? " торец" : ""}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, count]) => `${key} — ${count}`)
    .join(", ");
}

export function workshopPackHtml({
  title,
  subtitle,
  parts,
  sheets,
  fittings,
  steps,
  notes,
}: {
  title: string;
  subtitle: string;
  parts: WorkshopPart[];
  // ХДФ и другое без чертежа: задние стенки, днища ящиков.
  sheets: WorkshopSheetLine[];
  fittings: FittingLine[];
  steps: AssemblyStep[];
  // Что ещё важно цеху: столешница и вырезы, что проверить.
  notes?: string[];
}) {
  const withHoles = parts.map((part) => ({
    part,
    holes: hardwareHoles(
      part.hardware,
      part.length,
      part.width,
      part.thickness,
    ),
  }));
  const totalHoles = withHoles.reduce(
    (sum, item) => sum + item.holes.length * item.part.quantity,
    0,
  );
  const partRows = withHoles
    .map(
      ({ part, holes }, index) =>
        `<tr><td class="n">${index + 1}</td><td>${escape(part.name)}<div class="m">${escape(part.material)}</div></td><td>${n(part.length)} × ${n(part.width)} × ${n(part.thickness)}</td><td>${escape(part.edgeText)}</td><td>${holes.length ? `${holes.length} отв.` : "—"}${part.manual ? `<div>${escape(part.manual)}</div>` : ""}${millingText(part.milling) ? `<div class="m">${escape(millingText(part.milling))}</div>` : ""}</td><td class="n">${part.quantity}</td></tr>`,
    )
    .join("");
  const sheetRows = sheets
    .map(
      (line) =>
        `<tr><td>${escape(line.name)}</td><td>${escape(line.size)}</td><td class="n">${line.count}</td></tr>`,
    )
    .join("");
  const fittingRows = fittings
    .map(
      (line) =>
        `<tr><td>${escape(line.label)} <span class="m">${escape(line.note)}</span></td><td class="n">${line.count} ${line.unit ?? "шт."}</td></tr>`,
    )
    .join("");
  const drawings = withHoles
    .map(
      ({ part, holes }, index) => `<section class="part">
<h3>${index + 1}. ${escape(part.name)} <span class="m">— ${n(part.length)} × ${n(part.width)} × ${n(part.thickness)} мм, ${part.quantity} шт.</span></h3>
<p class="m">${escape(part.material)} · кромка: ${escape(part.edgeText)}${part.fixedGrain ? " · текстура вдоль длины" : ""}${millingText(part.milling) ? ` · ${escape(millingText(part.milling))}` : ""}${holes.length ? ` · ${escape(holeSummary(holes, part.thickness))}` : ""}</p>
${partDrawingSvg(part, holes)}
${operationsOf(part)
  .map((o) => `<p>${escape(operationText(o))}</p>`)
  .join("")}
${part.manual ? `<p><strong>По месту</strong> · ${escape(part.manual)}</p>` : ""}
${holes.length || (!part.manual && !hasMilling(part.milling)) ? holeTable(holes, part.thickness) : ""}
</section>`,
    )
    .join("");
  const stepRows = steps
    .map((step, index) =>
      `<li><b>${escape(step.title)}.</b> ${escape(step.text)}${step.fittings.length ? `<div class="m">${step.fittings.map((item) => `${escape(item.label)} — ${item.count} ${item.unit ?? "шт."}`).join("; ")}</div>` : ""}</li>`.replace(
        "<li>",
        `<li value="${index + 1}">`,
      ),
    )
    .join("");
  const noteBlock = notes?.length
    ? `<h2>Важно</h2><ul>${notes.map((note) => `<li>${escape(note)}</li>`).join("")}</ul>`
    : "";

  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${escape(title)} — комплект для цеха</title>
<style>
body{font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1d1a16;margin:24px;max-width:980px}
h1{font-size:24px;margin:0 0 4px}h2{font-size:18px;margin:28px 0 8px}h3{font-size:15px;margin:0 0 4px}
.m{color:#7a7166;font-weight:400;font-size:12px}p{line-height:1.45;margin:0 0 6px}
table{border-collapse:collapse;width:100%;font-size:12.5px}td,th{border-top:1px solid #e3ddd3;padding:4px;text-align:left;vertical-align:top}th{font-weight:600;color:#7a7166}td.n{text-align:right;white-space:nowrap}
table.h{font-size:11.5px;margin-top:6px;max-width:620px}table.h td{padding:2px 4px}
.part{padding:14px 0;border-top:2px solid #e3ddd3;break-inside:avoid;page-break-inside:avoid}
.part svg{max-width:100%;height:auto;display:block;margin:6px 0}
svg text.d{font-size:11px;fill:#1d1a16}svg text.hn{font-size:8px;fill:${HOLE_COLOR}}
.legend span{display:inline-block;margin-right:14px}
.brand{color:#b5532c;font-weight:700;letter-spacing:.1em;font-size:12px}
ol{padding-left:20px;font-size:13px}ol li{margin:0 0 8px;line-height:1.45}
@media print{body{margin:8mm}.noprint{display:none}h2{break-after:avoid}}
</style></head><body>
<p class="brand">ARTISAN · artisan.shop.kg</p>
<h1>${escape(title)}</h1><p class="m">${escape(subtitle)}</p>
<button class="noprint" onclick="print()" style="margin:8px 0;padding:8px 16px;border-radius:999px;border:1px solid #ccc;background:#fff">Печать / сохранить PDF</button>
${noteBlock}
<h2>Детали из ЛДСП</h2>
<p class="m">${withHoles.reduce((sum, item) => sum + item.part.quantity, 0)} шт., отверстий всего ${totalHoles}. Размеры в мм: длина вдоль текстуры × ширина × толщина.</p>
<table><tr><th>№</th><th>Деталь</th><th>Размер</th><th>Кромка</th><th>Присадка, фрезеровка</th><th>Шт.</th></tr>${partRows}</table>
${sheetRows ? `<h2>ХДФ и листовое</h2><table>${sheetRows}</table>` : ""}
${fittingRows ? `<h2>Фурнитура</h2><table>${fittingRows}</table>` : ""}
<h2>Чертежи деталей</h2>
<p class="legend m"><span>Вид на пласть A, начало — левый нижний угол</span><span style="color:${EDGE_COLOR}">▬ кромка</span><span style="color:${HOLE_COLOR}">○ отверстие в пласти</span><span style="color:${HOLE_COLOR}">◌ с обратной стороны / в торце</span><span style="color:${HOLE_COLOR}">● насквозь</span></p>
${drawings}
${stepRows ? `<h2>Сборка по шагам</h2><ol>${stepRows}</ol>` : ""}
</body></html>`;
}
