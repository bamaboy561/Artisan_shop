"use client";

import { useMemo } from "react";

import type { BazisViewPanel } from "@/features/bazis/project-view";
import { decorFromLabel } from "@/features/services/sheet-board";
import type { BazisPartHole } from "@/lib/bazis-b3d";
import { bazisPartHoles, bazisPartShape } from "@/lib/bazis-part-holes";

// Деталировка одной детали проекта: чертёж в масштабе с размерами,
// кромкой и отверстиями, как лист из альбома деталей. Только просмотр.

const EDGE = "#e2551f";
const numberFormatter = new Intl.NumberFormat("ru-RU", {
  maximumFractionDigits: 1,
});
const mm = (value: number) => numberFormatter.format(value);

type Side = "top" | "right" | "bottom" | "left";

// В проекте известно только, сколько длинных и коротких сторон в кромке.
// Одна длинная — рисуем снизу (лицевая), одна короткая — слева.
export function edgedSidesOf(panel: BazisViewPanel): Side[] {
  const sides: Side[] = [];
  if (panel.edgedLengthSides >= 1) sides.push("bottom");
  if (panel.edgedLengthSides >= 2) sides.push("top");
  if (panel.edgedWidthSides >= 1) sides.push("left");
  if (panel.edgedWidthSides >= 2) sides.push("right");
  return sides;
}

