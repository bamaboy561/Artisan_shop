"use client";
import { useState, useRef, type PointerEvent } from "react";
import {
  KITCHEN_BASE_TYPES,
  KITCHEN_TOP_TYPES,
  type KitchenWall,
  type KitchenResult,
  type KitchenPlaced,
  type KitchenBaseType,
  type KitchenTopType,
} from "../services/kitchen-builder";
import { SITE_OBSTACLES, type SiteRoom } from "../services/site-measure";
import {
  footprint,
  relocate,
  dropAt,
  codeOf,
  alignHood,
  hoodOffsets,
  type Address,
  type Row,
} from "./kitchen-floor";
import "./kitchen-floor.css";

type State = { walls: KitchenWall[]; selected: string | null };
const short: Record<string, string> = {
  doors: "Двери",
  drawers: "Ящики",
  sink: "Мойка",
  hob: "Варочная",
  oven: "Духовка",
  dishwasher: "ПММ",
  bottle: "Карго",
  appliance: "Техника",
  corner: "Угловой",
  tallPantry: "Пенал",
  tallOven: "Пенал",
  fridge: "Холод.",
  lift: "Подъём",
  dryer: "Сушка",
  hood: "Вытяжка",
  open: "Открытый",
  none: "Зазор",
};
const wallNames = ["Задняя", "Левая", "Правая"];
const fmt = (v: number) =>
  v.toLocaleString("ru-RU", { maximumFractionDigits: 1 });
