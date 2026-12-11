"use client";

import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Maximize2, Play, X } from "lucide-react";

import { defaultDecor, type BoardDecor, type BoardSide } from "./sheet-board";
import s from "./cut-map-view.module.css";

// Карта раскроя одного листа для клиента: лист в декоре материала, на
// каждой детали номер из таблицы и размер, кромка — оранжевой полосой по
// стороне, остаток заштрихован и подписан. По нажатию на деталь видно все
// такие же детали и что с ними делают. На узком экране лист встаёт
// вертикально, чтобы размеры читались без увеличения.

export type MapRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type CutMapViewPiece = MapRect & {
  id: string;
  // Строка таблицы деталей: одинаковые детали выделяются вместе.
  rowId: string;
  // Номер строки в таблице; у мебели из конструктора номера нет.
  number: number | null;
  title: string;
  // Кромка «как в таблице»: стороны детали до поворота раскроем.
  edges: BoardSide[];
  rotated: boolean;
  color: string;
  // Мебель из конструктора: на карте без названия и размеров.
  locked?: boolean;
};

export type CutMapViewCut = MapRect & { id: string };

type CutMapViewProps = {
  index: number;
  sheetCount: number;
  sheetWidth: number;
  sheetHeight: number;
  workingArea: MapRect;
  pieces: CutMapViewPiece[];
  cuts: CutMapViewCut[];
  decor?: BoardDecor;
  cutCount: number;
  cutLengthMeters: number;
  fillPercent: number;
  // Свободные куски листа после раскроя, крупные первыми.
  offcuts: Array<MapRect & { id: string }>;
};

const EDGE_BAND = "#e2551f";
const NARROW = 560;

// Поворот листа на 90° по часовой: длина листа идёт сверху вниз.
const turnSide: Record<BoardSide, BoardSide> = {
  top: "right",
  right: "bottom",
  bottom: "left",
  left: "top",
};

function turnRect<T extends MapRect>(rect: T, sheetHeight: number): T {
  return {
    ...rect,
    x: sheetHeight - rect.y - rect.height,
    y: rect.x,
    width: rect.height,
    height: rect.width,
  };
}

// Размер блока на экране. Узел хранится в состоянии: лист «на весь
// экран» появляется позже остальной карточки.
function useBox<T extends HTMLElement>() {
  const [node, setNode] = useState<T | null>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (!node) return;

    const observer = new ResizeObserver(([entry]) => {
      setBox({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      });
    });

    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);

  return [setNode, box] as const;
}

// Подпись детали по месту: крупно размер, если влезает — название.
// На узкой высокой детали подпись идёт вдоль неё.
function fitLabel(text: string, width: number, height: number) {
  const fit = (main: number, cross: number) =>
    Math.min(14, (main - 10) / (text.length * 0.58), (cross - 6) / 1.25);
  const flat = fit(width, height);
  const turned = fit(height, width);
  const turn = turned > flat + 0.5;
  const size = turn ? turned : flat;

  if (size < 8) return null;

  const main = turn ? height : width;
  const cross = turn ? width : height;

  return {
    turn,
    size: Math.round(size * 2) / 2,
    withName: cross >= size * 1.25 + 26 && main >= 64,
  };
}

// Деловой остаток: из куска уже 100 мм детали не выйдет.
function isUseful(rect: MapRect) {
  return Math.min(rect.width, rect.height) >= 100;
}

// Кромка словами: сколько сторон по длине детали и сколько по ширине.
function edgeText(edges: BoardSide[]) {
  const along = edges.filter((side) => side === "top" || side === "bottom");
  const across = edges.length - along.length;

  if (edges.length === 0) return "без кромки";
  if (along.length === 2 && across === 2) return "кромка кругом";

  return `кромка: ${[
    along.length > 0 ? `${along.length} по длине` : "",
    across > 0 ? `${across} по ширине` : "",
  ]
    .filter(Boolean)
    .join(", ")}`;
}

