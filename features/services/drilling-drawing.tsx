"use client";

// Чертёж детали для присадки: вид на лицевую пласть.
//
// Все подписи, засечки и толщины задаются в пикселях экрана и
// пересчитываются в единицы чертежа (мм) по фактическому размеру SVG,
// поэтому цифры читаются одинаково и на телефоне, и на большом мониторе,
// какой бы ни была деталь — 300 мм или 2700 мм.
//
// У выбранной фурнитуры видна цепочка размеров вдоль края (от угла до
// каждого места) и расстояние от края до центра. Отверстие можно тянуть
// пальцем или мышкой: вдоль края меняется «От угла», поперёк — «От края
// до центра».

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

import {
  HARDWARE,
  SIDE_LABELS,
  hardwareHoles,
  movePlace,
  placesAlong,
  type HardwareField,
  type HardwareItem,
  type PartHole,
  type PartSide,
} from "./drilling-hardware";
import { PART_ROLE_EDGES, edgeName, type PartRole } from "./drilling-templates";
import {
  grooveRect,
  roundedContour,
  slotRect,
  type PartMilling,
} from "./part-milling";

const SIDES: PartSide[] = ["top", "right", "bottom", "left"];

const OPPOSITE: Record<PartSide, PartSide> = {
  top: "bottom",
  bottom: "top",
  left: "right",
  right: "left",
};

// Спокойные цвета фурнитуры: у каждой своя метка в списке и на чертеже.
export const ITEM_COLORS = [
  "#2f7d6d",
  "#4b5fa8",
  "#9a5a2a",
  "#7a4f8c",
  "#5f7a2f",
  "#3f6f8f",
  "#a0473f",
  "#6b6157",
];

const ACCENT = "var(--accent)";
const INK = "#252b29";
const MUTED = "#69716d";
const LINE = "#b9a991";

const ERROR = "#b42318";

export type DrawingGroup = {
  item: HardwareItem;
  holes: PartHole[];
  color: string;
  /** Отверстия, которые не помещаются: не сверлятся, видны красным. */
  outside?: PartHole[];
};

export type DragPatch = Partial<
  Pick<HardwareItem, "offset" | "indent" | "places" | "count">
>;

function sideLength(side: PartSide, length: number, width: number) {
  return side === "top" || side === "bottom" ? length : width;
}

// Положение отверстия вдоль края: x для верхнего/нижнего, y для боковых.
function alongOf(hole: PartHole, side: PartSide) {
  if (hole.kind === "edge") return hole.position;
  return side === "top" || side === "bottom" ? hole.x : hole.y;
}

function hasIndentField(item: HardwareItem) {
  if (!HARDWARE[item.kind].fields.includes("indent")) return false;
  if (item.kind === "hole" && item.edge) return false;
  return true;
}

const fmt = (value: number) =>
  String(Math.round(value * 10) / 10).replace(".", ",");

