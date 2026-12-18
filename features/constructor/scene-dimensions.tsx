"use client";
import { useState, useMemo } from "react";
import {
  ResizeConflict,
  axes,
  linkedPart,
  type ModuleRef,
  type Size,
} from "./linked-dimensions";

const labels = { width: "Ширина", height: "Высота", depth: "Глубина" };
type Props = {
  module: ModuleRef;
  thickness: number;
  selected: string | null;
  setSelected: (title: string | null) => void;
  hint: string;
  apply: (size: Size, fromPart: boolean) => string | void;
};
export function SceneDimensions(props: Props) {
  const { module: m, selected, setSelected } = props;
  return selected === null ? (
    <button
      type="button"
      className="absolute top-24 right-3 rounded-full bg-white/95 px-3 py-2 text-xs font-semibold shadow-sm"
      onClick={() => setSelected("")}
    >
      Размеры 3D
    </button>
  ) : (
    <Fields
      key={JSON.stringify([
        m.code,
        selected,
        m.spec.width,
        m.spec.height,
        m.spec.depth,
      ])}
      {...props}
    />
  );
}
function Fields({
  module: m,
  selected,
  setSelected,
  thickness,
  hint,
  apply,
}: Props) {
  const s = m.spec;
  const title = (selected ?? "").replace(/ · №\d+.*$/, "");
  const part = useMemo(
    () => linkedPart(m, title, thickness),
    [m, title, thickness],
  );
  const [byPart, mode] = useState(!!part?.links.length);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [message, report] = useState("");
  const next: Size = { width: s.width, height: s.height, depth: s.depth };
  const fields =
    byPart && part
      ? part.links.map((l) => ({
          ...l,
          label: l.field === "length" ? "Длина" : "Ширина",
        }))
      : axes.map((axis) => ({
          axis,
          scale: 1,
          value: s[axis],
          field: axis,
          label: labels[axis],
        }));
  for (const { axis, value, scale, field } of fields) {
    if (draft[field] !== undefined)
      next[axis] =
        Math.round((s[axis] + (+draft[field] - value) * scale) * 10) / 10;
  }
  const valid =
    axes.every(
      (a) => Number.isInteger(next[a]) && next[a] >= 100 && next[a] <= 6000,
    ) && fields.every((f) => +(draft[f.field] ?? f.value) > 0);
  const changed = axes.some((a) => next[a] !== s[a]);
  const submit = () => {
    if (!valid || !changed) return;
    if (byPart && part) {
      const actual = part.probe(next);
      if (
        !actual ||
        part.links.some((l) => actual[l.field] !== +(draft[l.field] ?? l.value))
      ) {
        report(
          "Размер не получается при этих ограничениях. Измените габариты корпуса.",
        );
        return;
      }
    }
    let issue: string | void;
    try {
      issue = apply(next, byPart);
    } catch (e) {
      if (e instanceof ResizeConflict) {
        report(e.message);
        return;
      }
      throw e;
    }
    if (issue) report(issue);
    else {
      setDraft({});
      setSelected("");
    }
  };
  return (
    <section
      className="absolute inset-x-2 bottom-2 z-10 mx-auto max-h-[48%] max-w-md overflow-y-auto rounded-2xl bg-white/95 p-3 text-xs leading-4 text-stone-800 shadow-lg"
      aria-label="Размеры на модели"
    >
      <div className="flex items-center gap-2">
        <strong className="min-w-0 flex-1 truncate">
          {m.code} ·{" "}
          {title
            ? (byPart && part?.links.length ? "Деталь · " : "Корпус · ") +
              title.split(": ").at(-1)
            : "Выберите деталь на модели"}
        </strong>
        {!!part?.links.length && (
          <button
            type="button"
            className="text-[var(--accent)] underline"
            onClick={() => {
              mode(!byPart);
              setDraft({});
              report("");
            }}
          >
            {byPart ? "К габаритам" : "По детали"}
          </button>
        )}
        <button
          type="button"
          aria-label="Закрыть размеры"
          className="rounded-full px-2 py-1 text-lg"
          onClick={() => setSelected(null)}
        >
          ×
        </button>
      </div>
      <div className="mt-1 flex items-end gap-1.5">
        {fields.map((f) => (
          <label className="min-w-0 flex-1" key={f.field}>
            {f.label}
            <input
              type="number"
              step={byPart ? 0.1 : 1}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm tabular-nums"
              value={draft[f.field] ?? f.value}
              onChange={(e) => {
                setDraft({ ...draft, [f.field]: e.target.value });
                report("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  submit();
                }
              }}
            />
          </label>
        ))}
        <button
          type="button"
          disabled={!changed || !valid}
          onClick={submit}
          className="rounded-xl bg-[var(--accent)] px-3 py-2 text-white disabled:opacity-50"
        >
          Применить
        </button>
      </div>
      <p className="mt-1.5 font-medium tabular-nums">
        {valid
          ? "Корпус · " + axes.map((a) => next[a]).join(" × ") + " мм"
          : "Габариты корпуса должны быть целыми, от 100 до 6000 мм."}
      </p>
      <p className="text-stone-600">
        {selected?.includes(" · №")
          ? "Расчёт по исходной детали до ручной правки. "
          : ""}
        {hint}
      </p>
      {message && (
        <p className="text-red-700" role="alert">
          {message}
        </p>
      )}
    </section>
  );
}
