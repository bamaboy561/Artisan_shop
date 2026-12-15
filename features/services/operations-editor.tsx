"use client";

import { useEffect, useRef, useState } from "react";
import {
  Circle,
  Copy,
  Crosshair,
  Minus,
  Pentagon,
  Trash2,
  X,
} from "lucide-react";
import { hardwareHoles } from "./drilling-hardware";
import {
  grooveRect,
  slotRect,
  outlinePath,
  operationErrors,
} from "./part-milling";
import {
  mm,
  isBore,
  opNames,
  operationText,
  toolPath,
  type Operation,
  type WorkPart,
  type XY,
} from "./part-operations";

const btn =
  "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-white px-3 text-[13px] font-medium hover:border-[var(--accent)] aria-pressed:border-[var(--accent)] aria-pressed:bg-orange-50 aria-pressed:text-[#a13a15] disabled:opacity-45";
const input =
  "h-10 w-full min-w-0 rounded-lg border border-[var(--line)] bg-white px-2 text-[15px] tabular-nums focus:outline-[var(--accent)]";
const types = ["hole", "punch", "slot", "oval", "path"] as const;
const icons = {
  hole: Circle,
  punch: Crosshair,
  slot: Minus,
  oval: Circle,
  path: Pentagon,
};
function Num({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="grid min-w-0 gap-1 text-xs text-[var(--muted)]">
      {label}
      <input
        className={input + " text-[var(--foreground)]"}
        inputMode="decimal"
        value={draft ?? (Number.isFinite(value) ? String(value) : "")}
        onFocus={(e) => e.target.select()}
        onBlur={() => setDraft(null)}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          onChange(
            /^-?(?:\d+(?:[.,]\d{0,2})?|[.,]\d{1,2})$/.test(raw)
              ? Number(raw.replace(",", "."))
              : NaN,
          );
        }}
      />
    </label>
  );
}
export function OperationsEditor({
  title,
  length: l,
  width: w,
  thickness: t,
  part,
  initial,
  onClose,
  onApply,
  copies = 1,
  quantity = 1,
}: {
  title: string;
  length: number;
  width: number;
  thickness: number;
  part: WorkPart;
  initial: Operation[];
  copies?: number;
  quantity?: number;
  onClose: () => void;
  onApply: (ops: Operation[], copy: number) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  const [ops, setOps] = useState(initial);
  const [index, select] = useState(0);
  const [copy, setCopy] = useState(0);
  const current = ops[index];
  const add = (o: Operation) => {
    setOps([...ops, o]);
    select(ops.length);
  };
  const update = (o: Operation) =>
    setOps(ops.map((p, i) => (i === index ? o : p)));
  const patch = (p: Partial<Operation>) =>
    update({ ...current, ...p } as Operation);
  const next = (kind: Operation["kind"]) => {
    const x = mm(l / 2),
      y = mm(w / 2),
      d = mm(Math.min(6, l / 12, w / 10)),
      depth = mm(Math.min(5, t / 2)),
      back = current?.back ?? false;
    const pos = { x, y, back, depth, d };
    switch (kind) {
      case "hole":
        return add({ ...pos, kind, d: 5 });
      case "punch":
        return add({ ...pos, kind, depth: Math.min(2, depth), d: 2 });
      case "slot":
        return add({ ...pos, kind, length: mm(l / 2), angle: 0 });
      case "oval": {
        const a = mm(Math.min(l / 2, w));
        return add({
          ...pos,
          kind,
          length: a,
          width: mm(a * 0.6),
          angle: 0,
          d: mm(Math.min(d, a / 5)),
        });
      }
      case "path":
        return add({
          kind,
          d,
          depth,
          back,
          closed: false,
          points: [
            { x: mm(l / 4), y },
            { x: mm(l * 0.75), y },
          ],
        });
    }
  };
  const errors = operationErrors(ops, l, w, t, part);
  const errorIndex = errors.findIndex(Boolean);
  const pad = Math.max(l, w) * 0.045;
  const unit = Math.max(l, w) / 500;
  const base = hardwareHoles(
    part.hardware?.filter((h) => !h.manual),
    l,
    w,
    t,
  );
  const touch = (p: XY) => {
    if (!current) return;
    if (current.kind === "path") {
      if (current.points.length < 256)
        patch({ points: [...current.points, p] });
    } else patch(p);
  };
  const setPoint = (i: number, p: XY) => {
    if (current?.kind === "path")
      patch({ points: current.points.map((old, k) => (i === k ? p : old)) });
  };
  return (
    <dialog
      ref={ref}
      aria-label="Обработка детали"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 m-auto flex h-[min(94dvh,820px)] max-h-none w-[min(96vw,1100px)] max-w-none flex-col overflow-hidden rounded-2xl bg-white text-[var(--foreground)] shadow-2xl backdrop:bg-black/45"
    >
      <header className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold">
            Обработка · {title}
          </h2>
          <p className="text-[13px] text-[var(--muted)]">
            {l} × {w} × {t} мм · {quantity} шт.
          </p>
        </div>
        <button
          type="button"
          aria-label="Закрыть без изменений"
          onClick={onClose}
          className={btn}
        >
          <X size={16} />
        </button>
      </header>
      <div className="grid min-h-0 flex-1 grid-rows-[minmax(145px,34%)_1fr] md:grid-cols-[1fr_370px] md:grid-rows-1">
        <div className="flex min-h-0 min-w-0 flex-col gap-1 bg-[#f6f4ef] p-3 md:p-5">
          <div className="flex justify-between text-xs">
            <b>Вид на A · мм</b>
            <span className="flex gap-3">
              <b className="text-[#bb4d1c]">● A</b>
              <b className="text-[#086881]">● B</b>
            </span>
          </div>
          <svg
            aria-label="Чертёж обработки"
            className="min-h-0 w-full flex-1 cursor-crosshair"
            viewBox={[-pad, -pad, l + pad * 2, w + pad * 2].join(" ")}
            onClick={(e) => {
              const matrix = e.currentTarget.getScreenCTM();
              if (!matrix) return;
              const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
                matrix.inverse(),
              );
              if (p.x >= 0 && p.x <= l && p.y >= 0 && p.y <= w)
                touch({ x: mm(p.x), y: mm(w - p.y) });
            }}
          >
            <path
              d={outlinePath(l, w, part.milling)}
              fill="#fffefa"
              stroke="#74604b"
              strokeWidth={unit}
            />
            <g transform={`translate(0 ${w}) scale(1 -1)`}>
              {base.map(
                (h, i) =>
                  h.kind === "face" && (
                    <circle
                      key={i}
                      cx={h.x}
                      cy={h.y}
                      r={h.diameter / 2}
                      stroke="#857d72"
                      strokeWidth={unit}
                      fill="#d4cfc6"
                    />
                  ),
              )}
              {part.milling?.grooves?.map((g, i) => {
                const r = grooveRect(g, l, w);
                return (
                  <rect
                    key={i}
                    x={r.x}
                    y={r.y}
                    width={r.w}
                    height={r.h}
                    fill="#dad3c6"
                  />
                );
              })}
              {part.milling?.slots?.map((s, i) => {
                const r = slotRect(s);
                return (
                  <rect
                    key={i}
                    x={r.x}
                    y={r.y}
                    width={r.w}
                    height={r.h}
                    rx={s.width / 2}
                    fill="#dad3c6"
                  />
                );
              })}
              {ops.map((o, i) => {
                if (errors[i] && JSON.stringify(o).includes("null"))
                  return null;
                const color = errors[i]
                  ? "#b91c1c"
                  : o.back
                    ? "#086881"
                    : "#bb4d1c";
                const pts = isBore(o) ? [o] : toolPath(o);
                const p = pts[0];
                if (!p) return null;
                const r = Math.max(0, o.d / 2);
                return (
                  <g
                    key={i}
                    onClick={(e) => {
                      if (i !== index) {
                        e.stopPropagation();
                        select(i);
                      }
                    }}
                  >
                    {isBore(o) ? (
                      <circle
                        cx={o.x}
                        cy={o.y}
                        r={r}
                        fill={o.depth ? "white" : color}
                        stroke={color}
                        strokeWidth={unit}
                      />
                    ) : (
                      <polyline
                        fill="none"
                        stroke={color}
                        strokeWidth={r * 2}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        points={pts.map((p) => p.x + "," + p.y).join(" ")}
                        opacity={o.depth ? 0.65 : 1}
                      />
                    )}
                    {o.kind === "path" &&
                      o.points.map((p, k) => (
                        <circle
                          key={k}
                          cx={p.x}
                          cy={p.y}
                          r={3 * unit}
                          fill={color}
                        />
                      ))}
                    {i === index && (
                      <path
                        d={`M0 ${p.y} H${p.x} V0`}
                        stroke={color}
                        strokeWidth={unit}
                        strokeDasharray={unit * 4}
                        fill="none"
                      />
                    )}
                    <g
                      transform={`translate(${p.x} ${p.y + r + unit * 10}) scale(1 -1)`}
                    >
                      <circle
                        r={unit * 8}
                        fill={i === index ? color : "#514c45"}
                      />
                      <text
                        textAnchor="middle"
                        y={4 * unit}
                        fontSize={unit * 11}
                        fill="white"
                      >
                        {i + 1}
                      </text>
                    </g>
                  </g>
                );
              })}
            </g>
            <g fontSize={unit * 12} textAnchor="middle" fill="#544b42">
              <text x={l / 2} y={w + pad * 0.78}>
                {l}
              </text>
              <text
                transform={`translate(${-pad * 0.35} ${w / 2}) rotate(-90)`}
              >
                {w}
              </text>
              <text x="0" y={w + pad * 0.78}>
                0
              </text>
            </g>
          </svg>
          <p className="text-xs text-[var(--muted)]">
            X вправо, Y вверх от левого нижнего угла A.{" "}
            {current?.kind === "path"
              ? "Клик добавляет точку."
              : current
                ? "Клик переносит центр."
                : "Выберите операцию."}
          </p>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain p-4">
          <p className="mb-2 text-[13px] font-semibold">Добавить операцию</p>
          <div className="flex flex-wrap gap-1.5">
            {types.map((kind) => {
              const Icon = icons[kind];
              return (
                <button
                  type="button"
                  key={kind}
                  className={btn}
                  disabled={ops.length >= 200}
                  onClick={() => next(kind)}
                >
                  <Icon size={15} />
                  {opNames[kind]}
                </button>
              );
            })}
          </div>
          {copies > 1 && (
            <label className="mt-3 grid gap-1 text-xs">
              Применить к деталям
              <select
                className={input}
                value={copy}
                onChange={(e) => setCopy(Number(e.target.value))}
              >
                <option value={0}>Все экземпляры · {copies} шт.</option>
                {Array.from({ length: copies }, (_, i) => (
                  <option key={i} value={i + 1}>
                    Только экземпляр №{i + 1}
                  </option>
                ))}
              </select>
            </label>
          )}
          {current ? (
            <div
              key={index}
              className="mt-4 grid gap-3 border-t border-[var(--line)] pt-3"
            >
              <div className="flex items-center gap-1.5">
                <h3 className="mr-auto text-sm font-semibold">
                  {index + 1}. {opNames[current.kind]}
                </h3>
                <button
                  type="button"
                  className={btn}
                  disabled={ops.length >= 200}
                  aria-label="Копировать операцию"
                  onClick={() => add(structuredClone(current))}
                >
                  <Copy size={15} />
                </button>
                <button
                  type="button"
                  className={btn}
                  aria-label="Удалить операцию"
                  onClick={() => {
                    setOps(ops.filter((_, i) => i !== index));
                    select(Math.max(0, index - 1));
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {[false, true].map((back) => (
                  <button
                    key={String(back)}
                    type="button"
                    className={btn}
                    aria-pressed={current.back === back}
                    onClick={() => patch({ back })}
                  >
                    {back ? "B · обратная" : "A · лицевая"}
                  </button>
                ))}
              </div>
              {current.kind === "path" ? (
                <>
                  <p className="text-xs text-[var(--muted)]">
                    Точки задают ось фрезы. На поворотах и концах остаётся
                    радиус инструмента.
                  </p>
                  <div className="grid max-h-52 gap-2 overflow-y-auto">
                    {current.points.map((p, i) => (
                      <div
                        key={i}
                        className="grid grid-cols-[1fr_1fr_auto] items-end gap-2"
                      >
                        <Num
                          label={"X" + (i + 1)}
                          value={p.x}
                          onChange={(x) => setPoint(i, { ...p, x })}
                        />
                        <Num
                          label={"Y" + (i + 1)}
                          value={p.y}
                          onChange={(y) => setPoint(i, { ...p, y })}
                        />
                        <button
                          type="button"
                          className={btn}
                          aria-label={"Удалить точку " + (i + 1)}
                          onClick={() =>
                            patch({
                              points: current.points.filter((_, k) => i !== k),
                            })
                          }
                        >
                          <X size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    className={btn}
                    disabled={current.points.length >= 256}
                    onClick={() => touch({ x: mm(l / 2), y: mm(w / 3) })}
                  >
                    + Точка
                  </button>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={current.closed}
                      onChange={(e) => patch({ closed: e.target.checked })}
                    />
                    Замкнуть контур
                  </label>
                </>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Num
                    label="Центр X"
                    value={current.x}
                    onChange={(x) => patch({ x })}
                  />
                  <Num
                    label="Центр Y"
                    value={current.y}
                    onChange={(y) => patch({ y })}
                  />
                  {(current.kind === "oval" || current.kind === "slot") && (
                    <>
                      <Num
                        label="Длина"
                        value={current.length}
                        onChange={(length) => patch({ length })}
                      />
                      <Num
                        label="Угол, °"
                        value={current.angle}
                        onChange={(angle) => patch({ angle })}
                      />
                    </>
                  )}
                  {current.kind === "oval" && (
                    <Num
                      label="Ширина овала"
                      value={current.width}
                      onChange={(width) => patch({ width })}
                    />
                  )}
                </div>
              )}
              {current.kind === "oval" && (
                <p className="text-xs text-[var(--muted)]">
                  Фреза идёт внутри эллипса по контуру. При глухой обработке
                  середина остаётся.
                </p>
              )}
              {current.kind === "slot" && (
                <p className="text-xs text-[var(--muted)]">
                  Длина включает оба скругления. Угол отсчитывается от X против
                  часовой стрелки.
                </p>
              )}
              {current.kind !== "punch" && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    className={btn}
                    aria-pressed={current.depth !== 0}
                    onClick={() =>
                      patch({ depth: current.depth || mm(Math.min(5, t / 2)) })
                    }
                  >
                    Глухая
                  </button>
                  <button
                    type="button"
                    className={btn}
                    aria-pressed={current.depth === 0}
                    onClick={() => patch({ depth: 0 })}
                  >
                    Насквозь
                  </button>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Num
                  label={
                    current.kind === "slot"
                      ? "Ширина паза, Ø"
                      : current.kind === "path" || current.kind === "oval"
                        ? "Фреза, Ø"
                        : "Диаметр, мм"
                  }
                  value={current.d}
                  onChange={(d) => patch({ d })}
                />
                {current.depth !== 0 && (
                  <Num
                    label="Глубина, мм"
                    value={current.depth}
                    onChange={(depth) =>
                      patch({ depth: depth === 0 ? NaN : depth })
                    }
                  />
                )}
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm text-[var(--muted)]">
              Добавьте отверстия разных диаметров, кернения, пазы или фрезеровку
              по точкам. Серым показана исходная обработка.
            </p>
          )}
          <div className="mt-4 grid gap-2">
            {ops.map((o, i) => (
              <button
                key={i}
                type="button"
                aria-pressed={i === index}
                className={btn + " justify-start text-left break-words"}
                onClick={() => select(i)}
              >
                {i + 1}.{" "}
                {errors[i]
                  ? opNames[o.kind] + " · проверьте размеры"
                  : operationText(o)}
              </button>
            ))}
          </div>
        </div>
      </div>
      <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] px-4 py-3">
        {errorIndex >= 0 ? (
          <button
            type="button"
            role="alert"
            className="mr-auto text-left text-xs text-red-800"
            onClick={() => select(errorIndex)}
          >
            №{errorIndex + 1} · {errors[errorIndex]}
          </button>
        ) : (
          <span className="mr-auto text-[13px] text-[var(--muted)]">
            Операций · {ops.length}
          </span>
        )}
        <button type="button" className={btn} onClick={onClose}>
          Отмена
        </button>
        <button
          type="button"
          className="min-h-10 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white disabled:opacity-40"
          disabled={errorIndex >= 0}
          onClick={() => onApply(ops, copy)}
        >
          Применить
        </button>
      </footer>
    </dialog>
  );
}