function plural(count: number, one: string, few: string, many: string) {
  const mod10 = count % 10;
  const mod100 = count % 100;

  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

type BoardProps = {
  sheetWidth: number;
  sheetHeight: number;
  workingArea: MapRect;
  pieces: CutMapViewPiece[];
  cuts: CutMapViewCut[];
  decor: BoardDecor;
  offcuts: Array<MapRect & { id: string }>;
  vertical: boolean;
  selectedRow: string | null;
  onSelect: (rowId: string | null) => void;
  // Номер показа «как пойдёт пила»: меняется — анимация идёт заново.
  play: number;
  stepMs: number;
  counter: ReactNode;
  // Размер листа на экране задан снаружи (показ на весь экран).
  fixedWidth?: number;
};

function Board({
  sheetWidth,
  sheetHeight,
  workingArea,
  pieces,
  cuts,
  decor,
  offcuts,
  vertical,
  selectedRow,
  onSelect,
  play,
  stepMs,
  counter,
  fixedWidth,
}: BoardProps) {
  const [ref, box] = useBox<HTMLDivElement>();
  const viewWidth = vertical ? sheetHeight : sheetWidth;
  const viewHeight = vertical ? sheetWidth : sheetHeight;
  const place = <T extends MapRect>(rect: T) =>
    vertical ? turnRect(rect, sheetHeight) : rect;
  // До первого замера считаем лист шириной с колонку калькулятора.
  const pxPerMm = (box.width || fixedWidth || 720) / viewWidth;
  const pct = (value: number, total: number) => `${(value / total) * 100}%`;
  const position = (rect: MapRect): CSSProperties => ({
    left: pct(rect.x, viewWidth),
    top: pct(rect.y, viewHeight),
    width: pct(rect.width, viewWidth),
    height: pct(rect.height, viewHeight),
  });
  const trim = place(workingArea);

  return (
    <div
      className={s.frame}
      style={fixedWidth ? { width: fixedWidth + 22 } : undefined}
    >
      <div className={s.rulerTop} aria-hidden>
        <span>{viewWidth} мм</span>
      </div>
      <div className={s.rulerLeft} aria-hidden>
        <span>{viewHeight} мм</span>
      </div>
      <div
        ref={ref}
        key={play}
        className={[s.board, play > 0 ? s.playing : ""].join(" ")}
        data-vertical={vertical ? "" : undefined}
        style={
          {
            "--decor": decor.base,
            "--decor-edge": decor.edge,
            "--decor-ink": decor.ink,
            "--edge-band": EDGE_BAND,
            "--step": `${stepMs}ms`,
            "--cuts": cuts.length,
            aspectRatio: `${viewWidth} / ${viewHeight}`,
          } as CSSProperties
        }
        onClick={(event) => {
          if (event.target === event.currentTarget) onSelect(null);
        }}
      >
        <span className={s.trim} style={position(trim)} />
        {offcuts.filter(isUseful).map((offcut) => {
          const rect = place(offcut);
          const width = rect.width * pxPerMm;
          const height = rect.height * pxPerMm;
          const text = `${Math.floor(rect.width)} × ${Math.floor(rect.height)}`;
          const long = `Остаток ${text}`;
          const turn = width < long.length * 6.6 + 24 && height > width;
          const main = turn ? height : width;
          const cross = turn ? width : height;

          if (cross < 24 || main < text.length * 6.6 + 24) return null;

          return (
            <span
              key={offcut.id}
              className={s.offcut}
              style={position(rect)}
              data-turn={turn ? "" : undefined}
            >
              <span>{main >= long.length * 6.6 + 24 ? long : text}</span>
            </span>
          );
        })}

        {pieces.map((piece, order) => {
          const rect = place(piece);
          const width = rect.width * pxPerMm;
          const height = rect.height * pxPerMm;
          // Стороны кромки: сначала поворот детали раскроем, потом листа.
          const sides = new Set(
            piece.edges
              .map((side) => (piece.rotated ? turnSide[side] : side))
              .map((side) => (vertical ? turnSide[side] : side)),
          );
          const band = Math.min(4, Math.max(2, Math.min(width, height) / 9));
          // Размер читается как на экране: сначала сторона по горизонтали.
          const text = `${Math.round(rect.width)} × ${Math.round(rect.height)}`;
          const label = piece.locked ? null : fitLabel(text, width, height);
          const badge =
            piece.number !== null &&
            (label
              ? Math.min(width, height) >= 46 && width >= 70
              : width >= 22 && height >= 22);
          const on = selectedRow === piece.rowId;

          return (
            <button
              key={piece.id}
              type="button"
              className={s.piece}
              data-on={on ? "" : undefined}
              data-dim={selectedRow !== null && !on ? "" : undefined}
              data-locked={piece.locked ? "" : undefined}
              aria-pressed={on}
              aria-label={
                piece.locked
                  ? "Деталь мебели из конструктора"
                  : `${piece.title}, ${text} мм, ${edgeText(piece.edges)}`
              }
              style={
                {
                  ...position(rect),
                  "--mark": piece.color,
                  "--i": order,
                  borderTopWidth: sides.has("top") ? band : 0,
                  borderRightWidth: sides.has("right") ? band : 0,
                  borderBottomWidth: sides.has("bottom") ? band : 0,
                  borderLeftWidth: sides.has("left") ? band : 0,
                } as CSSProperties
              }
              onClick={() => {
                if (!piece.locked) onSelect(on ? null : piece.rowId);
              }}
            >
              {badge ? (
                <span className={s.badge} data-center={label ? undefined : ""}>
                  {piece.number}
                </span>
              ) : null}
              {label ? (
                <span
                  className={s.label}
                  data-turn={label.turn ? "" : undefined}
                >
                  {label.withName ? (
                    <span className={s.name}>{piece.title}</span>
                  ) : null}
                  <span className={s.size} style={{ fontSize: label.size }}>
                    {text}
                  </span>
                </span>
              ) : null}
            </button>
          );
        })}

        {cuts.map((cut, order) => {
          const rect = place(cut);

          return (
            <span
              key={cut.id}
              className={s.kerf}
              data-dir={rect.width >= rect.height ? "h" : "v"}
              style={{ ...position(rect), "--i": order } as CSSProperties}
            />
          );
        })}
        {counter}
      </div>
    </div>
  );
}

export function CutMapView({
  index,
  sheetCount,
  sheetWidth,
  sheetHeight,
  workingArea,
  pieces,
  cuts,
  decor = defaultDecor,
  cutCount,
  cutLengthMeters,
  fillPercent,
  offcuts,
}: CutMapViewProps) {
  const [cardRef, card] = useBox<HTMLElement>();
  const [stageRef, stage] = useBox<HTMLDivElement>();
  const [selectedRow, setSelectedRow] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [play, setPlay] = useState(0);
  const [cutNow, setCutNow] = useState<number | null>(null);
  // Весь показ укладываем примерно в шесть секунд, сколько бы резов ни было.
  const stepMs = Math.round(
    Math.min(420, Math.max(90, 6000 / Math.max(cuts.length, 1))),
  );

  useEffect(() => {
    if (play === 0) return;

    const started = performance.now();
    const timer = window.setInterval(() => {
      const done = Math.floor((performance.now() - started) / stepMs) + 1;

      if (done > cuts.length) {
        setCutNow(null);
        window.clearInterval(timer);
      } else {
        setCutNow(done);
      }
    }, 60);

    return () => window.clearInterval(timer);
  }, [play, stepMs, cuts.length]);

  useEffect(() => {
    if (!expanded) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    const overflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [expanded]);

  // Детали листа по строкам таблицы: подписи под картой.
  const rows = useMemo(() => {
    const byRow = new Map<
      string,
      { piece: CutMapViewPiece; count: number; rotated: number }
    >();

    for (const piece of pieces) {
      if (piece.locked) continue;

      const entry = byRow.get(piece.rowId);

      if (entry) {
        entry.count += 1;
        entry.rotated += piece.rotated ? 1 : 0;
      } else {
        byRow.set(piece.rowId, {
          piece,
          count: 1,
          rotated: piece.rotated ? 1 : 0,
        });
      }
    }

    return [...byRow.values()].sort(
      (left, right) => (left.piece.number ?? 0) - (right.piece.number ?? 0),
    );
  }, [pieces]);
  const usefulRest = offcuts.find(isUseful) ?? null;
  const lockedCount = pieces.filter((piece) => piece.locked).length;
  const selected = rows.find((row) => row.piece.rowId === selectedRow) ?? null;
  const hasEdges = pieces.some((piece) => piece.edges.length > 0);
  const vertical = card.width > 0 && card.width < NARROW;
  const board = {
    sheetWidth,
    sheetHeight,
    workingArea,
    pieces,
    cuts,
    decor,
    offcuts,
    selectedRow: selected ? selectedRow : null,
    onSelect: setSelectedRow,
    play,
    stepMs,
    counter:
      cutNow !== null ? (
        <span className={s.counter} aria-live="off">
          Рез {cutNow} из {cuts.length}
        </span>
      ) : null,
  };
  // На весь экран лист встаёт так, как выше получается крупнее.
  const fit = (turn: boolean) => {
    const ratio = turn ? sheetHeight / sheetWidth : sheetWidth / sheetHeight;
    const width = Math.max(
      0,
      Math.min(stage.width - 22, (stage.height - 22) * ratio),
    );

    return { turn, width: Math.floor(width), area: (width * width) / ratio };
  };
  const full = [fit(false), fit(true)].sort(
    (left, right) => right.area - left.area,
  )[0];

  const info = (
    <div className={s.info} aria-live="polite">
      {selected ? (
        <>
          <span
            className={s.badge}
            style={{ "--mark": selected.piece.color } as CSSProperties}
          >
            {selected.piece.number}
          </span>
          <strong>{selected.piece.title}</strong>
          <span className={s.infoSize}>
            {Math.round(Math.max(selected.piece.width, selected.piece.height))}{" "}
            ×{" "}
            {Math.round(Math.min(selected.piece.width, selected.piece.height))}{" "}
            мм
          </span>
          <span>
            на этом листе {selected.count} шт. ·{" "}
            {edgeText(selected.piece.edges)}
            {selected.rotated > 0
              ? selected.rotated === selected.count
                ? " · повёрнута на листе"
                : ` · ${selected.rotated} шт. повёрнуты`
              : ""}
          </span>
        </>
      ) : (
        <span>Нажмите на деталь — покажем все такие же, размер и кромку.</span>
      )}
    </div>
  );

  const legend = (
    <div className={s.legend}>
      {rows.map((row) => (
        <button
          key={row.piece.rowId}
          type="button"
          className={s.chip}
          aria-pressed={selectedRow === row.piece.rowId}
          onClick={() =>
            setSelectedRow(
              selectedRow === row.piece.rowId ? null : row.piece.rowId,
            )
          }
        >
          <span
            className={s.badge}
            style={{ "--mark": row.piece.color } as CSSProperties}
          >
            {row.piece.number}
          </span>
          <span className={s.chipName}>{row.piece.title}</span>
          <span className={s.chipCount}>
            {Math.round(Math.max(row.piece.width, row.piece.height))} ×{" "}
            {Math.round(Math.min(row.piece.width, row.piece.height))} ·{" "}
            {row.count} шт.
          </span>
        </button>
      ))}
      {lockedCount > 0 ? (
        <span className={s.key}>
          Мебель из конструктора: {lockedCount}{" "}
          {plural(lockedCount, "деталь", "детали", "деталей")}
        </span>
      ) : null}
      {hasEdges ? (
        <span
          className={s.key}
          style={{ "--edge-band": EDGE_BAND } as CSSProperties}
        >
          <span className={s.keyBand} /> кромка
        </span>
      ) : null}
      <span
        className={s.key}
        style={{ "--decor": decor.base } as CSSProperties}
      >
        <span className={s.keyRest} /> остаток
      </span>
    </div>
  );

  const title = sheetCount > 1 ? `Лист ${index} из ${sheetCount}` : "Ваш лист";

  return (
    <figure ref={cardRef} className={s.card}>
      <figcaption className={s.head}>
        <div>
          <p className={s.title}>{title}</p>
          <p className={s.sub}>
            {pieces.length}{" "}
            {plural(pieces.length, "деталь", "детали", "деталей")} · занято{" "}
            {fillPercent.toFixed(0)}% листа
          </p>
        </div>
        <div className={s.tools}>
          {cuts.length > 0 ? (
            <button
              type="button"
              className={s.tool}
              onClick={() => {
                setSelectedRow(null);
                setPlay((current) => current + 1);
              }}
            >
              <Play aria-hidden />
              Как пойдёт пила
            </button>
          ) : null}
          <button
            type="button"
            className={s.tool}
            aria-label="Показать лист на весь экран"
            onClick={() => setExpanded(true)}
          >
            <Maximize2 aria-hidden />
            <span className="hidden sm:inline">На весь экран</span>
          </button>
        </div>
      </figcaption>

      {expanded ? null : <Board {...board} vertical={vertical} />}
      {info}
      {legend}

      <p className={s.stats}>
        <span>
          <b>{cutCount}</b> {plural(cutCount, "рез", "реза", "резов")}
        </span>
        <span>
          <b>{cutLengthMeters.toFixed(1)} м</b> длина реза
        </span>
        {usefulRest ? (
          <span>
            остаток до{" "}
            <b>
              {Math.floor(usefulRest.width)} × {Math.floor(usefulRest.height)}{" "}
              мм
            </b>
          </span>
        ) : (
          <span>делового остатка нет</span>
        )}
      </p>

      {expanded
        ? createPortal(
            <div
              className={s.overlay}
              role="dialog"
              aria-modal="true"
              aria-label={`${title}, карта раскроя`}
            >
              <div className={s.head}>
                <div>
                  <p className={s.title}>{title}</p>
                  <p className={s.sub}>
                    {sheetWidth} × {sheetHeight} мм
                  </p>
                </div>
                <div className={s.tools}>
                  {cuts.length > 0 ? (
                    <button
                      type="button"
                      className={s.tool}
                      onClick={() => {
                        setSelectedRow(null);
                        setPlay((current) => current + 1);
                      }}
                    >
                      <Play aria-hidden />
                      Как пойдёт пила
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={s.tool}
                    autoFocus
                    onClick={() => setExpanded(false)}
                  >
                    <X aria-hidden />
                    Закрыть
                  </button>
                </div>
              </div>
              <div ref={stageRef} className={s.overlayStage}>
                {full.width > 0 ? (
                  <Board
                    {...board}
                    vertical={full.turn}
                    fixedWidth={full.width}
                  />
                ) : null}
              </div>
              {info}
            </div>,
            document.body,
          )
        : null}
    </figure>
  );
}