function Dimension({
  label,
  n,
  apply,
}: {
  label: string;
  n: number;
  apply: (v: number) => void;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        min={100}
        max={30000}
        step="1"
        key={n}
        defaultValue={n}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const el = e.currentTarget;
          if (el.checkValidity() && el.valueAsNumber >= 100) {
            if (n !== el.valueAsNumber) apply(el.valueAsNumber);
          } else el.value = String(n);
        }}
      />
    </label>
  );
}
export function KitchenFloor({
  walls,
  result,
  selected,
  select,
  change,
  room,
  views,
}: State & {
  result: KitchenResult;
  select: (s: string | null) => void;
  change: (s: State) => void;
  room?: SiteRoom;
  views?: React.ReactNode;
}) {
  const { modules } = result;
  const chosen = modules.find((m) => m.code === selected);
  const [layer, layerSet] = useState<Row>("base"),
    [active, activate] = useState(0);
  const row = chosen?.row ?? layer,
    wall = chosen?.wall ?? Math.min(active, walls.length - 1);
  const [past, historySet] = useState<State[]>([]),
    [future, redoSet] = useState<State[]>([]);
  const snapshot = { walls, selected };
  const [last, setLast] = useState<string | null>(null);
  const consistent = !last || last === JSON.stringify(walls);
  const show = (v: State) => {
    setLast(JSON.stringify(v.walls));
    change(v);
  };
  function commit(v: State | null) {
    if (!v) return;
    historySet([...(consistent ? past : []).slice(-39), snapshot]);
    redoSet([]);
    show(v);
  }
  function update(w: KitchenWall, code = selected) {
    commit({
      walls: walls.map((a, i) => (i === wall ? w : a)),
      selected: code,
    });
  }
  const current = walls[wall];
  const back = walls[0].length;
  const span = (i: number) =>
    Math.max(
      walls[i]?.length ?? 0,
      ...modules.filter((m) => m.wall === i).map((m) => m.at + m.width),
    );
  const W = span(0),
    H = Math.max(span(1), span(2), ...modules.map((m) => m.depth), W * 0.32);
  const scale = Math.min(740 / W, 420 / H);
  const drag = useRef<{ m: KitchenPlaced; x: number; y: number } | null>(null);
  const [target, aim] = useState<Address | null>(null);
  const side = (m: KitchenPlaced) => (m.wall ? 90 : 0);
  function point(e: PointerEvent<SVGSVGElement>) {
    const matrix = e.currentTarget.getScreenCTM();
    if (!matrix) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      matrix.inverse(),
    );
    return dropAt(walls, modules, row, p.x / scale, p.y / scale);
  }
  const at = target
    ? (modules.find(
        (m) =>
          m.wall === target.wall && m.row === row && m.index === target.index,
      )?.at ??
      result.starts[target.wall][row] +
        walls[target.wall][row].reduce((s, b) => s + b.width, 0))
    : 0;
  const activeModules = modules.filter((m) => m.row === row);
  const diff = hoodOffsets(modules);
  function add(type: string) {
    const pos = codeOf({ wall, row, index: current[row].length });
    if (row === "base") {
      const t = type as KitchenBaseType;
      update(
        {
          ...current,
          base: [
            ...current.base,
            { type: t, width: KITCHEN_BASE_TYPES[t].width },
          ],
        },
        pos,
      );
    } else {
      const t = type as KitchenTopType;
      update(
        {
          ...current,
          top: [...current.top, { type: t, width: KITCHEN_TOP_TYPES[t].width }],
        },
        pos,
      );
    }
  }
  function modify(width?: number) {
    if (!chosen) return;
    layerSet(row);
    activate(wall);
    const a = {
      ...current,
      base: current.base.slice(),
      top: current.top.slice(),
    };
    if (width) a[row][chosen.index] = { ...a[row][chosen.index], width };
    else a[row].splice(chosen.index, 1);
    update(a, width ? selected : null);
  }
  return (
    <div className="af-plan">
      <div className="af-toolbar">
        <strong>Вид сверху</strong>
        {(["base", "top"] as const).map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={r === row}
            onClick={() => {
              activate(wall);
              layerSet(r);
              select(null);
            }}
          >
            {r === "base" ? "Низ" : "Верх"}
          </button>
        ))}
        <button
          type="button"
          disabled={!consistent || !past.length}
          aria-label="Отменить"
          title="Отменить"
          onClick={() => {
            redoSet([snapshot, ...future]);
            historySet(past.slice(0, -1));
            show(past[past.length - 1]);
          }}
        >
          ↶
        </button>
        <button
          type="button"
          aria-label="Повторить"
          title="Повторить"
          disabled={!consistent || !future.length}
          onClick={() => {
            historySet([...past, snapshot]);
            redoSet(future.slice(1));
            show(future[0]);
          }}
        >
          ↷
        </button>
        {views}
      </div>
      <div className="af-toolbar">
        {walls.map((a, i) => {
          const rest =
            a.length -
            result.starts[i][row] -
            a[row].reduce((s, b) => s + b.width, 0);
          return (
            <button
              type="button"
              key={i}
              aria-pressed={wall === i}
              onClick={() => {
                layerSet(row);
                activate(i);
                select(null);
              }}
            >
              {wallNames[i]} · {fmt(a.length)}{" "}
              <span className={rest < 0 ? "af-bad" : ""}>
                {rest < 0
                  ? "лишние " + fmt(-rest)
                  : rest === 0
                    ? "в размер"
                    : "ещё " + fmt(rest)}{" "}
                мм
              </span>
            </button>
          );
        })}
      </div>
      <svg
        className="af-drawing"
        aria-label="План кухни сверху, размеры в миллиметрах"
        viewBox={[-74, -68, W * scale + 148, H * scale + 112].join(" ")}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5)
            aim(point(e));
        }}
        onPointerCancel={() => {
          drag.current = null;
          aim(null);
        }}
        onPointerUp={(e) => {
          const d = drag.current,
            p = point(e);
          if (d && p && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) {
            const v = relocate(walls, d.m, p);
            if (v) {
              activate(p.wall);
              commit(v);
            }
          }
          drag.current = null;
          aim(null);
        }}
      >
        <defs>
          <pattern
            id="af-grid"
            patternUnits="userSpaceOnUse"
            width={scale * 100}
            height={scale * 100}
          >
            <path
              d={`M0 ${scale * 100} V0 H${scale * 100}`}
              fill="none"
              stroke="#deddd7"
              strokeWidth=".85"
            />
          </pattern>
        </defs>
        <rect
          x={-74}
          y={-68}
          width={W * scale + 148}
          height={H * scale + 112}
          fill="url(#af-grid)"
        />
        {walls.map((w, i) => {
          const l = w.length * scale;
          return (
            <g
              key={i}
              transform={
                i === 0
                  ? ""
                  : i === 1
                    ? "rotate(90) scale(1,-1)"
                    : `translate(${back * scale},0) rotate(90)`
              }
            >
              <path
                d={`M0 -5 H${l}`}
                stroke={wall === i ? "#314f48" : "#827f79"}
                strokeWidth="10"
              />
              <path
                d={`M0 -24 H${l} M0 -31v14 M${l} -31v14`}
                stroke="#615d54"
                fill="none"
              />
              <text
                transform={i === 1 ? "scale(1,-1)" : ""}
                x={l / 2}
                y={i === 1 ? 48 : -34}
                textAnchor="middle"
                fontSize="16"
                fontWeight="600"
              >
                {fmt(w.length)}
              </text>
            </g>
          );
        })}
        {modules
          .filter((m) => m.row !== row && m.type !== "none")
          .map((m) => {
            const r = footprint(back, m.wall, m.at, m.width, m.depth);
            return (
              <rect
                key={m.code}
                x={r.x * scale}
                y={r.y * scale}
                width={r.width * scale}
                height={r.height * scale}
                stroke="#91958f"
                strokeDasharray="5 4"
                fill="#e3e5df"
                fillOpacity=".5"
              />
            );
          })}
        {activeModules.map((m) => {
          const r = footprint(back, m.wall, m.at, m.width, m.depth),
            x = r.x * scale,
            y = r.y * scale,
            w = r.width * scale,
            h = r.height * scale;
          const bad = m.at + m.width > walls[m.wall].length;
          const hot = m.code === selected;
          const fill = bad
            ? "#ffdbcf"
            : hot
              ? "#245b50"
              : m.type === "none"
                ? "#fff9ee"
                : m.type === "sink" || m.type === "hob" || m.type === "hood"
                  ? "#d1e6e3"
                  : "#f2e4cf";
          const choose = () => {
            layerSet(m.row);
            activate(m.wall);
            select(m.code);
          };
          const cy = h / 2,
            cx = w / 2,
            sz = Math.min(
              17,
              (m.width * scale) / 4.8,
              (m.depth * scale) / 3.65,
            );
          return (
            <g
              key={m.code}
              transform={`translate(${x},${y})`}
              role="button"
              aria-label={m.code + " " + m.label + " " + m.width}
              tabIndex={0}
              style={{ cursor: "grab", touchAction: "none" }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") choose();
              }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.ownerSVGElement!.setPointerCapture(e.pointerId);
                drag.current = { m, x: e.clientX, y: e.clientY };
                choose();
              }}
            >
              <title>
                {m.code} · {m.label} · {m.width} × {m.depth} мм
              </title>
              <rect
                width={w}
                height={h}
                fill={fill}
                stroke={bad ? "#bd381a" : hot ? "#153e35" : "#827461"}
                strokeWidth={hot ? 3 : 1.3}
                strokeDasharray={m.type === "none" ? "4 4" : undefined}
              />
              <path
                d={
                  m.wall === 0
                    ? `M4 ${h - 4}H${w - 4}`
                    : `M${m.wall === 1 ? w - 4 : 4} 4V${h - 4}`
                }
                stroke={hot ? "#ffbc78" : "#927956"}
                strokeWidth="3"
              />
              <g
                transform={`translate(${cx},${cy}) rotate(${side(m)})`}
                fill={hot && !bad ? "white" : "#302d27"}
                textAnchor="middle"
                fontSize={sz}
              >
                <text y={-sz * 0.79} fontWeight="700">
                  {m.code}
                </text>
                <text y={sz * 0.27} fontSize={sz * 0.86}>
                  {short[m.type]}
                </text>
                <text y={sz * 1.26} fontSize={sz * 0.91}>
                  {m.width}
                </text>
              </g>
            </g>
          );
        })}
        {room?.obstacles
          ?.filter((o) => walls[o.wall])
          .map((o, i) => {
            const r = footprint(
              back,
              o.wall,
              o.from,
              o.width,
              Math.max(o.depth, 8 / scale),
            );
            return (
              <rect
                key={i}
                x={r.x * scale}
                y={r.y * scale}
                width={r.width * scale}
                height={r.height * scale}
                fill="#d55727"
                fillOpacity=".5"
                stroke="#a43b17"
                pointerEvents="none"
              />
            );
          })}
        {target && (
          <path
            stroke="#e45623"
            strokeWidth="6"
            pointerEvents="none"
            d={
              target.wall === 0
                ? `M${at * scale} 0 v${540 * scale}`
                : `M${target.wall === 1 ? 0 : back * scale} ${at * scale} h${(target.wall === 1 ? 540 : -540) * scale}`
            }
          />
        )}
      </svg>
      <div className="af-caption">
        {target
          ? "Отпустите для вставки · " +
            wallNames[target.wall] +
            " · " +
            fmt(at) +
            " мм"
          : chosen
            ? chosen.code +
              " · " +
              chosen.label +
              " · " +
              fmt(chosen.at) +
              "–" +
              fmt(chosen.at + chosen.width) +
              " мм от начала стены"
            : "Тяните блок на другую стену или между соседями. Полоса показывает фасад."}
      </div>
      <div className="af-toolbar">
        <Dimension
          label="Стена, мм"
          n={current.length}
          apply={(length) => update({ ...current, length })}
        />
        <label>
          Добавить в ряд
          <select
            value=""
            onChange={(e) => {
              if (e.target.value) add(e.target.value);
            }}
          >
            <option value="">+ Модуль</option>
            {Object.entries(
              row === "base" ? KITCHEN_BASE_TYPES : KITCHEN_TOP_TYPES,
            ).map(([type, item]) => (
              <option key={type} value={type}>
                {item.label} · {item.width}
              </option>
            ))}
          </select>
        </label>
        {chosen && (
          <>
            <Dimension label="Блок, мм" n={chosen.width} apply={modify} />
            {[-1, 1].map((dir) => (
              <button
                key={dir}
                type="button"
                disabled={
                  dir === -1
                    ? chosen.index === 0
                    : chosen.index === current[row].length - 1
                }
                onClick={() =>
                  commit(
                    relocate(walls, chosen, {
                      wall,
                      row,
                      index: chosen.index + (dir === 1 ? 2 : -1),
                    }),
                  )
                }
              >
                {dir === -1 ? "Раньше" : "Дальше"}
              </button>
            ))}
            {walls.length > 1 && (
              <label>
                Перенести
                <select
                  value={wall}
                  onChange={(e) => {
                    const i = Number(e.target.value);
                    commit(
                      relocate(walls, chosen, {
                        wall: i,
                        row,
                        index: walls[i][row].length,
                      }),
                    );
                  }}
                >
                  {walls.map((_, i) => (
                    <option key={i} value={i}>
                      {wallNames[i]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button type="button" onClick={() => modify()}>
              Убрать
            </button>
          </>
        )}
      </div>
      {room?.obstacles?.map((o, i) => (
        <small key={i}>
          {wallNames[o.wall]} · {SITE_OBSTACLES[o.kind]?.label} · {o.from}–
          {o.from + o.width} мм, низ {o.bottom} мм
        </small>
      ))}
      {diff.map(({ hob, hood, delta }) => {
        const aligned = alignHood(walls, modules, hood.wall);
        return (
          <div className="af-alert" key={hob.code}>
            Оси варочной {hob.code} и вытяжки {hood.code} смещены на{" "}
            {fmt(Math.abs(delta))} мм.{" "}
            {aligned && (
              <button
                type="button"
                onClick={() => {
                  layerSet("top");
                  activate(hood.wall);
                  commit(aligned);
                }}
              >
                Выровнять вытяжку и сдвинуть ряд
              </button>
            )}
          </div>
        );
      })}
      {result.problems.map((p, i) => (
        <div key={i} className="af-alert">
          {p}
        </div>
      ))}
    </div>
  );
}