// «2Д 1Ш» — как пишут кромку в цехе.
export function edgeShort(panel: BazisViewPanel) {
  return [
    panel.edgedLengthSides > 0 ? `${panel.edgedLengthSides}Д` : "",
    panel.edgedWidthSides > 0 ? `${panel.edgedWidthSides}Ш` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export function partHolesOf(panel: BazisViewPanel): BazisPartHole[] {
  try {
    return bazisPartHoles(panel);
  } catch {
    return [];
  }
}

// «Ø5 в пласть × 8», по убыванию диаметра.
export function holeLegend(holes: BazisPartHole[]) {
  const map = new Map<
    string,
    { diameter: number; kind: string; count: number }
  >();
  for (const hole of holes) {
    const kind =
      hole.kind === "edge"
        ? "в торец"
        : hole.back
          ? "с обратной стороны"
          : "в пласть";
    const key = `${hole.diameter}:${kind}`;
    const row = map.get(key) ?? { diameter: hole.diameter, kind, count: 0 };
    row.count += 1;
    map.set(key, row);
  }
  return [...map.values()].sort(
    (a, b) => b.diameter - a.diameter || a.kind.localeCompare(b.kind, "ru"),
  );
}

function outlineOf(panel: BazisViewPanel) {
  try {
    return bazisPartShape(panel);
  } catch {
    return null;
  }
}

export function PartSheet({
  panel,
  materialName,
  className,
}: {
  panel: BazisViewPanel;
  materialName: string;
  className?: string;
}) {
  const holes = useMemo(() => partHolesOf(panel), [panel]);
  const shape = useMemo(() => outlineOf(panel), [panel]);
  const outline = shape?.outline ?? null;
  const sides = edgedSidesOf(panel);
  const legend = holeLegend(holes);
  const decor = decorFromLabel(materialName);
  const length = Math.max(1, panel.length);
  const width = Math.max(1, panel.width);
  // Поля под размерные линии — в долях большей стороны, чтобы подписи
  // были одного размера на любой детали.
  const big = Math.max(length, width);
  const font = big * 0.058;
  const pad = big * 0.16;
  const view = `${-pad} ${-pad} ${length + pad * 2} ${width + pad * 2}`;
  const flip = (y: number) => width - y;
  const edgeWidth = big * 0.014;
  const holeMin = big * 0.007;
  const dimGap = big * 0.07;
  const tick = big * 0.014;
  const grainId = `grain-${panel.position || panel.name}`.replace(
    /[^\w-]+/g,
    "",
  );

  const loopPath = (loop: number[][]) =>
    `M ${loop.map(([x, y]) => `${x.toFixed(1)} ${flip(y).toFixed(1)}`).join(" L ")} Z`;
  const shapePath = shape
    ? [shape.outline, ...shape.cutouts].map(loopPath).join(" ")
    : `M 0 0 H ${length} V ${width} H 0 Z`;

  const sideLine = (side: Side) => {
    const inset = edgeWidth / 2;
    switch (side) {
      case "bottom":
        return { x1: 0, y1: width - inset, x2: length, y2: width - inset };
      case "top":
        return { x1: 0, y1: inset, x2: length, y2: inset };
      case "left":
        return { x1: inset, y1: 0, x2: inset, y2: width };
      case "right":
        return { x1: length - inset, y1: 0, x2: length - inset, y2: width };
    }
  };

  return (
    <figure className={className}>
      <svg
        viewBox={view}
        className="block h-auto max-h-[46vh] w-full"
        role="img"
        aria-label={`Чертёж детали ${panel.name}: ${mm(panel.length)} × ${mm(panel.width)} мм`}
      >
        <defs>
          <pattern
            id={grainId}
            width={big * 0.05}
            height={big * 0.012}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={`M0 ${big * 0.006} Q ${big * 0.0125} ${big * 0.002} ${big * 0.025} ${big * 0.006} T ${big * 0.05} ${big * 0.006}`}
              fill="none"
              stroke={decor.ink}
              strokeOpacity={0.09 + decor.grain * 0.08}
              strokeWidth={big * 0.0016}
            />
          </pattern>
        </defs>

        {/* Тень и сама деталь в цвете декора: овалы и вырезы — по контуру
            из файла, иначе прямоугольник. */}
        <path
          fillRule="evenodd"
          d={shapePath}
          transform={`translate(${big * 0.008} ${big * 0.012})`}
          fill="rgba(60,40,20,0.12)"
        />
        <path
          fillRule="evenodd"
          d={shapePath}
          fill={decor.base}
          stroke={decor.edge}
          strokeWidth={outline ? big * 0.004 : big * 0.003}
          strokeLinejoin="round"
        />
        {panel.textured ? (
          <path fillRule="evenodd" d={shapePath} fill={`url(#${grainId})`} />
        ) : null}
        {outline ? (
          <rect
            x={0}
            y={0}
            width={length}
            height={width}
            fill="none"
            stroke="#6e6b63"
            strokeOpacity={0.35}
            strokeWidth={big * 0.0018}
            strokeDasharray={`${big * 0.01} ${big * 0.008}`}
          />
        ) : null}

        {(outline ? [] : sides).map((side) => (
          <line
            key={side}
            {...sideLine(side)}
            stroke={EDGE}
            strokeWidth={edgeWidth}
            strokeLinecap="square"
          />
        ))}

        {holes.map((hole, index) => {
          const r = Math.max(holeMin, hole.diameter / 2);
          if (hole.kind === "face") {
            return (
              <circle
                key={index}
                cx={hole.x}
                cy={flip(hole.y)}
                r={r}
                fill={hole.back ? "none" : "rgba(27,28,25,0.78)"}
                stroke="#1b1c19"
                strokeWidth={big * 0.002}
                strokeDasharray={
                  hole.back ? `${r * 0.6} ${r * 0.5}` : undefined
                }
              >
                <title>
                  {`Ø${mm(hole.diameter)} в пласть${hole.back ? " с обратной стороны" : ""}, глубина ${mm(hole.depth)} мм · ${mm(hole.x)} × ${mm(hole.y)}`}
                </title>
              </circle>
            );
          }
          // В торец: короткий канал от края внутрь.
          const depth = Math.min(hole.depth, big * 0.08);
          const thick = Math.max(holeMin * 1.6, hole.diameter);
          const along = hole.position;
          const rect =
            hole.side === "left"
              ? { x: 0, y: flip(along) - thick / 2, w: depth, h: thick }
              : hole.side === "right"
                ? {
                    x: length - depth,
                    y: flip(along) - thick / 2,
                    w: depth,
                    h: thick,
                  }
                : hole.side === "bottom"
                  ? {
                      x: along - thick / 2,
                      y: width - depth,
                      w: thick,
                      h: depth,
                    }
                  : { x: along - thick / 2, y: 0, w: thick, h: depth };
          return (
            <rect
              key={index}
              x={rect.x}
              y={rect.y}
              width={rect.w}
              height={rect.h}
              fill="rgba(27,28,25,0.55)"
              stroke="#1b1c19"
              strokeWidth={big * 0.0015}
            >
              <title>
                {`Ø${mm(hole.diameter)} в торец, глубина ${mm(hole.depth)} мм`}
              </title>
            </rect>
          );
        })}

        {/* Размер по длине — сверху, по ширине — слева. */}
        <g stroke="#6e6b63" strokeWidth={big * 0.0022} fill="none" aria-hidden>
          <line x1={0} y1={-dimGap} x2={length} y2={-dimGap} />
          <line x1={0} y1={-dimGap - tick} x2={0} y2={-tick * 0.4} />
          <line x1={length} y1={-dimGap - tick} x2={length} y2={-tick * 0.4} />
          <line x1={-dimGap} y1={0} x2={-dimGap} y2={width} />
          <line x1={-dimGap - tick} y1={0} x2={-tick * 0.4} y2={0} />
          <line x1={-dimGap - tick} y1={width} x2={-tick * 0.4} y2={width} />
        </g>
        <text
          x={length / 2}
          y={-dimGap - font * 0.45}
          textAnchor="middle"
          fontSize={font}
          fontWeight={700}
          fill="#1b1c19"
        >
          {mm(panel.length)}
        </text>
        <text
          x={-dimGap - font * 0.45}
          y={width / 2}
          textAnchor="middle"
          fontSize={font}
          fontWeight={700}
          fill="#1b1c19"
          transform={`rotate(-90 ${-dimGap - font * 0.45} ${width / 2})`}
        >
          {mm(panel.width)}
        </text>
        {panel.textured ? (
          <g aria-hidden>
            <line
              x1={length * 0.5 - big * 0.1}
              y1={width + pad * 0.55}
              x2={length * 0.5 + big * 0.1}
              y2={width + pad * 0.55}
              stroke="#6e6b63"
              strokeWidth={big * 0.003}
              markerEnd=""
            />
            <path
              d={`M ${length * 0.5 + big * 0.1} ${width + pad * 0.55} l ${-big * 0.018} ${-big * 0.012} M ${length * 0.5 + big * 0.1} ${width + pad * 0.55} l ${-big * 0.018} ${big * 0.012}`}
              stroke="#6e6b63"
              strokeWidth={big * 0.003}
              fill="none"
            />
          </g>
        ) : null}
      </svg>

      <figcaption className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-[var(--muted)]">
        {sides.length > 0 && !outline ? (
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className="h-1 w-5 rounded-full"
              style={{ background: EDGE }}
            />
            кромка
          </span>
        ) : null}
        {legend.map((row) => (
          <span
            key={`${row.diameter}:${row.kind}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-[color:var(--line)] bg-[var(--surface)] px-2 py-0.5 text-[var(--foreground)] tabular-nums"
          >
            <span
              aria-hidden
              className={
                row.kind === "в торец"
                  ? "h-1.5 w-2.5 rounded-[2px] bg-[#1b1c19]/60"
                  : row.kind === "с обратной стороны"
                    ? "size-2.5 rounded-full border border-dashed border-[#1b1c19]"
                    : "size-2.5 rounded-full bg-[#1b1c19]/80"
              }
            />
            Ø{mm(row.diameter)} {row.kind} × {row.count}
          </span>
        ))}
        {panel.textured ? <span>→ текстура вдоль длины</span> : null}
        {outline ? (
          <span>
            фигурная деталь по контуру из Базиса, пунктир — габарит{" "}
            {mm(panel.length)} × {mm(panel.width)}
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
}

// Маленький силуэт детали для списка: пропорции и кромка.
export function PartThumb({ panel }: { panel: BazisViewPanel }) {
  const shape = outlineOf(panel);
  if (shape) {
    const scale = 30 / Math.max(panel.length, panel.width, 1);
    const ox = (34 - panel.length * scale) / 2;
    const oy = (34 - panel.width * scale) / 2;
    const d = [shape.outline, ...shape.cutouts]
      .map(
        (loop) =>
          `M ${loop
            .map(
              ([x, y]) =>
                `${(ox + x * scale).toFixed(2)} ${(oy + (panel.width - y) * scale).toFixed(2)}`,
            )
            .join(" L ")} Z`,
      )
      .join(" ");
    return (
      <svg viewBox="0 0 34 34" className="size-[34px] shrink-0" aria-hidden>
        <path
          d={d}
          fillRule="evenodd"
          fill="var(--surface-strong)"
          stroke="var(--line-strong)"
          strokeWidth={1.4}
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  const sides = edgedSidesOf(panel);
  const ratio = panel.width / Math.max(1, panel.length);
  const w = 30;
  const h = Math.max(6, Math.min(30, w * ratio));
  const x = (34 - w) / 2;
  const y = (34 - h) / 2;
  const line = (side: Side) =>
    side === "bottom"
      ? { x1: x, y1: y + h - 1, x2: x + w, y2: y + h - 1 }
      : side === "top"
        ? { x1: x, y1: y + 1, x2: x + w, y2: y + 1 }
        : side === "left"
          ? { x1: x + 1, y1: y, x2: x + 1, y2: y + h }
          : { x1: x + w - 1, y1: y, x2: x + w - 1, y2: y + h };
  return (
    <svg viewBox="0 0 34 34" className="size-[34px] shrink-0" aria-hidden>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={1.5}
        fill="var(--surface-strong)"
        stroke="var(--line-strong)"
      />
      {sides.map((side) => (
        <line key={side} {...line(side)} stroke={EDGE} strokeWidth={2} />
      ))}
    </svg>
  );
}
