import { Field } from "../services/number-field";
import { Segmented } from "./constructor-shell";
import type { KitchenResult, KitchenSpec } from "../services/kitchen-builder";
import {
  defaults,
  extrasSummary,
  type Extras,
} from "../services/kitchen-extras";

export function ExtrasPanel({
  spec,
  result,
  set,
}: {
  spec: KitchenSpec;
  result: KitchenResult;
  set: (patch: Partial<KitchenSpec>) => void;
}) {
  const e = { ...defaults, ...spec.extras };
  const change = (patch: Partial<Extras>) =>
    set({ extras: { ...e, ...patch } });
  const totals = extrasSummary(result.runs, result.extras);
  const light = spec.topLed || e.insideLed || e.plinthLed;
  const field = (
    key:
      | "upper"
      | "middle"
      | "recess"
      | "slotWidth"
      | "slotDepth"
      | "indent"
      | "watts",
    label: string,
  ) => (
    <Field
      label={label}
      value={e[key]}
      onChange={(v) => change({ [key]: v })}
    />
  );
  const zone = (
    label: string,
    checked: boolean,
    fn: (next: boolean) => void,
  ) => (
    <label className="flex items-center gap-3 py-2 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => fn(event.target.checked)}
        className="size-4 accent-[var(--accent)]"
      />
      {label}
    </label>
  );
  return (
    <>
      <section className="rounded-2xl border border-[var(--line)] px-3 pb-3">
        <Segmented
          label="Нижние фасады"
          value={e.gola ? 1 : 0}
          options={[
            { value: 0, label: "Ручки" },
            { value: 1, label: "GOLA L + S" },
          ]}
          onChange={(v) => change({ gola: v === 1 })}
        />
        {(e.gola || totals.l > 0) && (
          <>
            <div className="mb-3 flex items-center gap-3 rounded-xl bg-[var(--surface-strong)] p-3 text-xs leading-5">
              <svg
                viewBox="0 0 74 94"
                width="74"
                height="94"
                className="shrink-0"
                aria-label="Зазоры в разрезе"
              >
                <path
                  fill="#c9b69f"
                  d="M0 0h70v8H0zM45 28h15v26H45zM45 75h15v19H45z"
                />
                <path
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="3"
                  d="M46 11H25V28M46 55H25V74H46"
                />
                <text x="5" y="25">
                  L
                </text>
                <text x="5" y="69">
                  S
                </text>
              </svg>
              <p>
                Верхний L под столешницей. Промежуточный S между ящиками.
                Введите чистые зазоры по чертежу своего профиля.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {field("upper", "Зазор L, мм")}
              {field("middle", "Зазор S, мм")}
              {field("recess", "Глубина, мм")}
            </div>
            <Segmented
              label="Отделка профиля"
              value={e.finish}
              options={["Чёрный", "Алюминий", "Бронза"].map((value) => ({
                value,
                label: value,
              }))}
              onChange={(finish) => change({ finish })}
            />
            <p className="text-sm font-medium">
              L · {totals.l} м　 S · {totals.s} м
            </p>
            <p className="mt-2 text-xs leading-5 text-amber-800">
              В карточке блока можно изменить выбор. Для прямых тумб с дверями,
              мойкой, карго и ящиками. На остальных блоках остаются ручки.
              Сечения условные. До проверки вырезов и крепления царг доступна
              предварительная печать без передачи GOLA в распил.
            </p>
          </>
        )}
      </section>
      <section className="rounded-2xl border border-[var(--line)] p-3">
        <h3 className="mb-1 font-medium">Подсветка LED</h3>
        {zone("Под навесными · врезная", !!spec.topLed, (topLed) =>
          set({ topLed }),
        )}
        {spec.topLed && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {field("slotWidth", "Ширина паза, мм")}
              {field("slotDepth", "Глубина паза, мм")}
              {field("indent", "От фасада, мм")}
            </div>
            <p className="py-2 text-xs text-[var(--muted)]">
              Снизу дна, кроме вытяжки. Отступ до ближнего края паза.
            </p>
          </>
        )}
        {zone("Цоколь · накладная", e.plinthLed, (plinthLed) =>
          change({ plinthLed }),
        )}
        {zone("Внутри шкафов · накладная", e.insideLed, (insideLed) =>
          change({ insideLed }),
        )}
        {e.insideLed && (
          <p className="text-xs leading-5 text-[var(--muted)]">
            Под крышкой навесных шкафов и пеналов с полками, кроме сушки и
            вытяжки.
          </p>
        )}
        {light && (
          <>
            <Segmented
              label="Цветовая температура"
              value={e.kelvin}
              options={[3000, 4000, 6000].map((value) => ({
                value,
                label: value + " К",
              }))}
              onChange={(kelvin) => change({ kelvin })}
            />
            {field("watts", "Мощность ленты, Вт/м")}
            <p className="mt-3 text-sm font-medium">
              {totals.meters} м · {totals.watts} Вт
            </p>
            <p className="text-xs leading-5">
              {totals.power
                ? "Питание от " +
                  totals.power +
                  " Вт с запасом 20%. Сверьте напряжение, выводы и схему подключения."
                : "Нет подходящих блоков для этой подсветки."}
            </p>
          </>
        )}
      </section>
      {result.runs.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer">
            Отрезки по блокам · {result.runs.length}
          </summary>
          {result.runs.map((r, i) => (
            <div
              key={i}
              className="flex justify-between border-b border-[var(--line)] py-2"
            >
              <span>
                {r.code} · {r.zone}
              </span>
              <span>{r.length} мм</span>
            </div>
          ))}
        </details>
      )}
    </>
  );
}
