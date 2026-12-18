"use client";
import { previewServer } from "./room-stock";

import { catalog } from "./room-decors";
import { refresh } from "./room-stock-panel";

import { Scene } from "./room-scene";

import { useState, useRef, useEffect, type PointerEvent } from "react";
import {
  MousePointer2,
  PenLine,
  DoorOpen,
  PanelsTopLeft,
  Armchair,
  Undo2,
  Redo2,
  Magnet,
  Trash2,
  RotateCw,
  Copy,
  Minus,
  Plus,
  Maximize,
  Hand,
  Check,
  ChevronRight,
} from "lucide-react";
import {
  example,
  axis,
  clamp,
  snap,
  attached,
  len,
  moveNode,
  problem,
  overlap,
  type Room,
  type Item,
  type Opening,
  type P,
} from "./room-layout";
import "./room-planner.css";
import { calculate, finishes, isCabinet } from "./room-cabinet";
import { RoomEditor } from "./room-editor";
const KEY = "artisan-room-demo-v1";
const palette = [
  ["Тумба", 600, 560],
  ["Ящики", 400, 560],
  ["Мойка", 800, 560],
  ["Варочная", 600, 560],
  ["Холодильник", 600, 660],
  ["Посудомойка", 600, 600],
  ["Пенал", 600, 600],
  ["Шкаф", 1800, 600],
  ["Остров", 1800, 900],
  ["Стол", 1400, 800],
  ["Диван", 2100, 900],
  ["Стул", 460, 480],
  ["Навесной", 600, 320],
] as const;
const tools = [
  ["select", "Выбор", MousePointer2],
  ["wall", "Стены", PenLine],
  ["door", "Дверь", DoorOpen],
  ["window", "Окно", PanelsTopLeft],
  ["item", "Мебель", Armchair],
  ["pan", "Сдвиг", Hand],
] as const;
type Tool = (typeof tools)[number][0];
const uid = () => Math.random().toString(36).slice(2);
const fmt = (n: number) => Math.round(n).toLocaleString("ru-RU");
const round = (n: number) => Math.round(n / 10) * 10;
function Num({
  label,
  n,
  set,
  min = -99999,
}: {
  label: string;
  n: number;
  set: (v: number) => void;
  min?: number;
}) {
  return (
    <label>
      {label}
      <input
        key={n}
        type="number"
        min={min}
        max={99999}
        defaultValue={Math.round(n * 10) / 10}
        step="any"
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const a = e.currentTarget,
            v = a.valueAsNumber;
          a.value = String(Math.round(n * 10) / 10);
          if (
            Number.isFinite(v) &&
            v >= min &&
            v <= 99999 &&
            Math.abs(v - n) > 0.051
          )
            set(v);
        }}
      />
    </label>
  );
}
function fit(r: Room) {
  const points = [...r.walls.flatMap((w) => [w.a, w.b]), ...r.items];
  if (!points.length) return { x: 2700, y: 1900, w: 7100 };
  const xx = points.map((p) => p.x),
    yy = points.map((p) => p.y);
  const x = Math.min(...xx),
    y = Math.min(...yy),
    width = Math.max(...xx) - x,
    height = Math.max(...yy) - y;
  return {
    x: x + width / 2,
    y: y + height / 2,
    w: Math.max(3000, width + 1350, (height + 1300) * 1.42),
  };
}
function studioExample() {
  const room = example();
  for (const item of room.items.filter(isCabinet))
    item.cabinet = {
      ...calculate(item).setup,
      links: {
        inside: "dub-votan-2-75-1-83-1860-se",
        outside:
          catalog[
            item.name === "Шкаф"
              ? "Albero · Каштан Луизиана"
              : item.name === "Ящики"
                ? "Albero · Маффин"
                : "AGT · Natural Touch Meşe"
          ].slug,
      },
      inside: "Swiss Krono · Дуб Вотан",
      outside:
        item.name === "Шкаф"
          ? "Albero · Каштан Луизиана"
          : item.name === "Ящики"
            ? "Albero · Маффин"
            : "AGT · Natural Touch Meşe",
    };
  return room;
}
function initial(): Room {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "null") ?? studioExample();
  } catch {
    return studioExample();
  }
}
type Drag = {
  p: P;
  id: string;
  kind: "item" | "opening" | "node" | "pan" | "turn";
  origin: P;
  view: ReturnType<typeof fit>;
  base: Room;
};
export function RoomPlanner({ studio = false }: { studio?: boolean } = {}) {
  const [whole, scene] = useState(studio);
  const [editing, open] = useState(studio ? "i2" : "");
  const [r, put] = useState<Room>(initial),
    [view, cam] = useState(() => fit(r)),
    [id, sel] = useState("cab"),
    [tool, mode] = useState<Tool>("select");
  const [history, past] = useState<Room[]>([]),
    [redo, future] = useState<Room[]>([]),
    [stick, magnet] = useState(true),
    [start, setStart] = useState<P | null>(null),
    [cursor, hover] = useState<P | null>(null),
    [error, warn] = useState(""),
    [kind, pick] = useState(0),
    [temp, preview] = useState<Room | null>(null),
    [saved, save] = useState(true);
  const [, revision] = useState(0);
  useEffect(() => {
    const update = () => {
      revision((v) => v + 1);
      put((v) => ({ ...v }));
    };
    window.addEventListener("artisan-stock", update);
    void refresh();
    const timer = setInterval(
      () => void refresh(),
      previewServer() ? 60000 : 900000,
    );
    return () => {
      clearInterval(timer);
      window.removeEventListener("artisan-stock", update);
    };
  }, []);
  const drag = useRef<Drag | null>(null),
    svg = useRef<SVGSVGElement>(null);
  const room = temp ?? r,
    unit = view.w / 7100;
  const item = room.items.find((i) => i.id === id),
    wall = room.walls.find((w) => w.id === id),
    hole = room.openings.find((o) => o.id === id);
  const conflicts = room.items.filter((i) =>
    room.items.some((j) => j !== i && overlap(i, j)),
  );
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(r));
        save(true);
      } catch {
        save(false);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [r]);
  function stop() {
    drag.current = null;
    preview(null);
    setStart(null);
    hover(null);
    warn("");
    mode("select");
  }
  function commit(next: Room) {
    const issue = problem(next);
    warn(issue);
    if (issue) return false;
    if (JSON.stringify(next) !== JSON.stringify(r)) {
      past([...history.slice(-59), r]);
      future([]);
      put(next);
    }
    return true;
  }
  function undo() {
    stop();
    if (history.length) {
      future([r, ...redo]);
      put(history[history.length - 1]);
      past(history.slice(0, -1));
      sel("");
    }
  }
  function again() {
    stop();
    if (redo.length) {
      past([...history, r]);
      put(redo[0]);
      future(redo.slice(1));
      sel("");
    }
  }
  function update(i: Item) {
    commit({
      ...r,
      items: r.items.map((v) => (v.id === i.id ? attached(i, r.walls) : v)),
    });
  }
  function edit(o: Opening) {
    commit({ ...r, openings: r.openings.map((v) => (v.id === o.id ? o : v)) });
  }
  function remove() {
    commit({
      items: r.items
        .filter((i) => i.id !== id)
        .map((i) => (i.anchor?.wall === id ? { ...i, anchor: undefined } : i)),
      openings: r.openings.filter((o) => o.id !== id && o.wall !== id),
      walls: r.walls.filter((w) => w.id !== id),
    });
    sel("");
  }
  function get(e: PointerEvent) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.current!.getScreenCTM()!.inverse(),
    );
    return { x: p.x, y: p.y };
  }
  function node(p: P, shift = false) {
    const nearby = r.walls
      .flatMap((w) => [w.a, w.b])
      .find((q) => len(q, p) < 130 * unit && (!start || len(q, start) > 0.1));
    if (nearby) return nearby;
    const v = { x: round(p.x), y: round(p.y) };
    if (start) {
      const dx = Math.abs(v.x - start.x),
        dy = Math.abs(v.y - start.y);
      if (dx < 65 * unit || (shift && dx < dy)) v.x = start.x;
      else if (dy < 65 * unit || shift) v.y = start.y;
    }
    return v;
  }
  function segment(p: P) {
    if (!start) {
      setStart(p);
      return;
    }
    if (
      r.walls.some(
        (w) =>
          (len(w.a, start) < 0.01 && len(w.b, p) < 0.01) ||
          (len(w.b, start) < 0.01 && len(w.a, p) < 0.01),
      )
    ) {
      warn("Этот участок уже есть");
      return;
    }
    const w = { a: start, b: p, id: uid() };
    if (commit({ ...r, walls: [...r.walls, w] })) {
      const closed = r.walls.some(
        (v) => len(v.a, p) < 0.01 || len(v.b, p) < 0.01,
      );
      if (closed) stop();
      else setStart(p);
      sel(w.id);
    }
  }
  function insert(p: P) {
    const [name, width, depth] = palette[kind];
    const i = snap(
      { name, width, depth, x: round(p.x), y: round(p.y), angle: 0, id: uid() },
      r.walls,
      stick ? 150 : 0,
    );
    if (commit({ ...r, items: [...r.items, i] })) {
      sel(i.id);
      stop();
    }
  }
  function down(e: PointerEvent<SVGSVGElement>) {
    if (e.button === 2) {
      stop();
      return;
    }
    const p = get(e),
      target = (e.target as Element).closest("[data-ref]"),
      key = target?.getAttribute("data-ref") ?? "",
      part = target?.getAttribute("data-part");
    warn("");
    if (tool === "wall") {
      segment(node(p, e.shiftKey));
      return;
    }
    if (tool === "item") {
      insert(p);
      return;
    }
    if (tool === "door" || tool === "window") {
      const nearest = r.walls
        .map((w) => {
          const g = axis(w),
            u = g.local(p);
          return { w, g, u, d: len(p, g.point(clamp(u.x, 0, g.L))) };
        })
        .sort((a, b) => a.d - b.d)[0];
      if (!nearest || nearest.d > 250 * unit) {
        warn("Укажите место проёма на стене");
        return;
      }
      const { w, g, u } = nearest,
        width = Math.min(Math.floor(g.L), tool === "door" ? 900 : 1400);
      const o = {
        id: uid(),
        type: tool,
        width,
        offset: clamp(round(u.x - width / 2), 0, Math.floor(g.L - width)),
        wall: w.id,
        flip: false,
        reverse: false,
      };
      if (commit({ ...r, openings: [...r.openings, o] })) {
        sel(o.id);
        stop();
      }
      return;
    }
    const w = r.walls.find((v) => v.id === key),
      i = r.items.find((v) => v.id === key);
    if (tool !== "pan") sel(key);
    if (tool !== "pan" && w && !part) return;
    if (e.isTrusted) svg.current!.setPointerCapture(e.pointerId);
    drag.current = {
      p,
      id: key,
      origin: w ? (part === "a" ? w.a : w.b) : p,
      kind:
        tool === "pan" || !key
          ? "pan"
          : w
            ? "node"
            : part === "turn"
              ? "turn"
              : i
                ? "item"
                : "opening",
      base: r,
      view,
    };
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const p = get(e),
      d = drag.current;
    if (!d) {
      if (tool === "wall") hover(node(p, e.shiftKey));
      if (tool === "item") hover(p);
      return;
    }
    const b = d.base,
      dx = p.x - d.p.x,
      dy = p.y - d.p.y;
    if (d.kind === "pan") {
      cam({ ...view, x: view.x - dx, y: view.y - dy });
      return;
    }
    if (d.kind === "node") {
      const q = b.walls
        .flatMap((w) => [w.a, w.b])
        .find((v) => len(v, d.origin) > 0.01 && len(p, v) < 110 * unit);
      preview(moveNode(b, d.origin, q ?? { x: round(p.x), y: round(p.y) }));
    } else if (d.kind === "opening") {
      preview({
        ...b,
        openings: b.openings.map((o) => {
          if (o.id !== d.id) return o;
          const g = axis(b.walls.find((w) => w.id === o.wall)!);
          return {
            ...o,
            offset: clamp(
              round(o.offset + g.local(p).x - g.local(d.p).x),
              0,
              Math.floor(g.L - o.width),
            ),
          };
        }),
      });
    } else
      preview({
        ...b,
        items: b.items.map((i) =>
          i.id !== d.id
            ? i
            : d.kind === "turn"
              ? {
                  ...i,
                  angle:
                    (Math.round(
                      ((Math.atan2(p.y - i.y, p.x - i.x) * 180) / Math.PI +
                        90) /
                        (e.shiftKey ? 15 : 1),
                    ) *
                      (e.shiftKey ? 15 : 1) +
                      360) %
                    360,
                  anchor: undefined,
                }
              : snap(
                  { ...i, x: round(i.x + dx), y: round(i.y + dy) },
                  b.walls,
                  stick && !e.altKey ? 160 : 0,
                ),
        ),
      });
  }
  const title = tools.find((t) => t[0] === tool)![1];
  const angle = wall ? axis(wall).angle : 0;
  const hint =
    tool === "wall"
      ? start
        ? "Следующая точка · Shift — по осям · Esc — завершить"
        : "Нажмите в начале стены, затем в конце"
      : tool === "door" || tool === "window"
        ? "Щёлкните на стене. Проём можно двигать вдоль неё."
        : tool === "item"
          ? "Выберите модуль справа и укажите его центр на плане"
          : tool === "pan"
            ? "Перетащите чертёж"
            : "Двойной щелчок по шкафу — 3D. Alt отключает привязку.";
  const current =
    r.items.find((i) => i.id === editing && isCabinet(i)) ??
    (whole ? r.items.find(isCabinet) : undefined);
  if (whole && !current)
    return (
      <div className="rp re">
        <button onClick={() => scene(false)}>К плану</button>
        <div style={{ height: "85vh" }}>
          <Scene room={r} id="" select={open} />
        </div>
      </div>
    );
  if (current)
    return (
      <RoomEditor
        key="editor"
        room={r}
        initialScene={whole}
        i={current}
        items={r.items.filter(isCabinet)}
        change={update}
        select={open}
        back={() => {
          stop();
          scene(false);
          sel(current.id);
          open("");
        }}
        undo={history.length ? undo : undefined}
        redo={redo.length ? again : undefined}
        saved={saved}
        error={
          error ||
          (conflicts.includes(current)
            ? "Пересечение на плане. Проверьте положение модуля."
            : "")
        }
      />
    );
  return (
    <div
      className="rp"
      onKeyDown={(e) => {
        if (e.key === "Escape") stop();
        if ((e.target as HTMLElement).tagName === "INPUT") return;
        if (e.key === "Delete" && id) remove();
        if (e.ctrlKey && e.key === "z") {
          e.preventDefault();
          undo();
        }
      }}
      tabIndex={0}
    >
      <header>
        <b>ARTISAN</b>
        <span> / </span>
        <strong>План помещения</strong>
        <button
          className="primary"
          onClick={() => {
            stop();
            scene(true);
            open(id);
          }}
        >
          Комната в 3D
        </button>
        <small>
          {saved ? "● Сохранение в браузере" : "Без сохранения"} · мм
        </small>
        <button title="Отменить" disabled={!history.length} onClick={undo}>
          <Undo2 />
        </button>
        <button title="Повторить" disabled={!redo.length} onClick={again}>
          <Redo2 />
        </button>
        <button
          onClick={() => {
            stop();
            sel("");
            cam({ x: 2700, y: 1900, w: 7100 });
            commit({ items: [], walls: [], openings: [] });
          }}
        >
          Чистый лист
        </button>
        <button
          onClick={() => {
            const a = studioExample();
            stop();
            commit(a);
            cam(fit(a));
            sel("cab");
          }}
        >
          Пример
        </button>
      </header>
      <nav>
        {tools.map(([v, l, I]) => (
          <button
            key={v}
            aria-pressed={tool === v}
            onClick={() => {
              stop();
              mode(v);
              sel("");
            }}
          >
            <I />
            {l}
          </button>
        ))}
        <button
          className="mag"
          aria-pressed={stick}
          onClick={() => magnet(!stick)}
        >
          <Magnet />
          Привязка
        </button>
      </nav>
      <main>
        <section>
          <div className="paper">
            <svg
              ref={svg}
              className="draft"
              tabIndex={0}
              aria-label="План помещения сверху"
              viewBox={[
                view.x - view.w / 2,
                view.y - view.w / 2.84,
                view.w,
                view.w / 1.42,
              ].join(" ")}
              style={{
                cursor:
                  tool === "select"
                    ? "default"
                    : tool === "pan"
                      ? "grab"
                      : "crosshair",
              }}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={() => {
                if (temp) commit(temp);
                preview(null);
                drag.current = null;
              }}
              onPointerCancel={() => {
                preview(null);
                drag.current = null;
              }}
              onPointerLeave={() => hover(null)}
            >
              <defs>
                <pattern
                  id="minor"
                  width="100"
                  height="100"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M0 100V0H100"
                    stroke="#e2e7e4"
                    fill="none"
                    strokeWidth="5"
                  />
                </pattern>
                <pattern
                  id="major"
                  width="500"
                  height="500"
                  patternUnits="userSpaceOnUse"
                >
                  <rect width="500" height="500" fill="url(#minor)" />
                  <path
                    d="M0 500V0H500"
                    stroke="#cdd8d1"
                    strokeWidth="8"
                    fill="none"
                  />
                </pattern>
              </defs>
              <rect
                x={view.x - view.w * 2}
                y={view.y - view.w * 2}
                width={4 * view.w}
                height={4 * view.w}
                fill="url(#major)"
              />
              {room.walls.map((w) => {
                const g = axis(w),
                  active = w.id === id;
                return (
                  <g
                    key={w.id}
                    transform={`translate(${w.a.x},${w.a.y}) rotate(${g.angle})`}
                    data-ref={w.id}
                  >
                    <path
                      d={"M0 0H" + g.L}
                      stroke="transparent"
                      strokeWidth={200 * unit}
                    />
                    <path
                      d={"M0 0H" + g.L}
                      stroke={active ? "#ce6733" : "#344744"}
                      strokeWidth="62"
                      strokeLinecap="square"
                    />
                    <path
                      d={`M0 -185 H${g.L} M0 -100V-245 M${g.L} -100V-245`}
                      stroke="#657873"
                      fill="none"
                      strokeWidth={7 * unit}
                    />
                    <text
                      textAnchor="middle"
                      transform={`translate(${g.L / 2},-214) rotate(${Math.abs(g.angle) > 90 ? 180 : 0})`}
                      y={Math.abs(g.angle) > 90 ? 100 * unit : 0}
                      fill="#334843"
                      fontSize={Math.min(114 * unit, g.L * 0.2)}
                      fontWeight="600"
                    >
                      {fmt(g.L)}
                    </text>
                  </g>
                );
              })}
              {room.openings.map((o) => {
                const w = room.walls.find((v) => v.id === o.wall)!,
                  g = axis(w),
                  a = g.point(o.offset),
                  l = o.width,
                  color =
                    o.id === id
                      ? "#cb602b"
                      : o.type === "window"
                        ? "#31839b"
                        : "#99704a";
                return (
                  <g
                    key={o.id}
                    data-ref={o.id}
                    style={{ cursor: "grab" }}
                    transform={`translate(${a.x},${a.y}) rotate(${g.angle})`}
                  >
                    <rect width={l} y="-37" height="74" fill="#fff" />
                    <path
                      d={"M0 0H" + l}
                      stroke="transparent"
                      strokeWidth={170 * unit}
                    />
                    {o.type === "window" ? (
                      <path
                        d={`M0 -23H${l}V23H0Z M${l / 2} -26v52 M0 0H${l}`}
                        fill="#cae7f0"
                        stroke={color}
                        strokeWidth="10"
                      />
                    ) : (
                      <g
                        transform={`translate(${o.reverse ? l : 0},0) scale(${o.reverse ? -1 : 1},${o.flip ? -1 : 1})`}
                      >
                        <path
                          d={`M0 0L0 ${l}A${l} ${l} 0 0 0 ${l} 0`}
                          fill="#ca9c5c15"
                          stroke={color}
                          strokeDasharray="35 18"
                          strokeWidth="11"
                        />
                        <path d={"M0 0V" + l} stroke={color} strokeWidth="29" />
                      </g>
                    )}
                  </g>
                );
              })}
              {room.items.map((i) => {
                const w = i.width,
                  d = i.depth,
                  x = -w / 2,
                  y = -d / 2,
                  active = i.id === id,
                  hit = conflicts.includes(i),
                  line = hit ? "#be4631" : active ? "#c0592c" : "#547069";
                return (
                  <g
                    key={i.id}
                    data-ref={i.id}
                    onDoubleClick={() => {
                      if (tool === "select" && isCabinet(i)) {
                        stop();
                        open(i.id);
                      }
                    }}
                    style={{ cursor: "grab" }}
                    transform={`translate(${i.x},${i.y}) rotate(${i.angle})`}
                  >
                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={d}
                      rx={i.name === "Стол" ? 80 : 14}
                      fill={
                        hit
                          ? "#ffded1"
                          : active
                            ? "#ffecd9"
                            : i.name === "Мойка" || i.name === "Варочная"
                              ? "#d7ebe8"
                              : "#f3e7d3"
                      }
                      stroke={line}
                      strokeWidth={active ? 20 : 11}
                    />
                    <path
                      d={`M${x + 24} ${-y - 35}h${w - 48}`}
                      stroke={i.cabinet ? finishes[i.cabinet.outside] : line}
                      strokeWidth={i.cabinet ? 36 : 15}
                    />
                    <g
                      transform={
                        Math.cos((i.angle * Math.PI) / 180) < 0
                          ? "rotate(180)"
                          : ""
                      }
                      textAnchor="middle"
                      fill="#233e39"
                      fontSize={Math.min(
                        117 * unit,
                        w / (i.name.length * 0.59 + 1),
                        d * 0.24,
                      )}
                    >
                      <text fontWeight="600">{i.name}</text>
                      <text y="1.32em" fontSize=".88em">
                        {fmt(w)} × {fmt(d)}
                      </text>
                    </g>
                    {active && tool === "select" && (
                      <g data-ref={i.id} data-part="turn" cursor="crosshair">
                        <path
                          d={`M0 ${y}v${-205 * unit}`}
                          stroke={line}
                          strokeWidth={12 * unit}
                        />
                        <circle
                          cy={y - 205 * unit}
                          r={76 * unit}
                          fill="white"
                          stroke={line}
                          strokeWidth={20 * unit}
                        />
                      </g>
                    )}
                  </g>
                );
              })}
              {wall &&
                tool === "select" &&
                (["a", "b"] as const).map((k) => (
                  <circle
                    data-ref={wall.id}
                    data-part={k}
                    key={k}
                    cx={wall[k].x}
                    cy={wall[k].y}
                    r={76 * unit}
                    fill="white"
                    stroke="#ca5f2d"
                    strokeWidth={22 * unit}
                    style={{ cursor: "move" }}
                  />
                ))}
              {tool === "wall" &&
                room.walls
                  .flatMap((w) => [w.a, w.b])
                  .map((p, i) => (
                    <circle
                      key={i}
                      cx={p.x}
                      cy={p.y}
                      r={40 * unit}
                      fill="#e1773f"
                    />
                  ))}
              {start && (
                <circle
                  cx={start.x}
                  cy={start.y}
                  r={60 * unit}
                  fill="#ce602b"
                />
              )}
              {start && cursor && (
                <g pointerEvents="none">
                  <line
                    x1={start.x}
                    y1={start.y}
                    x2={cursor.x}
                    y2={cursor.y}
                    stroke="#d06830"
                    strokeWidth={30 * unit}
                  />
                  <text
                    x={cursor.x + 80 * unit}
                    y={cursor.y - 100 * unit}
                    fontSize={135 * unit}
                    fill="#a44b20"
                  >
                    {fmt(len(start, cursor))} мм
                  </text>
                </g>
              )}
              {cursor && tool === "item" && (
                <rect
                  pointerEvents="none"
                  x={cursor.x - palette[kind][1] / 2}
                  y={cursor.y - palette[kind][2] / 2}
                  width={palette[kind][1]}
                  height={palette[kind][2]}
                  fill="#40776935"
                  stroke="#316052"
                  strokeDasharray="55 30"
                  strokeWidth={12 * unit}
                />
              )}
            </svg>
            <div className="zoom">
              {(
                [
                  [-1, Minus],
                  [0, Maximize],
                  [1, Plus],
                ] as const
              ).map(([n, I]) => (
                <button
                  key={String(n)}
                  onClick={() =>
                    cam(
                      n
                        ? {
                            ...view,
                            w: clamp(
                              view.w * (n === 1 ? 0.8 : 1.25),
                              1200,
                              80000,
                            ),
                          }
                        : fit(r),
                    )
                  }
                  title={n ? "Масштаб" : "Вписать"}
                >
                  <I />
                </button>
              ))}
            </div>
          </div>
          <div className="hint">{error || (temp && problem(temp)) || hint}</div>
        </section>
        <aside>
          <small>СВОЙСТВА</small>
          <h2>
            {item?.name ??
              (wall
                ? "Стена " + (room.walls.indexOf(wall) + 1)
                : hole
                  ? hole.type === "door"
                    ? "Дверь"
                    : "Окно"
                  : title)}
          </h2>
          {tool === "item" ? (
            <div className="palette">
              {palette.map(([name, w, d], k) => (
                <button
                  key={name}
                  aria-pressed={kind === k}
                  onClick={() => pick(k)}
                >
                  {name}
                  <small>
                    {w} × {d}
                  </small>
                </button>
              ))}
            </div>
          ) : (
            <>
              {item && (
                <>
                  {["Холодильник", "Посудомойка", "Варочная"].includes(
                    item.name,
                  ) && (
                    <p>
                      {item.name === "Варочная"
                        ? "Bosch PUE611BB5E · 592 × 522 мм" +
                          (item.width < 592 || item.depth < 522
                            ? " · Проверьте размеры тумбы"
                            : "")
                        : item.name === "Холодильник"
                          ? item.width === 600 && item.depth === 660
                            ? "Bosch KGN36VLEAG · высота 1860 мм"
                            : "Свои размеры · высота 1860 мм"
                          : item.width === 600 && item.depth === 600
                            ? "Bosch SGS2ITW08G · высота 845 мм"
                            : "Свои размеры · высота 845 мм"}{" "}
                      · Эскиз
                    </p>
                  )}
                  {isCabinet(item) && (
                    <button
                      className="primary"
                      onClick={() => {
                        stop();
                        open(item.id);
                      }}
                    >
                      Редактировать в 3D →
                    </button>
                  )}
                  <div className="fields">
                    <Num
                      label="Ширина"
                      n={item.width}
                      min={100}
                      set={(width) => update({ ...item, width })}
                    />
                    <Num
                      label="Глубина"
                      n={item.depth}
                      min={100}
                      set={(depth) => update({ ...item, depth })}
                    />
                    <Num
                      label="Центр X"
                      n={item.x}
                      set={(x) => update({ ...item, x, anchor: undefined })}
                    />
                    <Num
                      label="Центр Y"
                      n={item.y}
                      set={(y) => update({ ...item, y, anchor: undefined })}
                    />
                    <Num
                      label="Поворот, °"
                      n={item.angle}
                      set={(angle) =>
                        update({ ...item, angle, anchor: undefined })
                      }
                    />
                    <button
                      onClick={() =>
                        update({
                          ...item,
                          angle: (item.angle + 90) % 360,
                          anchor: undefined,
                        })
                      }
                    >
                      <RotateCw />
                      90°
                    </button>
                  </div>
                  {item.anchor ? (
                    <>
                      <p>
                        Привязано · стена{" "}
                        {room.walls.findIndex(
                          (v) => v.id === item.anchor!.wall,
                        ) + 1}
                      </p>
                      <Num
                        label="От начала стены"
                        min={0}
                        n={item.anchor.offset}
                        set={(offset) =>
                          update({
                            ...item,
                            anchor: { ...item.anchor!, offset },
                          })
                        }
                      />
                      <button
                        onClick={() => update({ ...item, anchor: undefined })}
                      >
                        Отвязать
                      </button>
                    </>
                  ) : (
                    <button
                      disabled={!r.walls.length}
                      onClick={() => {
                        const a = snap(item, r.walls, Infinity);
                        if (a.anchor) update(a);
                        else warn("Нет подходящей стены рядом");
                      }}
                    >
                      <Magnet />К ближайшей стене
                    </button>
                  )}
                  <button
                    onClick={() => {
                      const copy = {
                        ...item,
                        id: uid(),
                        x: item.x + item.width + 80,
                        anchor: undefined,
                      };
                      commit({ ...r, items: [...r.items, copy] });
                      sel(copy.id);
                    }}
                  >
                    <Copy />
                    Копия
                  </button>
                </>
              )}
              {wall && (
                <>
                  <div className="fields">
                    <Num
                      label="Длина"
                      min={100}
                      n={axis(wall).L}
                      set={(v) =>
                        commit(moveNode(r, wall.b, axis(wall).point(v)))
                      }
                    />
                    <Num
                      label="Угол, °"
                      n={angle}
                      set={(v) =>
                        commit(
                          moveNode(r, wall.b, {
                            x:
                              wall.a.x +
                              axis(wall).L * Math.cos((v * Math.PI) / 180),
                            y:
                              wall.a.y +
                              axis(wall).L * Math.sin((v * Math.PI) / 180),
                          }),
                        )
                      }
                    />
                    {(["a", "b"] as const).flatMap((k) =>
                      (["x", "y"] as const).map((q) => (
                        <Num
                          key={k + q}
                          label={k.toUpperCase() + " · " + q.toUpperCase()}
                          n={wall[k][q]}
                          set={(v) =>
                            commit(moveNode(r, wall[k], { ...wall[k], [q]: v }))
                          }
                        />
                      )),
                    )}
                  </div>
                  <p>
                    Общие углы перемещаются вместе. При удалении стены её проёмы
                    удалятся, мебель останется.
                  </p>
                </>
              )}
              {hole && (
                <>
                  <Num
                    label="Ширина проёма"
                    min={100}
                    n={hole.width}
                    set={(width) => edit({ ...hole, width })}
                  />
                  <Num
                    label="От начала стены"
                    n={hole.offset}
                    min={0}
                    set={(offset) => edit({ ...hole, offset })}
                  />
                  {hole.type === "door" && (
                    <>
                      <button
                        onClick={() => edit({ ...hole, flip: !hole.flip })}
                      >
                        Сменить направление
                      </button>
                      <button
                        onClick={() =>
                          edit({ ...hole, reverse: !hole.reverse })
                        }
                      >
                        Поменять петли
                      </button>
                    </>
                  )}
                </>
              )}
              {tool === "wall" && (
                <button onClick={stop}>
                  <Check />
                  Завершить стены
                </button>
              )}
              {!wall && !item && !hole && <p>{hint}</p>}
              {(item || wall || hole) && (
                <button
                  className="remove"
                  onClick={() => {
                    stop();
                    remove();
                  }}
                >
                  <Trash2 />
                  Удалить
                </button>
              )}
              {tool === "select" && (
                <button
                  className="primary"
                  onClick={() => {
                    mode("item");
                    sel("");
                  }}
                >
                  <Plus />
                  Добавить мебель
                  <ChevronRight />
                </button>
              )}
            </>
          )}
          {conflicts.length > 0 && (
            <div className="alert">
              Пересечение мебели · {conflicts.map((i) => i.name).join(", ")}
            </div>
          )}
        </aside>
      </main>
      <footer>
        <span>
          Стен {room.walls.length} · Проёмов {room.openings.length} · Мебель{" "}
          {room.items.length}
        </span>
        <span>Сетка 100 мм · Шаг 10 мм · 2D</span>
      </footer>
    </div>
  );
}