// Контур детали в координатах SVG (y вниз): тот же контур, что уходит
// фрезеровкой в GibLab — скругления, срезы и вырезы углов.
function outlinePath(length: number, width: number, milling?: PartMilling) {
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

// Размер SVG на экране: сколько мм чертежа в одном пикселе.
function useUnitsPerPixel(
  ref: React.RefObject<SVGSVGElement | null>,
  length: number,
  width: number,
  padPx: number,
) {
  const [k, setK] = useState(() => (Math.max(length, width) * 1.3) / 320);
  useLayoutEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const measure = () => {
      const rect = svg.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) return;
      setK((current) => {
        // Поле вокруг детали в мм зависит от масштаба: пересчитываем,
        // пока масштаб не перестанет меняться (обычно хватает одного раза).
        const pad = padPx * current;
        const next = Math.max(
          (length + pad * 2) / rect.width,
          (width + pad * 2) / rect.height,
        );
        return Math.abs(next - current) / current > 0.01 ? next : current;
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [ref, length, width, padPx, k]);
  return k;
}

type DragState = {
  pointerId: number;
  item: HardwareItem;
  startX: number;
  startY: number;
  // В какую сторону растёт отступ, когда тянем вдоль края.
  alongSign: number;
  // Вдоль не двигается (сейчас всегда можно: места двигаются по одному).
  alongLocked: boolean;
  // Какое место тянут, если двигаем места по одному.
  placeIndex: number | null;
  // Последние отправленные значения: по ним видно, что поменялось, даже
  // если палец вернулся туда, откуда начал.
  lastOffset: number;
  lastIndent: number;
  alongBase: number;
  // Куда «внутрь детали» по осям x/y чертежа (y детали вверх).
  inward: [number, number];
  axis: "along" | "across" | null;
  available: number;
  across: number;
  moved: boolean;
};

export function PartDrawing({
  length,
  width,
  thickness,
  groups,
  selectedId,
  onSelect,
  onDrag,
  onDragStart,
  side,
  onSide,
  milling,
  role,
  focusField,
  dragHint = false,
  flash = null,
  edgedSides = [],
  grain = false,
  className,
}: {
  length: number;
  width: number;
  thickness: number;
  groups: DrawingGroup[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDrag: (id: string, patch: DragPatch) => void;
  /** Начало перетаскивания: чтобы «Отменить» вернул всё одним шагом. */
  onDragStart?: () => void;
  side: PartSide;
  onSide: (side: PartSide) => void;
  milling?: PartMilling;
  role?: PartRole;
  /** Поле, в котором сейчас курсор: его размер на чертеже ярче. */
  focusField?: HardwareField | null;
  /** Первый раз: пульсирующее кольцо и «потяните» у выбранного отверстия. */
  dragHint?: boolean;
  /** «Показать на чертеже»: кольца вокруг отверстий этой фурнитуры. */
  flash?: { id: string; key: number } | null;
  /** Края с кромкой. */
  edgedSides?: PartSide[];
  /** Текстура вдоль длины. */
  grain?: boolean;
  className?: string;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const PAD_PX = 48;
  const k = useUnitsPerPixel(svgRef, length, width, PAD_PX);
  const px = (value: number) => value * k;
  const pad = px(PAD_PX);
  const view = `${-pad} ${-pad} ${length + pad * 2} ${width + pad * 2}`;
  const flip = (y: number) => width - y;
  // Подсказка у отверстия: какая фурнитура и какое по счёту отверстие —
  // по номеру, чтобы после перетаскивания цифры были свежими.
  const [hover, setHover] = useState<{ id: string; index: number } | null>(
    null,
  );
  const [dragging, setDragging] = useState(false);
  const drag = useRef<DragState | null>(null);

  // Палец на отверстии: страница не должна прокручиваться, иначе браузер
  // прервёт перетаскивание. touch-action у элементов SVG работает не везде,
  // поэтому гасим прокрутку обычным (не пассивным) обработчиком.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onTouchStart = (event: TouchEvent) => {
      const target = event.target as Element | null;
      if (target?.hasAttribute("data-hit")) event.preventDefault();
    };
    const onTouchMove = (event: TouchEvent) => {
      if (drag.current) event.preventDefault();
    };
    svg.addEventListener("touchstart", onTouchStart, { passive: false });
    svg.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      svg.removeEventListener("touchstart", onTouchStart);
      svg.removeEventListener("touchmove", onTouchMove);
    };
  }, []);

  const selected = groups.find((group) => group.item.id === selectedId);
  const selectedItem = selected?.item ?? null;

  // Отверстия выбранной фурнитуры только у основного края (без зеркала):
  // по ним строится цепочка размеров.
  const chain = (() => {
    if (!selectedItem || selectedItem.kind === "bazis") return null;
    // У петли размеры — по чашкам, крепёж рядом их только запутает.
    const main = hardwareHoles(
      [{ ...selectedItem, mirror: false }],
      length,
      width,
      thickness,
    ).filter(
      (hole) =>
        selectedItem.kind !== "hinge" ||
        hole.diameter === selectedItem.holes[0]?.diameter,
    );
    if (main.length === 0) return null;
    const along = [
      ...new Set(
        main.map(
          (hole) => Math.round(alongOf(hole, selectedItem.side) * 10) / 10,
        ),
      ),
    ].sort((a, b) => a - b);
    const firstFace = main.find((hole) => hole.kind === "face");
    return {
      side: selectedItem.side,
      along,
      available: sideLength(selectedItem.side, length, width),
      indent:
        hasIndentField(selectedItem) && selectedItem.indent > 0 && firstFace
          ? {
              at: alongOf(firstFace, selectedItem.side),
              value: selectedItem.indent,
            }
          : null,
    };
  })();

  // Точка на краю детали в координатах SVG и направление наружу.
  const edgeAt = (s: PartSide, along: number): [number, number] => {
    switch (s) {
      case "top":
        return [along, 0];
      case "bottom":
        return [along, width];
      case "left":
        return [0, flip(along)];
      case "right":
        return [length, flip(along)];
    }
  };
  const outward: Record<PartSide, [number, number]> = {
    top: [0, -1],
    bottom: [0, 1],
    left: [-1, 0],
    right: [1, 0],
  };
  const tangent: Record<PartSide, [number, number]> = {
    top: [1, 0],
    bottom: [1, 0],
    left: [0, -1],
    right: [0, -1],
  };
  const at = (s: PartSide, along: number, distance: number) => {
    const [x, y] = edgeAt(s, along);
    const [ox, oy] = outward[s];
    return [x + ox * distance, y + oy * distance] as [number, number];
  };
  const textRotate = (s: PartSide, x: number, y: number) =>
    s === "left" || s === "right" ? `rotate(-90 ${x} ${y})` : undefined;

  // ——— Перетаскивание отверстий ———

  const toPart = (event: { clientX: number; clientY: number }) => {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return null;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      matrix.inverse(),
    );
    // В координатах детали y идёт вверх.
    return { x: point.x, y: width - point.y };
  };

  const startDrag = (
    event: ReactPointerEvent<SVGElement>,
    group: DrawingGroup,
    hole: PartHole,
  ) => {
    onSelect(group.item.id);
    setHover({ id: group.item.id, index: group.holes.indexOf(hole) });
    const item = group.item;
    if (item.kind === "bazis") return;
    const start = toPart(event);
    if (!start) return;
    event.preventDefault();
    svgRef.current?.setPointerCapture(event.pointerId);

    const available = sideLength(item.side, length, width);
    const across = sideLength(
      item.side === "top" || item.side === "bottom" ? "left" : "top",
      length,
      width,
    );
    // С какой стороны отверстие: у основного края или у зеркального.
    let holeSide = item.side;
    if (hole.kind === "edge") holeSide = hole.side;
    else if (item.mirror) {
      const value =
        item.side === "top" || item.side === "bottom" ? hole.y : hole.x;
      const mainAt =
        item.side === "bottom" || item.side === "left"
          ? item.indent
          : (item.side === "top" ? width : length) - item.indent;
      const otherAt =
        item.side === "bottom" || item.side === "left"
          ? (item.side === "bottom" ? width : length) - item.indent
          : item.indent;
      holeSide =
        Math.abs(value - mainAt) <= Math.abs(value - otherAt)
          ? item.side
          : OPPOSITE[item.side];
    }
    const inward: [number, number] = {
      bottom: [0, 1],
      top: [0, -1],
      left: [1, 0],
      right: [-1, 0],
    }[holeSide] as [number, number];

    const count = Math.max(1, Math.round(item.count));
    const along = alongOf(hole, item.side);
    const alongSign = 1;
    let alongBase = item.offset;
    // Место, которое тянут: двигается только оно, остальные стоят.
    let placeIndex: number | null = null;
    if (item.kind !== "shelfPins") {
      if (count === 1 && !item.places?.length) {
        alongBase = item.offset > 0 ? item.offset : available / 2;
      } else {
        const places = placesAlong(item, length, width);
        let best = 0;
        places.forEach((place, index) => {
          if (Math.abs(place - along) < Math.abs(places[best] - along)) {
            best = index;
          }
        });
        placeIndex = best;
        alongBase = places[best];
      }
    }
    const alongLocked = false;
    drag.current = {
      placeIndex,
      pointerId: event.pointerId,
      item,
      startX: start.x,
      startY: start.y,
      alongSign,
      alongLocked,
      lastOffset: item.offset,
      lastIndent: item.indent,
      alongBase,
      inward,
      axis: null,
      available,
      across,
      moved: false,
    };
  };

  const moveDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const point = toPart(event);
    if (!point) return;
    const dx = point.x - state.startX;
    const dy = point.y - state.startY;
    const horizontal =
      state.item.side === "top" || state.item.side === "bottom";
    const dAlong = horizontal ? dx : dy;
    const dAcross = dx * state.inward[0] + dy * state.inward[1];
    // Сначала порог, чтобы простое нажатие ничего не сдвигало, потом
    // ось: тянем либо вдоль края, либо поперёк — не наискосок.
    if (!state.moved) {
      if (Math.hypot(dx, dy) < px(5)) return;
      state.moved = true;
      state.axis =
        (Math.abs(dAlong) >= Math.abs(dAcross) && !state.alongLocked) ||
        !hasIndentField(state.item)
          ? "along"
          : "across";
      if (state.axis === "along" && state.alongLocked) return;
      setDragging(true);
      onDragStart?.();
    }
    const item = state.item;
    if (state.axis === "along") {
      const count = Math.max(1, Math.round(item.count));
      if (state.alongLocked) return;
      let next = state.alongBase + dAlong / state.alongSign;
      if (state.placeIndex !== null) {
        next = Math.min(state.available, Math.max(0, Math.round(next)));
        if (next !== state.lastOffset) {
          state.lastOffset = next;
          onDrag(
            item.id,
            movePlace(item, length, width, state.placeIndex, next),
          );
        }
        return;
      }
      const max =
        item.kind === "shelfPins"
          ? Math.max(0, state.available - (count - 1) * item.spacing)
          : count === 1
            ? state.available
            : state.available / 2;
      next = Math.min(max, Math.max(0, Math.round(next)));
      if (next !== state.lastOffset) {
        state.lastOffset = next;
        onDrag(item.id, { offset: next });
      }
    } else {
      let next = item.indent + dAcross;
      next = Math.min(state.across, Math.max(0, Math.round(next * 2) / 2));
      if (next !== state.lastIndent) {
        state.lastIndent = next;
        onDrag(item.id, { indent: next });
      }
    }
  };

  const endDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
    if (svgRef.current?.hasPointerCapture(event.pointerId)) {
      svgRef.current.releasePointerCapture(event.pointerId);
    }
  };

  // Ближайшие края для подсказки у отверстия: «50 от «к дну», 9 от «зад»».
  const holeTip = useCallback(
    (hole: PartHole) => {
      const name = (s: PartSide) =>
        edgeName(s, role, SIDE_LABELS).replace(" край", "");
      const size = `Ø${fmt(hole.diameter)} · ${
        hole.depth >= thickness && hole.kind === "face"
          ? "насквозь"
          : `глубина ${fmt(hole.depth)}`
      }${hole.kind === "face" && hole.back ? " · с обратной" : ""}${
        hole.kind === "edge" ? " · в торец" : ""
      }`;
      if (hole.kind === "edge") {
        const horizontal = hole.side === "top" || hole.side === "bottom";
        const available = horizontal ? length : width;
        const near: PartSide =
          hole.position <= available / 2
            ? horizontal
              ? "left"
              : "bottom"
            : horizontal
              ? "right"
              : "top";
        const distance = Math.min(hole.position, available - hole.position);
        return [size, `${fmt(distance)} мм от края «${name(near)}»`];
      }
      const nearX: PartSide = hole.x <= length / 2 ? "left" : "right";
      const nearY: PartSide = hole.y <= width / 2 ? "bottom" : "top";
      const dx = Math.min(hole.x, length - hole.x);
      const dy = Math.min(hole.y, width - hole.y);
      return [
        size,
        `${fmt(dx)} от «${name(nearX)}» · ${fmt(dy)} от «${name(nearY)}»`,
      ];
    },
    [length, role, thickness, width],
  );

  const sideTitle = (s: PartSide) => {
    const roleName = role ? PART_ROLE_EDGES[role][s] : undefined;
    const size =
      s === "top" ? `${length} мм` : s === "left" ? `${width} мм` : "";
    return [roleName, size].filter(Boolean).join(" · ");
  };

  // ——— Рисование ———

  const stroke = px(1);
  const font = px(12.5);
  const smallFont = px(11.5);
  const chainDistance = px(14);
  const titleDistance = px(37);
  const chainStrong =
    focusField === "offset" ||
    focusField === "count" ||
    focusField === "spacing";
  const indentStrong = focusField === "indent";

  const renderChain = () => {
    if (!chain) return null;
    const s = chain.side;
    const points = [0, ...chain.along, chain.available];
    const t = tangent[s];
    const o = outward[s];
    const tick = px(4);
    const color = ACCENT;
    const [x1, y1] = at(s, 0, chainDistance);
    const [x2, y2] = at(s, chain.available, chainDistance);
    const segments: React.ReactNode[] = [];
    for (let index = 0; index + 1 < points.length; index += 1) {
      const from = points[index];
      const to = points[index + 1];
      const span = to - from;
      if (span <= 0.05) continue;
      const text = fmt(span);
      const textWidth = smallFont * (0.6 * text.length + 0.8);
      const first = index === 0;
      const last = index === points.length - 2;
      // Не влезает — подпись только у крайних отрезков, чуть дальше.
      const fits = span / 1 >= textWidth;
      if (!fits && !first && !last) continue;
      const [mx, my] = at(s, (from + to) / 2, chainDistance + px(fits ? 0 : 0));
      const lift = px(chainStrong ? 0 : 6.5);
      const tx = mx + o[0] * lift;
      const ty = my + o[1] * lift;
      segments.push(
        <g key={`seg-${index}`} transform={textRotate(s, tx, ty)}>
          {chainStrong ? (
            <rect
              x={tx - textWidth / 2}
              y={ty - smallFont * 0.72}
              width={textWidth}
              height={smallFont * 1.44}
              rx={smallFont * 0.4}
              fill={color}
            />
          ) : (
            <rect
              x={tx - textWidth / 2}
              y={ty - smallFont * 0.62}
              width={textWidth}
              height={smallFont * 1.24}
              rx={smallFont * 0.3}
              fill="var(--surface-strong, #fff)"
            />
          )}
          <text
            x={tx}
            y={ty}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={smallFont}
            fontWeight={700}
            fill={chainStrong ? "#fff" : color}
          >
            {text}
          </text>
        </g>,
      );
    }
    return (
      <g pointerEvents="none" className="drill-fade">
        {chain.along.map((value) => {
          const [ex1, ey1] = at(s, value, px(2));
          const [ex2, ey2] = at(s, value, chainDistance + px(4));
          return (
            <line
              key={`ext-${value}`}
              x1={ex1}
              y1={ey1}
              x2={ex2}
              y2={ey2}
              stroke={color}
              strokeWidth={stroke * 0.8}
              opacity={0.55}
            />
          );
        })}
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={color}
          strokeWidth={stroke}
        />
        {points.map((value, index) => {
          const [cx, cy] = at(s, value, chainDistance);
          // Засечка под 45° — как на мебельных чертежах.
          const dx = (t[0] + o[0]) * tick * 0.7;
          const dy = (t[1] + o[1]) * tick * 0.7;
          return (
            <line
              key={`tick-${index}`}
              x1={cx - dx}
              y1={cy - dy}
              x2={cx + dx}
              y2={cy + dy}
              stroke={color}
              strokeWidth={stroke * 1.4}
            />
          );
        })}
        {segments}
      </g>
    );
  };

  const renderIndent = () => {
    if (!chain?.indent) return null;
    const s = chain.side;
    const [ex, ey] = edgeAt(s, chain.indent.at);
    const o = outward[s];
    const cx = ex - o[0] * chain.indent.value;
    const cy = ey - o[1] * chain.indent.value;
    const t = tangent[s];
    const tick = px(3.5);
    const text = fmt(chain.indent.value);
    const textWidth = smallFont * (0.6 * text.length + 0.8);
    // Подпись сбоку от линии, со стороны угла: ряд отверстий идёт в
    // другую сторону, и цифра его не закрывает.
    const horizontal = s === "top" || s === "bottom";
    const away = horizontal ? textWidth / 2 + px(7) : smallFont * 0.72 + px(7);
    const tx = (ex + cx) / 2 - t[0] * away;
    const ty = (ey + cy) / 2 - t[1] * away;
    const color = ACCENT;
    return (
      <g pointerEvents="none" className="drill-fade">
        <line
          x1={ex}
          y1={ey}
          x2={cx}
          y2={cy}
          stroke={color}
          strokeWidth={stroke * (indentStrong ? 1.6 : 1)}
          strokeDasharray={`${px(3)} ${px(2)}`}
        />
        {[
          [ex, ey],
          [cx, cy],
        ].map(([x, y], index) => (
          <line
            key={index}
            x1={x - t[0] * tick}
            y1={y - t[1] * tick}
            x2={x + t[0] * tick}
            y2={y + t[1] * tick}
            stroke={color}
            strokeWidth={stroke * 1.4}
          />
        ))}
        <rect
          x={tx - textWidth / 2}
          y={ty - smallFont * 0.72}
          width={textWidth}
          height={smallFont * 1.44}
          rx={smallFont * 0.4}
          fill={indentStrong ? color : "var(--surface-strong, #fff)"}
          stroke={color}
          strokeWidth={stroke}
        />
        <text
          x={tx}
          y={ty}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={smallFont}
          fontWeight={700}
          fill={indentStrong ? "#fff" : color}
        >
          {text}
        </text>
      </g>
    );
  };

  const renderTip = () => {
    if (!hover || dragging) return null;
    const hole = groups.find((group) => group.item.id === hover.id)?.holes[
      hover.index
    ];
    if (!hole) return null;
    const lines = holeTip(hole);
    let hx: number;
    let hy: number;
    if (hole.kind === "face") {
      hx = hole.x;
      hy = flip(hole.y);
    } else {
      [hx, hy] = edgeAt(hole.side, hole.position);
    }
    const w =
      Math.max(...lines.map((line) => line.length)) * smallFont * 0.56 + px(16);
    const h = smallFont * 1.35 * lines.length + px(10);
    // Плашка со стороны середины детали, чтобы не закрывать размеры у
    // края: отверстие в верхней половине — плашка под ним, и наоборот.
    // По горизонтали тоже к середине: размерные цепочки стоят снаружи у края.
    let x =
      hx < length * 0.25
        ? hx + px(10)
        : hx > length * 0.75
          ? hx - w - px(10)
          : hx - w / 2;
    let y = hy < width / 2 ? hy + px(14) : hy - h - px(14);
    y = Math.min(width + pad - h, Math.max(-pad, y));
    x = Math.min(length + pad - w - px(2), Math.max(-pad + px(2), x));
    return (
      <g pointerEvents="none" className="drill-pop">
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          rx={px(7)}
          fill={INK}
          opacity={0.94}
        />
        {lines.map((line, index) => (
          <text
            key={index}
            x={x + px(8)}
            y={y + px(5) + smallFont * 1.35 * (index + 0.5)}
            dominantBaseline="central"
            fontSize={smallFont}
            fontWeight={index === 0 ? 700 : 400}
            fill="#fff"
          >
            {line}
          </text>
        ))}
      </g>
    );
  };

  return (
    <svg
      ref={svgRef}
      viewBox={view}
      className={className}
      role="img"
      aria-label={`Деталь ${length} × ${width} мм`}
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerLeave={(event) => {
        if (!drag.current && event.pointerType === "mouse") setHover(null);
      }}
      data-dragging={dragging ? "" : undefined}
      style={{ fontFamily: "inherit" }}
    >
      <path
        d={outlinePath(length, width, milling)}
        onPointerDown={() => setHover(null)}
        fill="#f3ece1"
        stroke={LINE}
        strokeWidth={stroke}
      />
      {/* Кромка: пунктир снаружи края. */}
      {edgedSides.map((edgeSide) => {
        const gap = px(3.5);
        const [x1, y1, x2, y2] =
          edgeSide === "top"
            ? [0, -gap, length, -gap]
            : edgeSide === "bottom"
              ? [0, width + gap, length, width + gap]
              : edgeSide === "left"
                ? [-gap, 0, -gap, width]
                : [length + gap, 0, length + gap, width];
        return (
          <line
            key={`edge-${edgeSide}`}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="#9a7b4f"
            strokeWidth={px(2)}
            strokeDasharray={`${px(4)} ${px(2.5)}`}
            pointerEvents="none"
          />
        );
      })}
      {/* Начало координат: левый нижний угол, x вправо, y вверх. */}
      <g pointerEvents="none" opacity={0.7}>
        <circle cx={0} cy={width} r={px(3)} fill={INK} />
        <text x={px(6)} y={width - px(6)} fontSize={smallFont * 0.9} fill={INK}>
          0
        </text>
        {/* Оси: X вдоль длины, Y вдоль ширины — как в таблице координат. */}
        <path
          d={`M${px(14)} ${width - px(14)} h${px(22)} m${-px(5)} ${-px(3)} l${px(5)} ${px(3)} l${-px(5)} ${px(3)}`}
          fill="none"
          stroke={INK}
          strokeWidth={px(1.2)}
        />
        <text
          x={px(40)}
          y={width - px(11)}
          fontSize={smallFont * 0.8}
          fill={INK}
        >
          X
        </text>
        <path
          d={`M${px(14)} ${width - px(14)} v${-px(22)} m${-px(3)} ${px(5)} l${px(3)} ${-px(5)} l${px(3)} ${px(5)}`}
          fill="none"
          stroke={INK}
          strokeWidth={px(1.2)}
        />
        <text
          x={px(10)}
          y={width - px(40)}
          fontSize={smallFont * 0.8}
          fill={INK}
        >
          Y
        </text>
      </g>
      {grain ? (
        <g pointerEvents="none" opacity={0.55}>
          <line
            x1={length * 0.1}
            y1={width * 0.5}
            x2={length * 0.3}
            y2={width * 0.5}
            stroke={INK}
            strokeWidth={stroke}
            markerEnd="url(#drill-grain-arrow)"
          />
          <text
            x={length * 0.1}
            y={width * 0.5 - px(5)}
            fontSize={smallFont * 0.9}
            fill={INK}
          >
            текстура
          </text>
          <defs>
            <marker
              id="drill-grain-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path d="M0 0L10 5L0 10z" fill={INK} />
            </marker>
          </defs>
        </g>
      ) : null}
      {(milling?.grooves ?? []).map((groove, index) => {
        const rect = grooveRect(groove, length, width);
        return (
          <rect
            key={`groove-${index}`}
            x={rect.x}
            y={flip(rect.y + rect.h)}
            width={rect.w}
            height={rect.h}
            fill="rgba(37,43,41,0.28)"
            stroke={INK}
            strokeWidth={stroke / 2}
            strokeDasharray={`${stroke * 3} ${stroke * 2}`}
          />
        );
      })}
      {(milling?.slots ?? []).map((slot, index) => {
        const rect = slotRect(slot);
        const radius = Math.min(rect.w, rect.h) / 2;
        return (
          <rect
            key={`slot-${index}`}
            x={rect.x}
            y={flip(rect.y + rect.h)}
            width={rect.w}
            height={rect.h}
            rx={radius}
            ry={radius}
            fill={slot.depth > 0 ? "rgba(37,43,41,0.28)" : INK}
            stroke={INK}
            strokeWidth={stroke / 2}
          />
        );
      })}
      {SIDES.filter((item) => (milling?.bevels[item] ?? 0) > 0).map((item) => {
        const band = px(5);
        const [ax, ay] = edgeAt(item, 0);
        const [bx, by] = edgeAt(item, sideLength(item, length, width));
        const o = outward[item];
        const [mx, my] = edgeAt(item, sideLength(item, length, width) / 2);
        const tx = mx - o[0] * px(14);
        const ty = my - o[1] * px(14);
        return (
          <g key={`bevel-${item}`}>
            <polygon
              points={`${ax},${ay} ${bx},${by} ${bx - o[0] * band},${by - o[1] * band} ${ax - o[0] * band},${ay - o[1] * band}`}
              fill="rgba(37,43,41,0.18)"
            />
            <text
              x={tx}
              y={ty}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={smallFont}
              fill={INK}
              transform={textRotate(item, tx, ty)}
            >
              {`скос ${String(milling?.bevels[item]).replace(".", ",")}°`}
            </text>
          </g>
        );
      })}

      {/* Края: выбранный — толстой линией, по нажатию край выбирается. */}
      {SIDES.map((item) => {
        const [ax, ay] = edgeAt(item, 0);
        const [bx, by] = edgeAt(item, sideLength(item, length, width));
        const active = item === side;
        return (
          <g key={item}>
            <line
              x1={ax}
              y1={ay}
              x2={bx}
              y2={by}
              stroke={active ? ACCENT : LINE}
              strokeWidth={active ? px(3.5) : stroke}
              strokeLinecap="round"
              className="transition-[stroke,stroke-width] duration-200"
            />
            <line
              x1={ax}
              y1={ay}
              x2={bx}
              y2={by}
              stroke="transparent"
              strokeWidth={px(22)}
              className="cursor-pointer"
              onClick={() => onSide(item)}
            >
              <title>{`Выбрать край: ${edgeName(item, role, SIDE_LABELS)}`}</title>
            </line>
          </g>
        );
      })}

      {/* Подписи краёв: роль края («перед», «к дну») и размер. */}
      {SIDES.map((item) => {
        const text = sideTitle(item);
        if (!text) return null;
        const [tx, ty] = at(
          item,
          sideLength(item, length, width) / 2,
          titleDistance,
        );
        const strong = Boolean(role && PART_ROLE_EDGES[role][item]);
        return (
          <text
            key={`title-${item}`}
            x={tx}
            y={ty}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={font}
            fontWeight={strong ? 700 : 500}
            fill={strong ? ACCENT : MUTED}
            transform={textRotate(item, tx, ty)}
            pointerEvents="none"
          >
            {text}
          </text>
        );
      })}

      {/* Отверстия: у каждой фурнитуры свой цвет, выбранная — акцентом. */}
      {groups.map((group) => {
        const isSelected = group.item.id === selectedId;
        const dim = selectedId !== null && !isSelected;
        const color = isSelected ? ACCENT : group.color;
        return (
          <g
            key={group.item.id}
            opacity={dim ? 0.5 : 1}
            className="transition-opacity duration-200"
          >
            {group.holes.map((hole, index) => {
              if (hole.kind === "face") {
                const r = Math.max(hole.diameter / 2, px(2.6));
                return (
                  <circle
                    key={index}
                    cx={0}
                    cy={0}
                    r={r}
                    style={{
                      transform: `translate(${hole.x}px, ${flip(hole.y)}px)`,
                      transition: dragging
                        ? "none"
                        : "transform 180ms ease-out",
                    }}
                    fill={
                      hole.back
                        ? "none"
                        : hole.depth >= thickness - 0.05
                          ? isSelected
                            ? "rgba(196,83,43,0.75)"
                            : `${group.color}b0`
                          : isSelected
                            ? "rgba(196,83,43,0.2)"
                            : `${group.color}24`
                    }
                    stroke={color}
                    strokeWidth={isSelected ? stroke * 1.6 : stroke * 1.2}
                    strokeDasharray={
                      hole.back ? `${px(2)} ${px(1.5)}` : undefined
                    }
                  />
                );
              }
              // Отверстие в торец: канал внутрь детали на глубину.
              const horizontal = hole.side === "top" || hole.side === "bottom";
              const half = hole.diameter / 2;
              const rect = horizontal
                ? {
                    x: hole.position - half,
                    y: hole.side === "top" ? 0 : width - hole.depth,
                    w: hole.diameter,
                    h: hole.depth,
                  }
                : {
                    x: hole.side === "left" ? 0 : length - hole.depth,
                    y: flip(hole.position) - half,
                    w: hole.depth,
                    h: hole.diameter,
                  };
              return (
                <rect
                  key={index}
                  x={rect.x}
                  y={rect.y}
                  width={rect.w}
                  height={rect.h}
                  fill={isSelected ? "rgba(196,83,43,0.1)" : `${group.color}1a`}
                  stroke={color}
                  strokeWidth={stroke}
                  strokeDasharray={`${px(3)} ${px(2)}`}
                />
              );
            })}
          </g>
        );
      })}

      {/* Не помещаются на детали: красный пунктир, чтобы ошибку было видно
          на чертеже, а не только по цене. */}
      {groups.map((group) =>
        (group.outside ?? []).map((hole, index) => {
          const [cx, cy] =
            hole.kind === "face"
              ? [hole.x, flip(hole.y)]
              : edgeAt(hole.side, hole.position);
          const r =
            hole.kind === "face"
              ? Math.max(hole.diameter / 2, px(8))
              : Math.max(hole.diameter / 2, px(8));
          return (
            <g
              key={`${group.item.id}-out-${index}`}
              pointerEvents="none"
              className="drill-pop"
            >
              <circle
                cx={cx}
                cy={cy}
                r={r}
                fill="rgba(180,35,24,0.12)"
                stroke={ERROR}
                strokeWidth={stroke * 1.4}
                strokeDasharray={`${px(3)} ${px(2)}`}
              />
              <line
                x1={cx - r * 0.6}
                y1={cy - r * 0.6}
                x2={cx + r * 0.6}
                y2={cy + r * 0.6}
                stroke={ERROR}
                strokeWidth={stroke * 1.4}
              />
              <line
                x1={cx - r * 0.6}
                y1={cy + r * 0.6}
                x2={cx + r * 0.6}
                y2={cy - r * 0.6}
                stroke={ERROR}
                strokeWidth={stroke * 1.4}
              />
            </g>
          );
        }),
      )}

      {renderChain()}
      {renderIndent()}

      {/* Зоны нажатия поверх всего: крупнее отверстия, под палец. */}
      {groups.map((group) =>
        group.holes.map((hole, index) => {
          const [hx, hy] =
            hole.kind === "face"
              ? [hole.x, flip(hole.y)]
              : edgeAt(hole.side, hole.position);
          const movable = group.item.kind !== "bazis";
          return (
            <circle
              key={`hit-${group.item.id}-${index}`}
              cx={hx}
              cy={hy}
              r={Math.max(px(11), hole.kind === "face" ? hole.diameter / 2 : 0)}
              fill="transparent"
              data-hit=""
              className={
                movable
                  ? "cursor-grab active:cursor-grabbing"
                  : "cursor-pointer"
              }
              style={{ touchAction: "none" }}
              onPointerDown={(event) => startDrag(event, group, hole)}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse" && !drag.current) {
                  setHover({ id: group.item.id, index });
                }
              }}
            />
          );
        }),
      )}

      {flash
        ? groups
            .filter((group) => group.item.id === flash.id)
            .flatMap((group) => [...group.holes, ...(group.outside ?? [])])
            .map((hole, index) => {
              const [hx, hy] =
                hole.kind === "face"
                  ? [hole.x, flip(hole.y)]
                  : edgeAt(hole.side, hole.position);
              return (
                <circle
                  key={`flash-${flash.key}-${index}`}
                  cx={hx}
                  cy={hy}
                  r={Math.max(hole.diameter / 2, px(10))}
                  fill="none"
                  stroke={ERROR}
                  strokeWidth={px(2.5)}
                  pointerEvents="none"
                  className="drill-flash"
                  style={{ transformOrigin: `${hx}px ${hy}px` }}
                />
              );
            })
        : null}
      {dragHint &&
      !dragging &&
      !hover &&
      selected &&
      selected.item.kind !== "bazis"
        ? (() => {
            const hole = selected.holes[0];
            if (!hole) return null;
            const [hx, hy] =
              hole.kind === "face"
                ? [hole.x, flip(hole.y)]
                : edgeAt(hole.side, hole.position);
            const lx = Math.min(length + pad - px(60), hx + px(14));
            const ly = hy < width / 2 ? hy + px(26) : hy - px(18);
            return (
              <g pointerEvents="none">
                <circle
                  cx={hx}
                  cy={hy}
                  r={px(9)}
                  fill="none"
                  stroke={ACCENT}
                  strokeWidth={px(2)}
                  className="drill-pulse"
                  style={{ transformOrigin: `${hx}px ${hy}px` }}
                />
                <g className="drill-fade">
                  <rect
                    x={lx}
                    y={ly - smallFont * 0.8}
                    width={smallFont * 5.6}
                    height={smallFont * 1.6}
                    rx={smallFont * 0.8}
                    fill={ACCENT}
                  />
                  <text
                    x={lx + smallFont * 2.8}
                    y={ly}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={smallFont}
                    fontWeight={700}
                    fill="#fff"
                  >
                    потяните
                  </text>
                </g>
              </g>
            );
          })()
        : null}
      {renderTip()}
    </svg>
  );
}
