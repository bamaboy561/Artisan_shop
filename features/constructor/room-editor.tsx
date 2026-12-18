import { StockPanel } from "./room-stock-panel";
import { catalog } from "./room-decors";
import { Scene } from "./room-scene";
import type { Room } from "./room-layout";
import { useState } from "react";
import { ArrowLeft, Undo2, Redo2, Download } from "lucide-react";
import type { Item } from "./room-layout";
import {
  calculate,
  csv,
  labels,
  columns,
  finishes,
  type Setup,
} from "./room-cabinet";
import { Orbit } from "./room-orbit";
import {
  DRAWER_SYSTEMS,
  HINGE_SYSTEMS,
  SHELF_SUPPORTS,
  type CabinetHardware,
} from "../services/hardware-systems";
import { hingeArticles } from "../services/motion-profiles";
import { CABINET_JOINTS, CABINET_LEDS } from "../services/cabinet-builder";
import { defaults } from "../services/part-geometry";
import "./room-editor.css";

function numberField(
  name: string,
  value: number,
  set: (v: number) => void,
  min = 0,
  max = 4000,
) {
  return (
    <label key={name + value}>
      {name}
      <input
        type="number"
        min={min}
        max={max}
        step="any"
        title={`От ${min} до ${max}`}
        defaultValue={value}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            e.currentTarget.value = String(value);
            e.currentTarget.blur();
          }
        }}
        onBlur={(e) => {
          const input = e.currentTarget,
            n = input.valueAsNumber;
          input.value = String(value);
          if (
            !Number.isFinite(n) ||
            n < min ||
            n > max ||
            (!name.startsWith("Полка ") && !Number.isInteger(n))
          ) {
            input.setCustomValidity(
              "Допустимое значение от " + min + " до " + max,
            );
            input.reportValidity();
            input.setCustomValidity("");
            return;
          }
          if (n !== value) set(n);
        }}
      />
    </label>
  );
}
function choice<T extends string>(
  name: string,
  value: T,
  options: Record<T, string | { label: string }>,
  set: (v: T) => void,
) {
  return (
    <label>
      {name}
      <select value={value} onChange={(e) => set(e.target.value as T)}>
        {Object.entries<string | { label: string }>(options).map(([k, v]) => (
          <option value={k} key={k}>
            {typeof v === "string" ? v : v.label}
          </option>
        ))}
      </select>
    </label>
  );
}
function table(head: string[], rows: (string | number)[][]) {
  return (
    <table>
      <thead>
        <tr>
          {head.map((h) => (
            <th key={h}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, j) => (
          <tr key={j}>
            {row.map((v, k) => (
              <td key={k}>{v}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
function download(items: Item[]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([csv(items)], { type: "text/csv;charset=utf-8" }),
  );
  a.download =
    "Artisan-" + (items.length === 1 ? items[0].name : "Комната") + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function RoomEditor({
  room,
  initialScene,
  i,
  items,
  change,
  select,
  back,
  undo,
  redo,
  saved,
  error,
}: {
  room: Room;
  initialScene: boolean;
  i: Item;
  items: Item[];
  change: (item: Item) => void;
  select: (id: string) => void;
  back: () => void;
  undo?: () => void;
  redo?: () => void;
  saved: boolean;
  error: string;
}) {
  const [scene, setScene] = useState(initialScene);
  const [details, show] = useState(false);
  const model = calculate(i),
    { spec: s, setup: p, result, rows, fittings } = model;
  const hw = p.hardware ?? {},
    hinges = hw.hinges ?? "standard",
    articles = hingeArticles[hinges],
    system = hw.drawers ?? "ball";
  const set = (values: Partial<Setup>) => {
    const links = { ...p.links };
    if (values.inside || values.body)
      links.inside = values.inside ? catalog[values.inside]?.slug : undefined;
    if (values.outside || values.front)
      links.outside = values.outside
        ? catalog[values.outside]?.slug
        : undefined;
    change({ ...i, cabinet: { ...p, links, ...values } });
  };
  const hardware = (v: CabinetHardware) => set({ hardware: { ...hw, ...v } });
  const gaps = p.gaps ?? defaults;
  const fill = s.kind === "base" && !p.doors && !!p.drawers;
  const count = rows.reduce((n, r) => n + Number(r[5]), 0);
  const decor = (field: "inside" | "outside") => (
    <div className="swatches">
      <small>
        {field === "inside" ? "Корпус" : "Фасады"} ·{" "}
        {p.links?.[field] ? "из каталога" : p[field]}
      </small>
      {(Object.keys(finishes) as (keyof typeof finishes)[]).map((k) => (
        <button
          key={k}
          title={
            catalog[k]
              ? k +
                " · " +
                catalog[k].material +
                " " +
                catalog[k].thickness +
                " мм"
              : k
          }
          aria-label={k}
          aria-pressed={
            p.links?.[field]
              ? catalog[k]?.slug === p.links[field]
              : p[field] === k
          }
          style={{
            background: catalog[k]
              ? "center / cover url(" + catalog[k].src + ")"
              : finishes[k],
          }}
          onClick={() =>
            set({
              [field]: k,
              ...(catalog[k]
                ? {
                    [field === "inside" ? "body" : "front"]:
                      catalog[k].thickness,
                  }
                : {}),
            })
          }
        />
      ))}
    </div>
  );
  return (
    <div className="rp re">
      <header>
        <b>ARTISAN</b>
        <button onClick={back}>
          <ArrowLeft />К плану
        </button>
        <select
          aria-label="Модуль"
          value={i.id}
          onChange={(e) => select(e.target.value)}
        >
          {items.map((v, j) => (
            <option key={v.id} value={v.id}>
              {j + 1} · {v.name} — {v.width} × {v.depth}
            </option>
          ))}
        </select>
        <small>
          {saved ? "● Локальное сохранение" : "Без сохранения"} · мм
        </small>
        <button title="Отменить" disabled={!undo} onClick={undo}>
          <Undo2 />
        </button>
        <button title="Повторить" disabled={!redo} onClick={redo}>
          <Redo2 />
        </button>
      </header>
      <div className="workspace">
        <section>
          <div className="tabs">
            <button
              aria-pressed={scene && !details}
              onClick={() => {
                setScene(true);
                show(false);
              }}
            >
              Комната
            </button>
            <button
              aria-pressed={!scene && !details}
              onClick={() => {
                setScene(false);
                show(false);
              }}
            >
              3D-модель
            </button>
            <button aria-pressed={details} onClick={() => show(true)}>
              Деталировка · {count} шт.
            </button>
            <strong>
              {i.width} × {p.height} × {i.depth} мм
            </strong>
          </div>
          {(error || result.problems.length > 0) && (
            <div className="issues">
              {[error, ...result.problems].filter(Boolean).join(" ")}
            </div>
          )}
          <div
            style={{
              display: scene && !details ? "flex" : "none",
              flex: 1,
              minHeight: 360,
            }}
          >
            <Scene room={room} id={i.id} select={select} />
          </div>
          {details ? (
            <div className="bill">
              <div className="tabs">
                <button onClick={() => download([i])}>
                  <Download />
                  Этот модуль
                </button>
                <button onClick={() => download(items)}>
                  Все шкафы ({items.length}) · CSV
                </button>
              </div>
              <h3>{i.name} · размеры в мм</h3>
              {table(columns, rows)}
              <h3>Фурнитура и крепёж</h3>
              {table(labels, fittings)}
              <p>
                Предварительная ведомость. Перед распилом проверьте присадку и
                монтажные зазоры. Техника и вырезы под неё в расчёт не входят.
              </p>
            </div>
          ) : (
            <>
              {!scene && (
                <>
                  <Orbit model={model} />
                  <div className="legend">
                    Потяните для вращения · {count} деталей · {fittings.length}{" "}
                    позиций фурнитуры
                  </div>
                </>
              )}
            </>
          )}
        </section>
        <div key={i.id} className="controls">
          <StockPanel model={model} set={set} items={items} />
          <h3>Габариты корпуса</h3>
          <div className="group">
            {numberField(
              "Ширина",
              i.width,
              (width) => change({ ...i, width }),
              150,
            )}
            {numberField("Высота", p.height, (height) => set({ height }), 150)}
            {numberField(
              "Глубина",
              i.depth,
              (depth) => change({ ...i, depth }),
              100,
            )}
          </div>
          <div className="group">
            {numberField(
              "Цоколь",
              p.plinth,
              (plinth) => set({ plinth }),
              0,
              400,
            )}
            {choice(
              "Корпус",
              String(p.body),
              { "12": "12 мм", "16": "16 мм", "18": "18 мм" },
              (v) =>
                set({
                  body: +v,
                  inside: catalog[p.inside] ? "Дуб натуральный" : p.inside,
                }),
            )}
            {choice(
              "Фасад",
              String(p.front),
              {
                "12": "12 мм",
                "16": "16 мм",
                "18": "18 мм",
                "19": "19 мм",
                "22": "22 мм",
              },
              (v) =>
                set({
                  front: +v,
                  outside: catalog[p.outside] ? "Шалфей" : p.outside,
                }),
            )}
          </div>
          <h3>Наполнение и двери</h3>
          <div className="group">
            {!fill &&
              !p.rod &&
              numberField(
                "Полки",
                p.shelves,
                (shelves) => set({ shelves, shelfHeights: undefined }),
                0,
                12,
              )}
            {s.kind !== "wall" &&
              numberField(
                "Ящики",
                p.drawers ?? 0,
                (drawers) =>
                  set({
                    drawers,
                    partition: drawers ? undefined : p.partition,
                  }),
                0,
                6,
              )}
            {choice(
              "Двери",
              String(p.doors),
              { "0": "Нет", "1": "Одна", "2": "Две" },
              (v) => set({ doors: Number(v) as 0 | 1 | 2 }),
            )}
          </div>
          {fill && (
            <small>
              Ящики занимают всю высоту. Добавьте дверь для полок сверху.
            </small>
          )}
          {p.doors === 1 &&
            choice(
              "Петли",
              p.hinge ?? "left",
              { left: "Слева", right: "Справа" },
              (hinge) => set({ hinge }),
            )}
          {!p.drawers && !p.rod && (
            <label>
              <input
                type="checkbox"
                checked={p.partition !== undefined}
                onChange={(e) =>
                  set({
                    partition: e.target.checked
                      ? Math.round((i.width - p.body) / 2)
                      : undefined,
                  })
                }
              />{" "}
              Перегородка
            </label>
          )}
          {p.partition !== undefined &&
            numberField(
              "От левого края",
              result.partitionAt ?? p.partition,
              (partition) => set({ partition }),
              0,
              i.width,
            )}
          {s.kind === "wardrobe" && (
            <label>
              <input
                type="checkbox"
                checked={!!p.rod}
                onChange={(e) =>
                  set({ rod: e.target.checked, partition: undefined })
                }
              />{" "}
              Штанга и верхняя полка
            </label>
          )}
          {!p.rod && result.shelvesAt.length > 0 && (
            <details>
              <summary>Высоты полок от пола</summary>
              <div className="group">
                {result.shelvesAt.map((y, k) =>
                  numberField(
                    "Полка " + (k + 1),
                    y,
                    (n) =>
                      set({
                        shelfHeights: result.shelvesAt.map((v, j) =>
                          j === k ? n : v,
                        ),
                      }),
                    0,
                    p.height,
                  ),
                )}
              </div>
            </details>
          )}
          <h3>Отделка</h3>
          <small>
            Быстрый выбор из 9 образцов и 6 базовых цветов. Ручная смена толщины
            сбрасывает декор.
          </small>
          {decor("inside")}
          {decor("outside")}
          {choice(
            "Блеск фасада в 3D",
            p.sheen ?? "silk",
            { matte: "Матовый", silk: "Сатин", gloss: "Глянцевый" },
            (sheen) => set({ sheen }),
          )}
          <details>
            <summary>Зазоры фасадов</summary>
            <div className="group">
              {(Object.keys(gaps) as (keyof typeof gaps)[]).map((k) =>
                numberField(
                  {
                    top: "Сверху",
                    bottom: "Снизу",
                    left: "Слева",
                    right: "Справа",
                    between: "Между",
                  }[k],
                  gaps[k],
                  (v) => set({ gaps: { ...gaps, [k]: v } }),
                  0,
                  30,
                ),
              )}
            </div>
          </details>
          <h3>Фурнитура</h3>
          {!!p.doors &&
            choice("Система петель", hinges, HINGE_SYSTEMS, (v) =>
              hardware({ hinges: v, hingeSku: undefined }),
            )}
          {!!p.doors &&
            !!articles.length &&
            choice(
              "Артикул",
              hw.hingeSku ?? articles[0],
              Object.fromEntries(articles.map((v) => [v, v])),
              (hingeSku) => hardware({ hingeSku }),
            )}
          {!!p.drawers && (
            <>
              {choice("Направляющие", system, DRAWER_SYSTEMS, (drawers) =>
                set({ hardware: { ...hw, drawers }, slideLength: undefined }),
              )}
              {choice(
                "Длина направляющих",
                String(p.slideLength ?? 0),
                {
                  "0": "Авто · " + (result.drawers?.slide ?? "—") + " мм",
                  ...Object.fromEntries(
                    DRAWER_SYSTEMS[system].lengths.map((n) => [n, n + " мм"]),
                  ),
                },
                (v) => set({ slideLength: +v || undefined }),
              )}
            </>
          )}
          {!!result.shelvesAt.length &&
            choice(
              "Полкодержатели",
              hw.shelves ??
                (Object.keys(SHELF_SUPPORTS)[0] as keyof typeof SHELF_SUPPORTS),
              SHELF_SUPPORTS,
              (shelves) => hardware({ shelves }),
            )}
          {choice("Стяжки", p.joint ?? "minifix", CABINET_JOINTS, (joint) =>
            set({ joint }),
          )}
          {choice("Подсветка", p.led ?? "none", CABINET_LEDS, (led) =>
            set({ led }),
          )}
        </div>
      </div>
    </div>
  );
}
