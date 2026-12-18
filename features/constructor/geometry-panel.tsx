"use client";
import { useState } from "react";
import {
  defaults,
  layout,
  type Edit,
  type Source,
  type Gaps,
  type GeometrySettings,
} from "../services/part-geometry";

const input =
  "mt-1 block w-full min-w-0 rounded-lg border border-[var(--line)] bg-white p-2 text-sm tabular-nums";
const button =
  "rounded-full bg-[var(--accent)] px-4 py-2 text-white disabled:opacity-40";
const labels = {
  left: "Слева",
  right: "Справа",
  top: "Сверху",
  bottom: "Снизу",
  between: "Между",
};
type Props = {
  openLinked?: (name: string) => void;
  inherited?: Gaps;
  settings: GeometrySettings;
  set: (patch: GeometrySettings) => void;
  sources: Source[];
  stale: { key: string }[];
  drawerCount?: number;
  hideGaps?: boolean;
  global?: boolean;
};
function GapFields({
  settings,
  set,
  inherited,
}: Pick<Props, "settings" | "set" | "inherited">) {
  const [g, update] = useState(settings.gaps ?? inherited ?? defaults);
  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-3 gap-2">
        {(Object.keys(labels) as (keyof Gaps)[]).map((k) => (
          <label key={k}>
            {labels[k]}
            <input
              type="number"
              min="0"
              max="30"
              step="0.1"
              className={input}
              value={isNaN(g[k]) ? "" : g[k]}
              onChange={(e) => update({ ...g, [k]: e.target.valueAsNumber })}
            />
          </label>
        ))}
      </div>
      <div className="flex gap-3">
        <button
          type="button"
          className={button}
          disabled={Object.values(g).some(
            (x) => !(x >= 0 && x <= 30 && Number.isInteger(x * 10)),
          )}
          onClick={() => set({ gaps: g })}
        >
          {settings.gaps && JSON.stringify(settings.gaps) === JSON.stringify(g)
            ? "Зазоры применены"
            : "Применить зазоры"}
        </button>
        <button
          type="button"
          onClick={() => {
            update(inherited ?? defaults);
            set({ gaps: undefined });
          }}
        >
          Сбросить
        </button>
      </div>
      <p className="text-[var(--muted)]">
        Для прямых распашных дверей и ящиков. Зазоры GOLA и настройки отдельных
        блоков имеют приоритет.
      </p>
    </div>
  );
}
function Detail({
  source: s,
  save,
  gap,
}: {
  source: Source;
  save: (e?: Edit) => void;
  gap: number;
}) {
  const [d, change] = useState<Edit>(
    s.edit ?? { length: s.length, width: s.width, gap, rows: "", columns: "" },
  );
  let cells: ReturnType<typeof layout> = [],
    error = "";
  try {
    cells = layout(d, s.facade);
  } catch (e) {
    error = String((e as Error).message);
  }
  const field = (key: "length" | "width" | "gap", label: string) => (
    <label>
      {label}
      <input
        type="number"
        step="0.1"
        className={input}
        value={isNaN(d[key]) ? "" : d[key]}
        onChange={(e) => change({ ...d, [key]: e.target.valueAsNumber })}
      />
    </label>
  );
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2">
        {field("length", s.facade ? "Высота" : "Длина")}
        {field("width", "Ширина")}
      </div>
      {s.facade && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <label>
              Ряды снизу
              <input
                className={input}
                value={d.rows}
                placeholder="250 *"
                onChange={(e) => change({ ...d, rows: e.target.value })}
              />
            </label>
            <label>
              Столбцы слева
              <input
                className={input}
                value={d.columns}
                placeholder="* *"
                onChange={(e) => change({ ...d, columns: e.target.value })}
              />
            </label>
          </div>
          <p>
            Размеры через пробел. Например, 250 * оставит снизу 250 мм, * *
            разделит поровну. Пустое поле — без деления.
          </p>
          {field("gap", "Зазор между частями")}
        </>
      )}
      {error ? (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      ) : (
        <>
          <svg
            aria-label="Раскладка детали"
            className="h-40 w-full rounded-xl bg-stone-100 p-3"
            viewBox={`0 0 ${d.width} ${d.length}`}
          >
            {cells.map((c) => (
              <g key={c.label}>
                <rect
                  x={c.x}
                  y={d.length - c.y - c.length}
                  width={c.width}
                  height={c.length}
                  fill="#efc19d"
                  stroke="#854729"
                  vectorEffect="non-scaling-stroke"
                />
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={Math.min(
                    c.width / 9,
                    c.length / 4,
                    Math.max(d.width, d.length) / 12,
                  )}
                  x={c.x + c.width / 2}
                  y={d.length - c.y - c.length / 2}
                >
                  {c.label}
                </text>
              </g>
            ))}
          </svg>
          <div className="max-h-32 overflow-auto tabular-nums">
            {cells.map((c) => (
              <div key={c.label}>
                {c.label} · {c.length} × {c.width} мм
              </div>
            ))}
          </div>
        </>
      )}
      <p className="text-[var(--muted)]">
        Правка одной детали не двигает соседние. У распашных створок отдельные
        оси. Части одного ящика выдвигаются вместе. Для прямых дверей выберите
        петлю с известной схемой. Если присадку нельзя пересчитать, деталь
        останется эскизом.
      </p>
      <div className="flex gap-3">
        <button
          className={button}
          type="button"
          disabled={
            !!error ||
            (!s.edit &&
              cells.length === 1 &&
              d.width === s.width &&
              d.length === s.length)
          }
          onClick={() =>
            save(
              cells.length === 1 && d.width === s.width && d.length === s.length
                ? undefined
                : d,
            )
          }
        >
          Применить размер
        </button>
        {s.edit && (
          <button type="button" onClick={() => save()}>
            Восстановить
          </button>
        )}
      </div>
    </div>
  );
}
export function GeometryPanel({
  settings,
  set,
  sources,
  stale,
  openLinked,
  inherited,
  drawerCount,
  hideGaps,
  global,
}: Props) {
  const [key, choose] = useState("");
  const s = sources.find((x) => x.key === key) ?? sources[0];
  const reset = () => set({ geometry: undefined });
  return (
    <details className="min-w-0 rounded-2xl border border-[var(--line)] bg-white p-3 text-xs leading-5">
      <summary className="cursor-pointer text-sm font-semibold">
        {global
          ? "Зазоры кухни и общие детали"
          : "Размеры деталей и деление фасадов"}{" "}
        · мм
      </summary>
      <div className="mt-3 grid min-w-0 gap-3">
        {!hideGaps && (
          <GapFields
            inherited={inherited}
            key={JSON.stringify([settings.gaps, inherited])}
            settings={settings}
            set={set}
          />
        )}
        {drawerCount && drawerCount > 1 ? (
          <label>
            Высоты фасадов ящиков снизу вверх · {drawerCount} шт.
            <input
              key={String(settings.drawerRows)}
              className={input}
              placeholder={Array(drawerCount).fill("*").join(" ")}
              defaultValue={settings.drawerRows ?? ""}
              onBlur={(e) =>
                set({ drawerRows: e.target.value.trim() || undefined })
              }
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
            />
            От 100 мм, через пробел. * займёт остаток. Enter применит размеры и
            пересчитает направляющие. Общая высота коробов ограничена самым
            низким фасадом.
          </label>
        ) : null}
        {stale.length > 0 && (
          <div className="text-red-700">
            После изменения проекта потеряна привязка правок ({stale.length}).{" "}
            <button
              type="button"
              className="underline"
              onClick={() =>
                set({
                  geometry: Object.fromEntries(
                    Object.entries(settings.geometry ?? {}).filter(
                      ([k]) => !stale.some((x) => x.key === k),
                    ),
                  ),
                })
              }
            >
              Удалить неприменимые
            </button>
          </div>
        )}
        {s && (
          <>
            <label className="min-w-0">
              Деталь и исходный размер
              <select
                className={input}
                value={s.key}
                onChange={(e) => choose(e.target.value)}
              >
                {sources.map((x) => (
                  <option key={x.key} value={x.key}>
                    {x.edit ? "● " : ""}
                    {x.title} №{x.copy} · {x.length} × {x.width}
                  </option>
                ))}
              </select>
            </label>
            {openLinked && (
              <button
                type="button"
                onClick={() => openLinked(s.title)}
                className="rounded-lg border border-[var(--accent)] px-2 py-2 font-medium text-[var(--accent)]"
              >
                Изменить вместе с корпусом в 3D
              </button>
            )}
            <Detail
              key={s.key + JSON.stringify(s.edit)}
              source={s}
              gap={settings.gaps?.between ?? inherited?.between ?? 3}
              save={(e) => {
                const geometry = { ...settings.geometry };
                if (e) geometry[s.key] = e;
                else delete geometry[s.key];
                set({ geometry });
              }}
            />
          </>
        )}
        {Object.keys(settings.geometry ?? {}).length > 0 && (
          <button type="button" className="underline" onClick={reset}>
            Сбросить все правки деталей в разделе
          </button>
        )}
      </div>
    </details>
  );
}
