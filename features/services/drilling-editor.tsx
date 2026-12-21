"use client";
import { OperationsEditor } from "./operations-editor";
import { operationsOf, type Operation } from "./part-operations";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Box as BoxIcon,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy as CopyIcon,
  Link2,
  Maximize2,
  Minimize2,
  Plus,
  Trash2,
  Undo2,
  X,
} from "lucide-react";

import { useSiteCuttingPrices } from "@/features/cutting/site-prices-context";
import { formatPrice } from "@/lib/commerce";
import { priceDrilling } from "@/lib/drilling-price";
import { cn } from "@/lib/utils";
import {
  FIELD_LABELS,
  HARDWARE,
  SIDE_LABELS,
  hardwareHoles,
  hardwareWorkHoles,
  hasOwnPlaces,
  holesToDrillCounts,
  isLinkable,
  partnerHole,
  type ConnectorLink,
  movePlace,
  outsideHoles,
  placesAlong,
  type HardwareField,
  type HardwareItem,
  type HardwareKind,
  type PartHole,
  type PartSide,
} from "./drilling-hardware";
import {
  BEVEL_ANGLES,
  CORNERS,
  CORNER_LABELS,
  emptyMilling,
  hasMilling,
  LED_GROOVE,
  millingMeters,
  notchProblem,
  type PartCorner,
  type PartGroove,
  type PartMilling,
  type PartNotch,
  type PartSlot,
} from "./part-milling";
import { formatSitePrice } from "@/features/cutting/site-prices";
import { HardwarePicker } from "./drilling-picker";
import { ITEM_COLORS, PartDrawing } from "./drilling-drawing";
import {
  describeItem,
  drillingWarnings,
  hingeCountHint,
  hingeSummary,
  roleWarnings,
  isDrillingError,
  type DrillingWarning,
} from "./drilling-insights";
import { DrillingStart, type StartResult } from "./drilling-start";
import {
  cloneItems,
  holeTable,
  holeTableText,
  loadMyTemplates,
  saveMyTemplates,
  type CopyOptions,
  type MyTemplate,
} from "./drilling-pro";
import {
  CONNECTOR_MODELS,
  SHELF_PIN_MODELS,
  connectorModel,
} from "./connector-models";
import { HINGE_MODELS, HINGE_MOUNT_LABELS, hingeModel } from "./hinge-models";
import { decorFromLabel } from "./sheet-board";

// three.js грузится, только когда открыли 3D.
const Part3D = dynamic(() => import("./part-3d"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center rounded-xl bg-[#f3f0ea] text-[13px] text-[var(--muted)]">
      Строим 3D…
    </div>
  ),
});
import {
  PART_ROLES,
  PART_ROLE_HINTS,
  PART_ROLE_LABELS,
  edgeName,
  partTemplate,
  type PartRole,
} from "./drilling-templates";

const SIDES: PartSide[] = ["top", "right", "bottom", "left"];

const inputClass =
  "h-9 w-full min-w-0 rounded-lg border border-[color:var(--line)] bg-[var(--surface-strong)] px-2 text-[14px] text-[var(--foreground)] outline-none transition focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/15";

// Модель петли из каталога: чашка, крепёж и планка по её схеме.
function HingeModelPicker({
  item,
  onChange,
}: {
  item: HardwareItem;
  onChange: (patch: Partial<HardwareItem>) => void;
}) {
  const model = hingeModel(item.model);
  const brands = [...new Set(HINGE_MODELS.map((entry) => entry.brand))];
  return (
    <div className="grid gap-1.5 rounded-lg bg-[var(--surface)] px-2.5 py-2 text-[12px]">
      <label className="flex items-center gap-2">
        <span className="shrink-0 text-[var(--muted)]">Модель:</span>
        <select
          aria-label="Модель петли"
          className={cn(inputClass, "h-8 min-w-0 flex-1 text-[12px]")}
          value={item.model ?? ""}
          onChange={(event) => {
            const next = hingeModel(event.target.value);
            if (!next) {
              onChange({ model: undefined });
              return;
            }
            const c = item.indent - 17.5;
            onChange({
              model: next.id,
              // Край чашки вне допуска модели — ставим 4 мм (или ближе).
              indent:
                c < next.c[0] || c > next.c[1]
                  ? Math.min(Math.max(4, next.c[0]), next.c[1]) + 17.5
                  : item.indent,
              holes: [
                { ...item.holes[0], depth: next.cupDepth },
                item.holes[1] ?? { diameter: 3, depth: 5 },
              ],
            });
          }}
        >
          <option value="">Любая петля Ø35 — только чашка</option>
          {brands.map((brand) => (
            <optgroup key={brand} label={brand}>
              {HINGE_MODELS.filter((entry) => entry.brand === brand).map(
                (entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}, {HINGE_MOUNT_LABELS[entry.mount]}
                  </option>
                ),
              )}
            </optgroup>
          ))}
        </select>
      </label>
      {model ? (
        <>
          <p className="leading-5 text-[var(--muted)]">{hingeSummary(item)}</p>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={(item.holes[1]?.diameter ?? 0) > 0}
              onChange={(event) =>
                onChange({
                  holes: [
                    item.holes[0],
                    {
                      depth: item.holes[1]?.depth || 5,
                      diameter: event.target.checked ? 3 : 0,
                    },
                  ],
                })
              }
            />
            Кернения Ø3 под саморезы петли
          </label>
          {model.verified ? null : (
            <p className="leading-5 text-[#7c3a06]">
              Схему крепежа этой петли проверит технолог перед сверлением.
            </p>
          )}
        </>
      ) : (
        <p className="leading-5 text-[var(--muted)]">
          Выберите петлю из каталога — поставим отверстия под её крепёж и
          подскажем планку на боковину.
        </p>
      )}
    </div>
  );
}

// Дверь ↔ боковина: планки под петлю ставятся на выбранные детали и
// дальше идут за петлями.
// Боковины под планки нет в этом заказе — скажите почему, чтобы
// неполный заказ был виден технологу.
const PARTNER_LABELS = {
  made: "Боковина уже есть",
  self: "Планки сверлю сам",
  later: "Добавлю позже",
} as const;

function PartnerChoice({
  value,
  onChange,
}: {
  value: HardwareItem["partner"];
  onChange: (value: HardwareItem["partner"]) => void;
}) {
  return (
    <div className="grid gap-1 text-[12px]">
      <span className="text-[var(--muted)]">
        Боковины под планки нет в этом заказе?
      </span>
      <div className="flex flex-wrap gap-1">
        {(Object.keys(PARTNER_LABELS) as (keyof typeof PARTNER_LABELS)[]).map(
          (key) => (
            <button
              key={key}
              type="button"
              aria-pressed={value === key}
              onClick={() => onChange(value === key ? undefined : key)}
              className={cn(
                "rounded-full border px-2.5 py-1 transition-colors",
                value === key
                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "border-[color:var(--line)] hover:border-[var(--foreground)]",
              )}
            >
              {PARTNER_LABELS[key]}
            </button>
          ),
        )}
      </div>
    </div>
  );
}

function LinkPlates({
  targets,
  onApply,
}: {
  targets: DrillingCopyTarget[];
  onApply: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [ids, setIds] = useState<Set<string>>(
    () =>
      new Set(
        targets
          .filter((target) => target.role === "side")
          .map((target) => target.id),
      ),
  );
  const sorted = [...targets].sort(
    (a, b) => Number(b.role === "side") - Number(a.role === "side"),
  );
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="justify-self-start rounded-lg border border-dashed border-[var(--accent)]/60 px-2.5 py-1.5 text-[12px] font-semibold text-[var(--accent)] hover:border-[var(--accent)]"
      >
        Поставить планки на боковину…
      </button>
    );
  }
  return (
    <div className="grid gap-1.5 rounded-lg border border-[var(--accent)]/40 px-2.5 py-2 text-[12px]">
      <p className="font-semibold">На какую деталь ставить планки?</p>
      <div className="grid max-h-40 gap-0.5 overflow-y-auto">
        {sorted.map((target) => (
          <label
            key={target.id}
            className="flex items-center gap-2 rounded px-1 py-1 hover:bg-[var(--surface)]"
          >
            <input
              type="checkbox"
              checked={ids.has(target.id)}
              onChange={() =>
                setIds((current) => {
                  const next = new Set(current);
                  if (next.has(target.id)) next.delete(target.id);
                  else next.add(target.id);
                  return next;
                })
              }
            />
            <span className="min-w-0 flex-1 truncate">
              {target.title || "Деталь"}{" "}
              <span className="text-[var(--muted)]">
                {target.size}
                {target.role === "side" ? " · боковина" : ""}
              </span>
            </span>
          </label>
        ))}
      </div>
      <p className="leading-5 text-[var(--muted)]">
        Планки встанут на передний край, на тех же местах, что петли. Если дверь
        ниже или выше боковины — поправьте «от угла» на боковине.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={ids.size === 0}
          onClick={() => {
            onApply([...ids]);
            setOpen(false);
          }}
          className="rounded-lg bg-[var(--foreground)] px-3 py-1.5 font-semibold text-[var(--background)] disabled:opacity-40"
        >
          Поставить
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="px-2 text-[var(--muted)]"
        >
          Отмена
        </button>
      </div>
    </div>
  );
}

const LINK_WORDS: Partial<Record<HardwareKind, string>> = {
  confirmatEdge: "конфирматы",
  dowelEdge: "шканты",
  minifix: "эксцентрики",
  edgeFitting: "полкодержатели",
};

const fmtHole = (hole: { diameter: number; depth: number }) =>
  `Ø${String(hole.diameter).replace(".", ",")}${hole.depth > 0 ? ` × ${String(hole.depth).replace(".", ",")}` : " насквозь"}`;

// Крепёж в торец (конфирмат, шкант, эксцентрик, KINTAI) → выбрать
// боковину: ответные отверстия встают на неё сами и потом идут за
// крепежом.
function LinkConnector({
  item,
  targets,
  partWidth,
  role,
  onApply,
}: {
  item: HardwareItem;
  targets: DrillingCopyTarget[];
  /** Глубина этой детали («Ширина»), мм. */
  partWidth: number;
  role?: PartRole;
  onApply: (ids: string[], link: ConnectorLink) => void;
}) {
  const [open, setOpen] = useState(false);
  const sorted = [...targets].sort(
    (a, b) => Number(b.role === "side") - Number(a.role === "side"),
  );
  const [ids, setIds] = useState<Set<string>>(
    () =>
      new Set(
        targets
          .filter((target) => target.role === "side")
          .map((target) => target.id),
      ),
  );
  const [at, setAt] = useState<ConnectorLink["at"] | null>(
    role === "shelf" || item.kind === "edgeFitting" ? "height" : null,
  );
  const [height, setHeight] = useState(300);
  const firstTarget = sorted.find((target) => ids.has(target.id));
  // Обычно деталь стоит вровень с передним краем боковины: если она
  // уже, отступ от заднего края — разница.
  const defaultShift = Math.max(
    0,
    Math.round(((firstTarget?.width ?? partWidth) - partWidth) * 10) / 10,
  );
  const [shift, setShift] = useState<number | null>(null);
  const shiftValue = shift ?? defaultShift;
  const partner = partnerHole(item);
  const words = LINK_WORDS[item.kind] ?? "крепёж";

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 justify-self-start rounded-lg border border-dashed border-[var(--accent)]/60 px-2.5 py-1.5 text-[12px] font-semibold text-[var(--accent)] hover:border-[var(--accent)]"
      >
        <Link2 className="size-3.5" />
        Куда прикручивается? Поставить ответ на боковину…
      </button>
    );
  }
  const chip = (value: ConnectorLink["at"], label: string) => (
    <button
      type="button"
      onClick={() => setAt(value)}
      aria-pressed={at === value}
      className={cn(
        "rounded-full border px-2.5 py-1 text-[12px] transition",
        at === value
          ? "border-[var(--accent)] bg-[var(--accent)] font-semibold text-white"
          : "border-[color:var(--line)] hover:border-[var(--accent)]",
      )}
    >
      {label}
    </button>
  );
  return (
    <div className="drill-rise grid gap-2 rounded-xl border border-[var(--accent)]/40 bg-[var(--surface)] px-3 py-2.5 text-[12px]">
      <p className="text-[13px] font-semibold">
        1. К какой боковине прикручиваются {words}?
      </p>
      {sorted.length ? (
        <div className="grid max-h-36 gap-0.5 overflow-y-auto">
          {sorted.map((target) => (
            <label
              key={target.id}
              className="flex items-center gap-2 rounded px-1 py-1 hover:bg-[var(--surface-strong)]"
            >
              <input
                type="checkbox"
                checked={ids.has(target.id)}
                onChange={() =>
                  setIds((current) => {
                    const next = new Set(current);
                    if (next.has(target.id)) next.delete(target.id);
                    else next.add(target.id);
                    return next;
                  })
                }
              />
              <span className="min-w-0 flex-1 truncate">
                {target.title || "Деталь"}{" "}
                <span className="text-[var(--muted)]">
                  {target.size}
                  {target.role === "side" ? " · боковина" : ""}
                </span>
              </span>
            </label>
          ))}
        </div>
      ) : null}
      <p className="text-[13px] font-semibold">
        2. Где эта деталь на боковине?
      </p>
      <div className="flex flex-wrap gap-1.5">
        {chip("bottom", "Внизу — это дно")}
        {chip("top", "Вверху — это крыша")}
        {chip("height", "На высоте — полка")}
      </div>
      {at === "height" ? (
        <div className="grid max-w-[16rem]">
          <NumberField
            label="От низа боковины до низа полки, мм"
            value={height}
            onChange={setHeight}
          />
        </div>
      ) : null}
      <div className="grid max-w-[16rem]">
        <NumberField
          label="От заднего края боковины, мм"
          value={shiftValue}
          onChange={setShift}
        />
      </div>
      <p className="leading-5 text-[var(--muted)]">
        {shiftValue > 0
          ? `Деталь уже боковины и стоит вровень с передним краем — отверстия сдвинутся на ${String(shiftValue).replace(".", ",")} мм от заднего края. `
          : "Деталь стоит вровень с задним краем боковины. "}
        На боковину встанет {fmtHole(partner)} в пласть внутри шкафа — на тех же
        местах, что {words} здесь.
        {item.kind === "edgeFitting"
          ? " Ось — в 6 мм от низа полки, как у KINTAI."
          : ""}{" "}
        Меняете {words} здесь — на боковине они переставляются сами.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={ids.size === 0 || !at}
          onClick={() => {
            if (!at) return;
            onApply([...ids], { at, height, shift: shiftValue });
            setOpen(false);
          }}
          className="rounded-lg bg-[var(--foreground)] px-3 py-1.5 font-semibold text-[var(--background)] disabled:opacity-40"
        >
          Поставить на боковину
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="px-2 text-[var(--muted)]"
        >
          Отмена
        </button>
      </div>
    </div>
  );
}

// Эксцентрик из каталога: его корпус, канал под шток и отступ.
function ConnectorModelPicker({
  item,
  onChange,
}: {
  item: HardwareItem;
  onChange: (patch: Partial<HardwareItem>) => void;
}) {
  const model = connectorModel(item.model);
  return (
    <div className="grid gap-1.5 rounded-lg bg-[var(--surface)] px-2.5 py-2 text-[12px]">
      <label className="flex items-center gap-2">
        <span className="shrink-0 text-[var(--muted)]">Модель:</span>
        <select
          aria-label="Модель эксцентрика"
          className={cn(inputClass, "h-8 min-w-0 flex-1 text-[12px]")}
          value={item.model ?? ""}
          onChange={(event) => {
            const next = connectorModel(event.target.value);
            onChange(
              next
                ? {
                    model: next.id,
                    indent: next.indent,
                    holes: next.holes.map((hole) => ({ ...hole })),
                  }
                : {
                    model: undefined,
                    // После стяжки без канала (VB 35) — снова корпус и канал.
                    ...(item.holes.length < 2
                      ? {
                          holes: HARDWARE.minifix.defaults.holes.map(
                            (hole) => ({ ...hole }),
                          ),
                        }
                      : {}),
                  },
            );
          }}
        >
          <option value="">Свои размеры</option>
          {[...new Set(CONNECTOR_MODELS.map((entry) => entry.brand))].map(
            (brand) => (
              <optgroup key={brand} label={brand}>
                {CONNECTOR_MODELS.filter((entry) => entry.brand === brand).map(
                  (entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
                    </option>
                  ),
                )}
              </optgroup>
            ),
          )}
        </select>
      </label>
      {model ? (
        <p className="leading-5 text-[var(--muted)]">
          Корпус Ø{fmtMm(model.holes[0].diameter)} глубина{" "}
          {fmtMm(model.holes[0].depth)}, {fmtMm(model.indent)} мм от края
          {model.holes[1]
            ? `, канал Ø${fmtMm(model.holes[1].diameter)} на ${fmtMm(model.holes[1].depth)} мм в торец`
            : ", в торец не сверлим"}
          . В боковину: Ø{fmtMm(model.partner.diameter)} ×{" "}
          {fmtMm(model.partner.depth)}. Для плиты{" "}
          {model.thickness[0] === model.thickness[1]
            ? fmtMm(model.thickness[0])
            : `${fmtMm(model.thickness[0])}–${fmtMm(model.thickness[1])}`}{" "}
          мм.
          {model.verified
            ? " Размеры — из схемы крепежа цеха в Базисе."
            : " Размеры проверит технолог."}
        </p>
      ) : null}
    </div>
  );
}

const fmtMm = (value: number) => String(value).replace(".", ",");

// Места по одному: петлю можно отодвинуть от полки, не трогая остальные.
function PlacesEditor({
  item,
  length,
  width,
  onChange,
}: {
  item: HardwareItem;
  length: number;
  width: number;
  onChange: (patch: Partial<HardwareItem>) => void;
}) {
  const places = placesAlong(item, length, width);
  return (
    <div className="grid gap-1.5 rounded-lg bg-[var(--surface)] px-2.5 py-2 text-[12px]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[var(--muted)]">
          Каждое место, мм от начала края
          {item.places ? " — расставлены вручную" : ""}
        </span>
        {item.places ? (
          <button
            type="button"
            onClick={() => onChange({ places: undefined })}
            className="shrink-0 underline underline-offset-2"
          >
            Расставить ровно
          </button>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {places.map((place, index) => (
          <label key={index} className="grid gap-0.5">
            <span className="text-[11px] text-[var(--muted)]">{index + 1}</span>
            <input
              type="number"
              inputMode="decimal"
              aria-label={`Место ${index + 1}, мм от начала края`}
              className={cn(inputClass, "h-8 w-[4.5rem] text-[13px]")}
              defaultValue={Math.round(place * 10) / 10}
              key={`${index}:${place}`}
              onBlur={(event) => {
                const next = Number(event.target.value.replace(",", "."));
                if (!Number.isFinite(next) || next === place) return;
                onChange(movePlace(item, length, width, index, next));
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
          </label>
        ))}
      </div>
    </div>
  );
}

// Поменяли «сколько» или «от угла» — места снова встают ровно, ручные
// сдвиги сбрасываются.
function patchItem(
  item: HardwareItem,
  patch: Partial<HardwareItem>,
): HardwareItem {
  const next = { ...item, ...patch };
  if (
    !("places" in patch) &&
    ("count" in patch || "offset" in patch) &&
    next.places
  ) {
    delete next.places;
  }
  // Кернения направляющей из каталога — для её длины и первого отступа:
  // поменяли длину или отступ — снова по сетке 32 мм.
  if (
    !("depths" in patch) &&
    ("spacing" in patch || "indent" in patch) &&
    next.depths
  ) {
    delete next.depths;
  }
  return next;
}

// Полкодержатели из каталога: глубина в боковину и что сверлят на полке.
function ShelfPinPicker({
  item,
  onChange,
}: {
  item: HardwareItem;
  onChange: (patch: Partial<HardwareItem>) => void;
}) {
  const current = SHELF_PIN_MODELS.find(
    (entry) =>
      entry.hole.diameter === item.holes[0]?.diameter &&
      entry.hole.depth === item.holes[0]?.depth,
  );
  return (
    <div className="grid gap-1.5 rounded-lg bg-[var(--surface)] px-2.5 py-2 text-[12px]">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="shrink-0 text-[var(--muted)]">Какие:</span>
        {SHELF_PIN_MODELS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-pressed={current?.id === entry.id}
            onClick={() =>
              onChange({
                holes: [{ ...entry.hole }],
                indent: entry.indent,
                spacing: entry.spacing,
              })
            }
            className={cn(
              "min-h-7 rounded-full border px-2.5 py-1 leading-4 transition",
              current?.id === entry.id
                ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                : "border-[color:var(--line)] hover:border-[var(--accent)]",
            )}
          >
            {entry.name}
          </button>
        ))}
      </div>
      {current ? (
        <p className="leading-5 text-[var(--muted)]">
          В боковину Ø{fmtMm(current.hole.diameter)} ×{" "}
          {fmtMm(current.hole.depth)}, {fmtMm(current.indent)} мм от края, шаг{" "}
          {fmtMm(current.spacing)} — {current.source}.
          {current.shelfNote ? ` ${current.shelfNote}` : ""}
        </p>
      ) : null}
    </div>
  );
}

// Ходовые размеры из каталога: межосевое ручек и длины направляющих.
const HANDLE_SPACINGS = [64, 96, 128, 160, 192, 224, 256, 320];
const SLIDE_LENGTHS = [250, 300, 350, 400, 450, 500, 550];

function QuickSizes({
  label,
  values,
  current,
  onPick,
  note,
}: {
  label: string;
  values: number[];
  current: number;
  onPick: (value: number) => void;
  note?: string;
}) {
  return (
    <div className="grid gap-1.5 rounded-lg bg-[var(--surface)] px-2.5 py-2 text-[12px]">
      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 text-[var(--muted)]">{label}</span>
        {values.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => onPick(value)}
            aria-pressed={current === value}
            className={cn(
              "h-7 rounded-full border px-2.5 transition",
              current === value
                ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                : "border-[color:var(--line)] hover:border-[var(--accent)]",
            )}
          >
            {value}
          </button>
        ))}
      </div>
      {note ? <p className="leading-5 text-[var(--muted)]">{note}</p> : null}
    </div>
  );
}

function NumberField({
  label,
  title,
  value,
  onChange,
  onFocus,
  onBlur,
  step = 1,
  help,
  field,
  invalid = false,
}: {
  label: string;
  title?: string;
  value: number;
  onChange: (value: number) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  /** Шаг стрелок ↑↓ (с Shift — в 10 раз больше). */
  step?: number;
  /** Кнопка «?» у подписи: что это за размер. */
  help?: { open: boolean; onToggle: () => void };
  /** Имя поля для кнопки «Исправить» у предупреждения. */
  field?: string;
  /** В поле ошибка: красная рамка. */
  invalid?: boolean;
}) {
  const [text, setText] = useState(String(value));
  const [shown, setShown] = useState(value);

  // Значение поменяли снаружи — показываем его, свой ввод не трогаем.
  if (shown !== value) {
    setShown(value);
    if (Number(text) !== value) setText(String(value));
  }

  return (
    <div className="grid min-w-0 gap-1 text-[11px] text-[var(--muted)]">
      <span className="flex min-w-0 items-end gap-1" title={title}>
        <span className="leading-tight">{label}</span>
        {help ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              help.onToggle();
            }}
            aria-label={`Что такое «${label}»`}
            aria-expanded={help.open}
            className={cn(
              "flex size-4 shrink-0 items-center justify-center rounded-full border text-[10px] leading-none font-bold transition",
              help.open
                ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                : "border-[color:var(--line)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--accent)]",
            )}
          >
            ?
          </button>
        ) : null}
      </span>
      <input
        aria-label={label}
        aria-invalid={invalid || undefined}
        data-field={field}
        className={cn(
          inputClass,
          invalid &&
            "border-[#b42318] bg-[#fef3f2] focus:border-[#b42318] focus:ring-[#b42318]/15",
        )}
        value={text}
        inputMode="decimal"
        onFocus={(event) => {
          event.currentTarget.select();
          onFocus?.();
        }}
        onBlur={onBlur}
        onKeyDown={(event) => {
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
          event.preventDefault();
          const delta =
            (event.key === "ArrowUp" ? 1 : -1) *
            step *
            (event.shiftKey ? 10 : 1);
          const next = Math.max(0, Math.round((value + delta) * 10) / 10);
          setText(String(next));
          onChange(next);
        }}
        onChange={(event) => {
          const next = event.target.value.replace(",", ".");
          setText(next);
          const parsed = Number(next);
          if (next.trim() !== "" && Number.isFinite(parsed) && parsed >= 0) {
            onChange(parsed);
          }
        }}
      />
    </div>
  );
}

// Объяснение размера с маленькой картинкой: что именно мерить.
function FieldHelp({
  field,
  item,
  sideName,
}: {
  field: HardwareField;
  item: HardwareItem;
  sideName: string;
}) {
  const accent = "var(--accent)";
  const count = Math.max(1, Math.round(item.count));
  const text = (() => {
    switch (field) {
      case "count":
        return item.kind === "shelfPins"
          ? "Сколько отверстий в ряду. Они идут от первого с одинаковым шагом."
          : "Сколько мест вдоль края. Крайние стоят на отступе «От угла» с обеих сторон, остальные — ровно между ними.";
      case "offset":
        if (item.kind === "shelfPins")
          return "От угла детали вдоль края до центра первого отверстия. Дальше — с шагом.";
        if (count === 1)
          return "От угла детали вдоль края до центра отверстия. 0 — ровно посередине края.";
        return "От угла детали вдоль края до центра первого отверстия. С другого конца — столько же.";
      case "indent":
        return `От края «${sideName}» до центра отверстия: насколько отверстие отступает внутрь детали.`;
      case "spacing":
        return item.kind === "shelfPins"
          ? "Расстояние между соседними отверстиями. Обычно 32 мм."
          : "Расстояние между центрами двух отверстий (межосевое).";
    }
  })();
  // Картинка: деталь 120×64, край снизу, три отверстия.
  const holes = [28, 60, 92];
  const y = 46;
  return (
    <div className="drill-rise flex items-center gap-3 rounded-lg bg-[var(--surface)] p-2.5">
      <svg
        viewBox="0 0 132 76"
        className="h-[72px] w-[124px] shrink-0"
        aria-hidden
      >
        <rect
          x="6"
          y="6"
          width="120"
          height="56"
          rx="2"
          fill="#f3ece1"
          stroke="#b9a991"
        />
        <line x1="6" y1="62" x2="126" y2="62" stroke={accent} strokeWidth="3" />
        {holes.map((x) => (
          <circle
            key={x}
            cx={x}
            cy={y}
            r="4"
            fill="rgba(196,83,43,0.18)"
            stroke={accent}
            strokeWidth="1.4"
          />
        ))}
        {field === "offset" ? (
          <g stroke={accent} strokeWidth="1.4">
            <line x1="6" y1="70" x2={holes[0]} y2="70" />
            <line x1="6" y1="66" x2="6" y2="74" />
            <line
              x1={holes[0]}
              y1="50"
              x2={holes[0]}
              y2="74"
              strokeDasharray="2 2"
            />
          </g>
        ) : null}
        {field === "indent" ? (
          <g stroke={accent} strokeWidth="1.4">
            <line x1={holes[2] + 12} y1={y} x2={holes[2] + 12} y2="62" />
            <line x1={holes[2] + 8} y1={y} x2={holes[2] + 16} y2={y} />
            <line
              x1={holes[2] + 4}
              y1={y}
              x2={holes[2] + 12}
              y2={y}
              strokeDasharray="2 2"
            />
          </g>
        ) : null}
        {field === "spacing" ? (
          <g stroke={accent} strokeWidth="1.4">
            <line x1={holes[0]} y1="30" x2={holes[1]} y2="30" />
            <line
              x1={holes[0]}
              y1="26"
              x2={holes[0]}
              y2="42"
              strokeDasharray="2 2"
            />
            <line
              x1={holes[1]}
              y1="26"
              x2={holes[1]}
              y2="42"
              strokeDasharray="2 2"
            />
          </g>
        ) : null}
        {field === "count"
          ? holes.map((x, index) => (
              <text
                key={x}
                x={x}
                y="30"
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill={accent}
              >
                {index + 1}
              </text>
            ))
          : null}
      </svg>
      <p className="text-[12px] leading-5 text-[var(--foreground)]">{text}</p>
    </div>
  );
}

// Подписи полей фурнитуры обычными словами: от чего мерить, видно ещё и
// по размерам на чертеже.
const PAIRED_KINDS = new Set<HardwareKind>(["handle", "hingePlate"]);

// Отверстие в торец: глубина 0 его убирает, «насквозь» бывает только в пласть.
function isEdgeHole(item: HardwareItem, index: number) {
  if (
    item.kind === "confirmatEdge" ||
    item.kind === "dowelEdge" ||
    item.kind === "edgeFitting"
  )
    return true;
  if (item.kind === "minifix") return index === 1;
  return item.kind === "hole" && item.edge;
}

function depthText(item: HardwareItem, index: number, depth: number) {
  if (depth > 0) return `глубина ${depth}`;
  return isEdgeHole(item, index) ? "глубина не задана" : "насквозь";
}

function fieldLabel(field: HardwareField, item: HardwareItem) {
  switch (field) {
    case "count":
      return "Сколько";
    case "offset":
      if (item.kind === "shelfPins") return "От угла до первого";
      if (item.kind === "slide")
        return Math.round(item.count) === 1
          ? "Высота от низа, 0 — середина"
          : "Крайние — от низа и от верха";
      // У ручки и планки два отверстия по бокам от оси: меряем до середины.
      if (PAIRED_KINDS.has(item.kind))
        return Math.round(item.count) === 1
          ? "От угла до середины, 0 — центр"
          : "От угла до середины";
      return Math.round(item.count) === 1 ? "От угла, 0 — центр" : "От угла";
    case "indent":
      return item.kind === "slide" ? "От переднего края" : "От края до центра";
    case "spacing":
      if (item.kind === "slide") return "Длина направляющей";
      return item.kind === "shelfPins" ? "Шаг" : "Между отверстиями";
  }
}

const OPPOSITE_SIDE: Record<PartSide, PartSide> = {
  top: "bottom",
  bottom: "top",
  left: "right",
  right: "left",
};

const SHORT_KIND_LABELS: Partial<Record<HardwareKind, string>> = {
  minifix: "Эксцентрик",
  faceRow: "Отверстия в пласть",
  confirmatEdge: "Конфирмат в торец",
  dowelEdge: "Шкант в торец",
  edgeFitting: "KINTAI в торец полки",
  hingePlate: "Планка петли",
  slide: "Направляющие ящика",
  bazis: "Из проекта Базиса",
};

// Название фурнитуры в списке. Ряд в пласть по диаметру понятнее:
// Ø5 — под шток эксцентрика, Ø7 — конфирмат, Ø8 — шкант.
function itemLabel(item: HardwareItem) {
  // Ответ под крепёж соседней детали: по тому, что в него войдёт.
  if (item.kind === "faceRow" && item.linkedFrom) {
    const hole = item.holes[0];
    if (hole?.diameter === 7) return "Под конфирмат полки или крыши";
    if (hole?.diameter === 5 && hole.depth === 9) return "Под KINTAI полки";
    if (hole?.diameter === 8) return "Под шкант полки или крыши";
    return "Под эксцентрик полки или крыши";
  }
  if (item.kind === "faceRow") {
    const diameter = item.holes[0]?.diameter;
    if (diameter === 5) return "Под шток эксцентрика";
    if (diameter === 7) return "Конфирмат в пласть";
    if (diameter === 8) return "Шкант в пласть";
  }
  return SHORT_KIND_LABELS[item.kind] ?? HARDWARE[item.kind].label;
}

// Присадка из Базиса: места не меняются, показываем сколько и каких
// отверстий. Убрать можно целиком.
function BazisHolesCard({
  holes,
  selected,
  onSelect,
  onRemove,
}: {
  holes: PartHole[];
  selected: boolean;
  onSelect: () => void;
  onRemove: () => void;
}) {
  const groups = new Map<string, number>();
  for (const hole of holes) {
    const where =
      hole.kind === "edge" ? "в торец" : hole.back ? "с обратной" : "в пласть";
    const key = `Ø${String(hole.diameter).replace(".", ",")} ${where}`;
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  const hasBack = holes.some((hole) => hole.kind === "face" && hole.back);
  return (
    <div
      onFocus={onSelect}
      onMouseEnter={onSelect}
      onClick={onSelect}
      className={cn(
        "grid gap-1.5 rounded-xl border px-3 py-2",
        selected ? "border-[var(--accent)]" : "border-[color:var(--line)]",
      )}
    >
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-[13px] font-semibold">
          Из проекта Базиса
          <span className="ml-1.5 font-normal text-[var(--muted)]">
            {holes.length} отв.
          </span>
        </p>
        <button
          type="button"
          onClick={onRemove}
          aria-label="Убрать присадку из Базиса"
          className="flex size-8 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--accent)]"
        >
          <Trash2 className="size-4" />
        </button>
      </div>
      <p className="text-[12px] leading-5 text-[var(--muted)]">
        {[...groups.entries()]
          .map(([key, count]) => `${key} — ${count}`)
          .join(" · ")}
      </p>
      <p className="text-[12px] leading-5 text-[var(--muted)]">
        Места как в проекте конструктора.
        {hasBack ? " Пунктирные кружки сверлятся с обратной стороны." : ""}
      </p>
    </div>
  );
}

const DRAG_HINT_KEY = "artisan:drilling-drag-hint:v1";
const TOUR_KEY = "artisan:drilling-tour:v2";

// Первое открытие окна: четыре вещи, которые надо знать, — коротко и с
// кнопкой «Посмотреть в 3D». Скрывается навсегда кнопкой «Понятно».
function DrillingTour({
  onShow3d,
  onHide,
}: {
  onShow3d: () => void;
  onHide: () => void;
}) {
  const tips: { mark: string; title: string; text: string }[] = [
    {
      mark: "3D",
      title: "Деталь в 3D",
      text: "Вверху «Чертёж | 3D»: крутите деталь пальцем, «Насквозь» покажет глубину каждого отверстия.",
    },
    {
      mark: "⇄",
      title: "Крепёж сам встаёт на боковину",
      text: "У конфирмата, шканта, эксцентрика — «Куда прикручивается?». Выберите боковину — отверстия на ней появятся сами.",
    },
    {
      mark: "IF",
      title: "Italiana Ferramenta",
      text: "В «Добавить»: KINTAI, TARGET J10 и навес LIBRA H1 — с присадкой по справочнику производителя.",
    },
    {
      mark: "▭",
      title: "Паз под ХДФ 4 мм",
      text: "В «Добавить» → «Паз и задняя стенка». Подскажем, на сколько больше резать ХДФ.",
    },
  ];
  return (
    <div className="drill-rise grid gap-2.5 rounded-xl border border-[var(--accent)]/35 bg-[linear-gradient(180deg,#fff8f2,var(--surface-strong))] p-3">
      <p className="text-[13px] font-semibold text-[var(--foreground)]">
        Что умеет присадка — за 20 секунд
      </p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {tips.map((tip) => (
          <li key={tip.title} className="flex gap-2.5">
            <span
              aria-hidden
              className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[11px] font-bold text-white"
            >
              {tip.mark}
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] leading-5 font-semibold text-[var(--foreground)]">
                {tip.title}
              </span>
              <span className="block text-[12px] leading-5 text-[var(--muted)]">
                {tip.text}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onShow3d}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--foreground)] px-4 text-[13px] font-semibold text-[var(--background)]"
        >
          <BoxIcon className="size-4" />
          Посмотреть в 3D
        </button>
        <button
          type="button"
          onClick={onHide}
          className="inline-flex h-9 items-center rounded-full border border-[color:var(--line)] px-4 text-[13px]"
        >
          Понятно
        </button>
      </div>
    </div>
  );
}

// Подсказка «Как сделать присадку»: три шага, выполненные отмечаются
// галочкой. Скрывается кнопкой и не мешает, пока её не позовут «?».
function DrillingGuide({
  withRole,
  movable,
  steps,
  onHide,
}: {
  withRole: boolean;
  /** Есть своя фурнитура (не только из Базиса): отверстия можно тянуть. */
  movable: boolean;
  steps: [boolean, boolean, boolean];
  onHide: () => void;
}) {
  const items = [
    withRole
      ? {
          title: "Выберите, что за деталь",
          text: "Боковина, дверь, полка… Обычные отверстия для неё поставятся сами.",
          done: steps[0],
        }
      : null,
    {
      title: "Добавьте фурнитуру на край",
      text: "Нажмите на край детали на чертеже, потом на фурнитуру — она встанет на этот край.",
      done: steps[1],
    },
    {
      title: "Проверьте размеры",
      text: movable
        ? "Нажмите на отверстие — увидите, сколько мм до краёв. Тяните его или введите число. «?» у поля объяснит, что мерить."
        : "Нажмите на отверстие — увидите его диаметр и сколько мм до краёв.",
      done: steps[2],
    },
  ].filter((item) => item !== null);
  const current = items.findIndex((item) => !item.done);
  return (
    <div className="drill-rise grid gap-2.5 rounded-xl border border-[color:var(--line)] bg-[linear-gradient(180deg,var(--surface),var(--surface-strong))] p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-semibold text-[var(--foreground)]">
          Как сделать присадку
        </p>
        <button
          type="button"
          onClick={onHide}
          className="text-[12px] text-[var(--muted)] underline underline-offset-2 hover:text-[var(--foreground)]"
        >
          Понятно, скрыть
        </button>
      </div>
      <ol className="grid gap-2">
        {items.map((item, index) => {
          const active = index === current;
          return (
            <li key={item.title} className="flex gap-2.5">
              <span
                className={cn(
                  "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition-colors duration-300",
                  item.done
                    ? "bg-[#2f7d4f] text-white"
                    : active
                      ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                      : "border border-[color:var(--line)] text-[var(--muted)]",
                )}
              >
                {item.done ? (
                  <Check className="size-3" strokeWidth={3} />
                ) : (
                  index + 1
                )}
              </span>
              <span className="min-w-0">
                <span
                  className={cn(
                    "block text-[13px] leading-5 font-semibold transition-colors",
                    item.done
                      ? "text-[var(--muted)] line-through decoration-[var(--muted)]/40"
                      : "text-[var(--foreground)]",
                  )}
                >
                  {item.title}
                </span>
                {active ? (
                  <span className="drill-rise block text-[12px] leading-5 text-[var(--muted)]">
                    {item.text}
                  </span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ol>
      {current === -1 ? (
        <p className="drill-rise text-[12px] leading-5 text-[#1f5a37]">
          Всё готово. Цена — внизу окна. Такая же деталь есть ещё — кнопка
          «Копировать».
        </p>
      ) : null}
    </div>
  );
}

// Маленькая деталь в окне «Добавить»: нажатием выбирается край.
function EdgePicker({
  length,
  width,
  side,
  onSide,
  role,
}: {
  length: number;
  width: number;
  side: PartSide;
  onSide: (side: PartSide) => void;
  role?: PartRole;
}) {
  const box = 96;
  const scale = Math.min((box - 24) / length, (box - 24) / width);
  const w = Math.max(18, length * scale);
  const h = Math.max(18, width * scale);
  const x = (box - w) / 2;
  const y = (box - h) / 2;
  const edges: Record<PartSide, [number, number, number, number]> = {
    top: [x, y, x + w, y],
    bottom: [x, y + h, x + w, y + h],
    left: [x, y, x, y + h],
    right: [x + w, y, x + w, y + h],
  };
  return (
    <svg
      viewBox={`0 0 ${box} ${box}`}
      className="size-24 shrink-0"
      role="group"
      aria-label="Край детали"
    >
      <rect x={x} y={y} width={w} height={h} fill="#f3ece1" />
      {SIDES.map((item) => {
        const [x1, y1, x2, y2] = edges[item];
        const active = item === side;
        return (
          <g key={item} className="cursor-pointer" onClick={() => onSide(item)}>
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={active ? "var(--accent)" : "#b9a991"}
              strokeWidth={active ? 5 : 1.5}
              strokeLinecap="round"
              className="transition-[stroke,stroke-width] duration-200"
            />
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="transparent"
              strokeWidth={18}
            >
              <title>{edgeName(item, role, SIDE_LABELS)}</title>
            </line>
          </g>
        );
      })}
    </svg>
  );
}

// Мини-картинки деталей для первого экрана: какие отверстия поставятся.
function RolePicture({ role }: { role: PartRole }) {
  const accent = "var(--accent)";
  const panel = (x: number, y: number, w: number, h: number) => (
    <rect
      x={x}
      y={y}
      width={w}
      height={h}
      rx="2"
      fill="#f3ece1"
      stroke="#b9a991"
      strokeWidth="1.2"
    />
  );
  const dot = (cx: number, cy: number, r = 2.2) => (
    <circle
      key={`${cx}-${cy}`}
      cx={cx}
      cy={cy}
      r={r}
      fill="rgba(196,83,43,0.18)"
      stroke={accent}
      strokeWidth="1.1"
    />
  );
  switch (role) {
    case "side":
      return (
        <svg viewBox="0 0 80 64" className="h-16 w-20" aria-hidden>
          {panel(24, 4, 32, 56)}
          {[29, 51].flatMap((x) => [dot(x, 9), dot(x, 55)])}
          {[24, 28, 32, 36, 40].map((y) => dot(30, y + 4, 1.4))}
          {[24, 28, 32, 36, 40].map((y) => dot(50, y + 4, 1.4))}
        </svg>
      );
    case "roof":
      return (
        <svg viewBox="0 0 80 64" className="h-16 w-20" aria-hidden>
          {panel(6, 20, 68, 26)}
          {[12, 68].flatMap((x) => [dot(x, 26, 3), dot(x, 40, 3)])}
          {[18, 62].flatMap((x) => [dot(x, 26, 1.6), dot(x, 40, 1.6)])}
        </svg>
      );
    case "shelf":
      return (
        <svg viewBox="0 0 80 64" className="h-16 w-20" aria-hidden>
          {panel(6, 26, 68, 14)}
          <text x="40" y="56" textAnchor="middle" fontSize="8" fill="#69716d">
            без отверстий
          </text>
        </svg>
      );
    case "door":
      return (
        <svg viewBox="0 0 80 64" className="h-16 w-20" aria-hidden>
          {panel(26, 4, 28, 56)}
          {dot(33, 14, 4.5)}
          {dot(33, 50, 4.5)}
        </svg>
      );
    case "drawerFront":
      return (
        <svg viewBox="0 0 80 64" className="h-16 w-20" aria-hidden>
          {panel(6, 20, 68, 26)}
          {dot(32, 33, 1.8)}
          {dot(48, 33, 1.8)}
          <path
            d="M30 29h20"
            stroke={accent}
            strokeWidth="1.2"
            strokeDasharray="2 2"
          />
        </svg>
      );
    case "other":
      return (
        <svg viewBox="0 0 80 64" className="h-16 w-20" aria-hidden>
          <rect
            x="14"
            y="12"
            width="52"
            height="40"
            rx="2"
            fill="none"
            stroke="#b9a991"
            strokeWidth="1.2"
            strokeDasharray="3 3"
          />
          <text
            x="40"
            y="37"
            textAnchor="middle"
            fontSize="14"
            fontWeight="700"
            fill="#b9a991"
          >
            ?
          </text>
        </svg>
      );
  }
}

const ROLE_TILE_HINTS: Record<PartRole, string> = {
  side: "Шток, шканты, полкодержатели",
  roof: "Эксцентрики и шканты к боковинам",
  shelf: "Съёмная — сверлить не нужно",
  door: "Чашки петель Ø35",
  drawerFront: "Отверстия под ручку",
  other: "Поставлю отверстия сам",
};

// Первый экран окна: один вопрос крупными плитками. После выбора отверстия
// уже стоят, остаётся проверить.
// «У меня есть размеры»: типовая деталь одним нажатием.
function RoleTiles({
  current,
  hasHoles,
  onPick,
}: {
  current: PartRole | undefined;
  hasHoles: boolean;
  onPick: (role: PartRole) => void;
}) {
  return (
    <>
      <div className="grid gap-1 text-center">
        <p className="text-[19px] font-semibold text-[var(--foreground)] sm:text-[22px]">
          Что это за деталь?
        </p>
        <p className="text-[13px] leading-5 text-[var(--muted)]">
          Поставим типовую присадку, дальше правьте цифры, таблицу координат или
          свои шаблоны.
          {hasHoles ? " Отверстия, что уже есть, заменятся." : ""}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
        {PART_ROLES.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => onPick(item)}
            aria-pressed={current === item}
            className={cn(
              "group grid justify-items-center gap-1 rounded-2xl border bg-[var(--surface-strong)] px-2 pt-3 pb-3 text-center transition duration-200 hover:-translate-y-0.5 hover:border-[var(--accent)] hover:shadow-[0_8px_24px_-12px_rgba(196,83,43,0.45)] active:translate-y-0",
              current === item
                ? "border-[var(--accent)] shadow-[0_0_0_3px_rgba(196,83,43,0.12)]"
                : "border-[color:var(--line)]",
            )}
          >
            <RolePicture role={item} />
            <span className="text-[15px] font-semibold text-[var(--foreground)]">
              {PART_ROLE_LABELS[item]}
            </span>
            <span className="text-[12px] leading-4 text-[var(--muted)]">
              {ROLE_TILE_HINTS[item]}
            </span>
          </button>
        ))}
      </div>
    </>
  );
}

export type DrillingPart = {
  id: string;
  title: string;
  size: string;
  state: "ok" | "error" | "none" | "empty";
};

const PART_STATE: Record<
  DrillingPart["state"],
  { mark: string; className: string; label: string }
> = {
  ok: { mark: "✓", className: "text-[#1f7a4d]", label: "настроена" },
  error: { mark: "!", className: "text-[#b42318]", label: "ошибка" },
  none: { mark: "–", className: "text-[var(--muted)]", label: "не нужна" },
  empty: { mark: "•", className: "text-[var(--muted)]", label: "не настроена" },
};

export type DrillingCopyTarget = {
  id: string;
  title: string;
  size: string;
  /** Тот же размер, что у открытой детали: обычно парная деталь. */
  sameSize: boolean;
  holes: number;
  role?: PartRole;
  /** Размеры детали, мм: «Длина» и «Ширина». */
  length?: number;
  width?: number;
};

// Для тех, кто делает присадку каждый день: таблица координат с
// копированием и свои шаблоны (хранятся в этом браузере).
function DrillingProTools({
  items,
  byItem,
  length,
  width,
  thickness,
  role,
  onApply,
}: {
  items: HardwareItem[];
  byItem: Map<string, PartHole[]>;
  length: number;
  width: number;
  thickness: number;
  role?: PartRole;
  onApply: (items: HardwareItem[], role?: PartRole) => void;
}) {
  const [templates, setTemplates] = useState<MyTemplate[]>(() =>
    loadMyTemplates(),
  );
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [copied, setCopied] = useState(false);
  const rows = holeTable(
    items.map((item) => ({
      label: itemLabel(item),
      holes: byItem.get(item.id) ?? [],
    })),
    length,
    width,
    thickness,
  );
  const update = (next: MyTemplate[]) => {
    setTemplates(next);
    saveMyTemplates(next);
  };
  const saveTemplate = () => {
    const title = name.trim();
    if (!title || items.length === 0) return;
    update([
      {
        id: `tpl-${Date.now().toString(36)}`,
        name: title.slice(0, 60),
        items: cloneItems(items),
        role,
      },
      ...templates.filter((entry) => entry.name !== title),
    ]);
    setName("");
    setNaming(false);
  };
  const copyTable = async () => {
    try {
      await navigator.clipboard.writeText(holeTableText(rows));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };
  return (
    <>
      <details className="rounded-xl border border-[color:var(--line)] px-3 py-2">
        <summary className="cursor-pointer text-[13px] font-semibold">
          Мои шаблоны{templates.length ? ` (${templates.length})` : ""}
        </summary>
        <div className="mt-2 grid gap-2">
          <p className="text-[12px] leading-5 text-[var(--muted)]">
            Сохраните присадку, которую ставите часто, и ставьте её на другие
            детали одним нажатием. Шаблоны хранятся в этом браузере.
          </p>
          {templates.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {templates.map((template) => (
                <span
                  key={template.id}
                  className="inline-flex items-center rounded-full border border-[color:var(--line)] bg-[var(--surface)] text-[12.5px]"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onApply(
                        cloneItems(template.items),
                        (template.role as PartRole | undefined) ?? undefined,
                      )
                    }
                    title="Поставить на эту деталь (заменит присадку, можно отменить)"
                    className="py-1 pr-1.5 pl-3 font-semibold hover:text-[var(--accent)]"
                  >
                    {template.name}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      update(
                        templates.filter((entry) => entry.id !== template.id),
                      )
                    }
                    aria-label={`Удалить шаблон ${template.name}`}
                    className="flex size-6 items-center justify-center rounded-full text-[var(--muted)] hover:text-[#b42318]"
                  >
                    <X className="size-3.5" />
                  </button>
                </span>
              ))}
            </div>
          ) : null}
          {naming ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                saveTemplate();
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                autoFocus
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Например: боковина 720, 2 петли"
                className="h-9 min-w-0 flex-1 rounded-lg border border-[color:var(--line)] bg-[var(--surface-strong)] px-2.5 text-[13px]"
              />
              <button
                type="submit"
                disabled={!name.trim()}
                className="h-9 rounded-full bg-[var(--accent)] px-4 text-[13px] font-semibold text-[var(--accent-ink)] disabled:opacity-40"
              >
                Сохранить
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setNaming(true)}
              disabled={items.length === 0}
              className="justify-self-start text-[12.5px] font-semibold text-[var(--accent)] underline underline-offset-2 disabled:text-[var(--muted)] disabled:no-underline"
            >
              {items.length === 0
                ? "Добавьте фурнитуру, чтобы сохранить шаблон"
                : "+ Сохранить эту присадку как шаблон"}
            </button>
          )}
        </div>
      </details>

      {rows.length > 0 ? (
        <details className="rounded-xl border border-[color:var(--line)] px-3 py-2">
          <summary className="cursor-pointer text-[13px] font-semibold">
            Таблица координат ({rows.length} отв.)
          </summary>
          <div className="mt-2 grid gap-2">
            <p className="text-[12px] leading-5 text-[var(--muted)]">
              X — вдоль длины, Y — вдоль ширины, от точки «0» на чертеже (пласть
              A). Z у торцевых — от пласти A.
            </p>
            <div className="max-h-64 overflow-auto rounded-lg border border-[color:var(--line)]">
              <table className="w-full text-left text-[12px] tabular-nums">
                <thead className="sticky top-0 bg-[var(--surface)] text-[var(--muted)]">
                  <tr>
                    {[
                      "№",
                      "X",
                      "Y",
                      "Z",
                      "Ø",
                      "Глуб.",
                      "Пласть",
                      "Для чего",
                    ].map((head) => (
                      <th key={head} className="px-2 py-1 font-medium">
                        {head}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={row.n}
                      className="border-t border-[color:var(--line)]"
                    >
                      <td className="px-2 py-1 text-[var(--muted)]">{row.n}</td>
                      <td className="px-2 py-1">{row.x}</td>
                      <td className="px-2 py-1">{row.y}</td>
                      <td className="px-2 py-1">{row.z ?? "—"}</td>
                      <td className="px-2 py-1">{row.diameter}</td>
                      <td className="px-2 py-1">{row.depth}</td>
                      <td className="px-2 py-1 whitespace-nowrap">
                        {row.face}
                      </td>
                      <td className="px-2 py-1 whitespace-nowrap">
                        {row.purpose}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              type="button"
              onClick={copyTable}
              className="inline-flex h-9 items-center gap-1.5 justify-self-start rounded-full border border-[color:var(--line)] px-4 text-[13px] font-semibold hover:border-[var(--foreground)]"
            >
              <CopyIcon className="size-4" />
              {copied
                ? "Скопировано — вставьте в Excel"
                : "Скопировать таблицу"}
            </button>
          </div>
        </details>
      ) : null}
    </>
  );
}

// Что такое пласть A у этой детали — словами сборки.
const FACE_A_MEANING: Record<PartRole, string> = {
  side: "внутри шкафа",
  roof: "внутри шкафа",
  shelf: "верх полки",
  door: "внутренняя сторона двери",
  drawerFront: "внутренняя сторона фасада",
  other: "лицевая",
};

// Три уровня проверки: ошибка — так сверлить нельзя, «проверьте» — можно,
// но лучше посмотреть, совет — подсказка по типовой сборке.
const WARNING_ORDER = { error: 0, check: 1, hint: 2 } as const;
const WARNING_LOOK = {
  error: {
    icon: "⛔",
    label: "Ошибка.",
    box: "bg-[#fef3f2] text-[#912018]",
    ghost: "border-[#f3c7c1] text-[#912018] hover:bg-white",
    button: "bg-[#b42318] hover:bg-[#912018]",
  },
  check: {
    icon: "⚠",
    label: "Проверьте.",
    box: "bg-[#fef3c7] text-[#7c3a06]",
    ghost: "border-[#f2d49a] text-[#7c3a06] hover:bg-white",
    button: "bg-[#7c3a06] hover:bg-[#5c2b05]",
  },
  hint: {
    icon: "💡",
    label: "Совет.",
    box: "bg-[var(--surface)] text-[var(--foreground)]",
    ghost: "border-[color:var(--line)] text-[var(--foreground)]",
    button: "bg-[var(--foreground)] hover:opacity-90",
  },
} as const;

export function DrillingEditor({
  title,
  length,
  width,
  thickness,
  quantity,
  value,
  onChange,
  milling,
  onMillingChange,
  onOperations,
  onClose,
  position,
  onPrev,
  onNext,
  copyTargets = [],
  onCopyTo,
  onLinkPlates,
  onLinkConnectors,
  edgedSides,
  grain,
  role,
  onRoleChange,
  onImport,
  edgeThickness,
  edgeThickness2,
  edgeSides2,
  parts = [],
  onOpenPart,
  partNotice,
  materialLabel,
}: {
  /** Название материала детали: цвет плиты в 3D. */
  materialLabel?: string;
  // Предупреждение по детали целиком: ручная присадка после пересчёта.
  partNotice?: string;
  title: string;
  length: number;
  width: number;
  thickness: number;
  quantity: number;
  value: HardwareItem[];
  onChange: (items: HardwareItem[]) => void;
  milling?: PartMilling;
  onMillingChange: (milling: PartMilling | undefined) => void;
  onOperations?: (ops: Operation[]) => void;
  onClose: () => void;
  /** «3 из 8» — какая это деталь в списке. */
  position?: { index: number; total: number };
  onPrev?: () => void;
  onNext?: () => void;
  copyTargets?: DrillingCopyTarget[];
  onCopyTo?: (ids: string[], options: CopyOptions) => void;
  /** Поставить на эти детали планки под петлю — они пойдут за петлёй. */
  onLinkPlates?: (ids: string[], hinge: HardwareItem) => void;
  /** Поставить на боковины ответные отверстия под крепёж в торец. */
  onLinkConnectors?: (
    ids: string[],
    item: HardwareItem,
    link: ConnectorLink,
  ) => void;
  /** Края с кромкой: на чертеже пунктиром снаружи. */
  edgedSides?: PartSide[];
  /** Текстура вдоль длины («Как введено»): стрелка на чертеже. */
  grain?: boolean;
  /** Что это за деталь: от этого типовая присадка и названия краёв. */
  role?: PartRole;
  onRoleChange?: (role: PartRole | undefined) => void;
  /** «Есть файл проекта»: закрыть окно и открыть загрузку файла. */
  onImport?: () => void;
  /** Толщина кромки, мм: подпись «пила отрежет … кромка доведёт». */
  edgeThickness?: number;
  /** Вторая кромка (другой толщины) и её стороны. */
  edgeThickness2?: number | null;
  edgeSides2?: PartSide[];
  /** Все детали заказа — список слева на широком экране. */
  parts?: DrillingPart[];
  onOpenPart?: (id: string) => void;
}) {
  const prices = useSiteCuttingPrices();
  const [side, setSide] = useState<PartSide>("left");
  const [selected, setSelected] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyOptions, setCopyOptions] = useState<CopyOptions>({
    mode: "replace",
    mirror: false,
  });
  const [copyIds, setCopyIds] = useState<Set<string>>(
    () =>
      new Set(
        copyTargets.filter((item) => item.sameSize).map((item) => item.id),
      ),
  );
  const [notice, setNotice] = useState<string | null>(null);
  // Присадка до шаблона: можно вернуть, если шаблон заменил свою.
  const [beforeTemplate, setBeforeTemplate] = useState<{
    items: HardwareItem[];
    role: PartRole | undefined;
  } | null>(null);
  // На телефоне выбор фурнитуры открывается поверх списка.
  const [pickerOpen, setPickerOpen] = useState(false);
  // Шаги назад: «Отменить» и Ctrl+Z возвращают присадку как была.
  const [history, setHistory] = useState<HardwareItem[][]>([]);
  const editing = useRef<{ pushed: boolean } | null>(null);
  // Поле, в котором курсор: его размер на чертеже подсвечивается.
  const [focusField, setFocusField] = useState<HardwareField | null>(null);
  // Открытая справка «?» у поля: id фурнитуры и поле.
  const [help, setHelp] = useState<{ id: string; field: HardwareField } | null>(
    null,
  );
  // На телефоне чертёж можно развернуть крупнее.
  const [bigDrawing, setBigDrawing] = useState(false);
  // Чертёж или деталь в 3D.
  const [view, setView] = useState<"drawing" | "3d">("drawing");
  const decor = useMemo(() => {
    const found = decorFromLabel(materialLabel);
    return { base: found.base, edge: found.edge, grain: found.grain };
  }, [materialLabel]);
  // Первый экран «Что это за деталь?» — пока ничего не выбрано и нет
  // отверстий; потом открывается кнопкой «изменить».
  const [manualOpen, setManualOpen] = useState(false);
  const [roleScreen, setRoleScreen] = useState(
    () =>
      Boolean(onRoleChange) &&
      !role &&
      value.length === 0 &&
      !hasMilling(milling),
  );
  const drawingPanel = useRef<HTMLDivElement>(null);
  // Подробная подсказка «Как сделать присадку» — по кнопке «?».
  const [guideOpen, setGuideOpen] = useState(false);
  // Подсказка «потяните» у отверстия — пока человек ни разу не тянул.
  const [dragHintSeen, setDragHintSeen] = useState(() => {
    if (typeof window === "undefined") return true;
    try {
      return window.localStorage.getItem(DRAG_HINT_KEY) === "seen";
    } catch {
      return true;
    }
  });
  const markDragHintSeen = () => {
    if (dragHintSeen) return;
    setDragHintSeen(true);
    try {
      window.localStorage.setItem(DRAG_HINT_KEY, "seen");
    } catch {
      // Без localStorage подсказка просто покажется в следующий раз.
    }
  };
  // Пользователь уже что-то поправил сам: третий шаг подсказки выполнен.
  const [touched, setTouched] = useState(false);

  const pushHistory = () =>
    setHistory((current) => [...current.slice(-39), value]);
  // Все изменения присадки из окна идут через change: так работает отмена.
  // Пока курсор в одном поле, все цифры — один шаг отмены.
  const change = (next: HardwareItem[]) => {
    if (editing.current) {
      if (!editing.current.pushed) {
        pushHistory();
        editing.current.pushed = true;
      }
    } else {
      pushHistory();
    }
    onChange(next);
  };
  const undo = () => {
    const previous = history.at(-1);
    if (!previous) return;
    setHistory((current) => current.slice(0, -1));
    onChange(previous);
    if (selected && !previous.some((item) => item.id === selected)) {
      setSelected(null);
    }
  };
  const toggleGuide = (open: boolean) => setGuideOpen(open);
  // Подсказка «Что умеет присадка» — один раз, пока не нажали «Понятно».
  const [tourSeen, setTourSeen] = useState(() => {
    if (typeof window === "undefined") return true;
    try {
      return window.localStorage.getItem(TOUR_KEY) === "seen";
    } catch {
      return true;
    }
  });
  const hideTour = () => {
    setTourSeen(true);
    try {
      window.localStorage.setItem(TOUR_KEY, "seen");
    } catch {
      // Приватный режим: просто скрываем.
    }
  };
  const undoRef = useRef(undo);
  useEffect(() => {
    undoRef.current = undo;
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest("dialog"))
        return;
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        event.code === "KeyZ"
      ) {
        // В поле ввода Ctrl+Z отменяет набранный текст — не мешаем.
        const target = event.target as HTMLElement | null;
        if (target?.tagName === "INPUT" || target?.tagName === "SELECT") return;
        event.preventDefault();
        undoRef.current();
        return;
      }
      if (event.key !== "Escape") return;
      if (pickerOpen) setPickerOpen(false);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, pickerOpen]);

  const byItem = useMemo(
    () =>
      new Map(
        value.map((item) => [
          item.id,
          hardwareHoles([item], length, width, thickness),
        ]),
      ),
    [length, thickness, value, width],
  );
  const holes = useMemo(() => [...byItem.values()].flat(), [byItem]);
  const colorOf = useMemo(
    () =>
      new Map(
        value.map((item, index) => [
          item.id,
          item.kind === "bazis"
            ? "#252b29"
            : ITEM_COLORS[index % ITEM_COLORS.length],
        ]),
      ),
    [value],
  );
  const groups = useMemo(
    () =>
      value.map((item) => ({
        item,
        holes: byItem.get(item.id) ?? [],
        color: colorOf.get(item.id) ?? "#252b29",
        outside: outsideHoles(item, length, width, thickness),
      })),
    [byItem, colorOf, length, thickness, value, width],
  );
  const hasEditable = value.some((item) => item.kind !== "bazis");
  // Где может быть ошибка: по фурнитуре, чтобы показать в её карточке.
  const warnings = useMemo(() => {
    const list = drillingWarnings(
      value,
      (id) => byItem.get(id) ?? [],
      length,
      width,
      itemLabel,
      thickness,
    );
    const map = new Map<string, DrillingWarning[]>() as Map<
      string,
      DrillingWarning[]
    > & { errors: number };
    const hints = [
      ...roleWarnings(value, role, thickness),
      ...value.flatMap((item) => hingeCountHint(item, length, width) ?? []),
    ];
    for (const warning of [...list, ...hints]) {
      map.set(warning.itemId, [...(map.get(warning.itemId) ?? []), warning]);
    }
    // Только то, что сверлить нельзя; «проверить» и советы сюда не входят.
    map.errors = list.filter(isDrillingError).length;
    return map;
  }, [byItem, length, role, thickness, value, width]);
  // «Показать на чертеже»: выбираем фурнитуру и мигаем её отверстиями.
  const [flash, setFlash] = useState<{ id: string; key: number } | null>(null);
  const showOnDrawing = (id: string) => {
    setSelected(id);
    setFlash((current) => ({ id, key: (current?.key ?? 0) + 1 }));
    drawingPanel.current?.scrollIntoView({
      block: "nearest",
      behavior: "smooth",
    });
  };
  // «Исправить»: открываем фурнитуру и ставим курсор в поле с ошибкой.
  const fixWarning = (id: string, field: DrillingWarning["field"]) => {
    setSelected(id);
    if (field === "depth") {
      setExpanded((current) => new Set(current).add(id));
    }
    window.setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>(
        `#drill-card-${id} input[data-field="${field ?? "offset"}"]`,
      );
      input?.focus({ preventScroll: true });
      input?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 80);
  };
  const nextStep: {
    key: string;
    icon: string;
    text: string;
    tone: "info" | "warn" | "done";
  } = partNotice
    ? {
        key: "notice",
        icon: "⚠",
        text: `${partNotice} Проверили — нажмите «Готово».`,
        tone: "warn",
      }
    : value.length === 0
      ? {
          key: "empty",
          icon: "👉",
          text: "Нажмите «Добавить фурнитуру» и выберите, что поставить.",
          tone: "info",
        }
      : warnings.errors > 0
        ? {
            key: "warn",
            icon: "⛔",
            text: "Есть ошибка — у фурнитуры с красной отметкой. Нажмите «Исправить» или «Показать на чертеже».",
            tone: "warn",
          }
        : [...warnings.values()].flat().some((w) => w.level === "check")
          ? {
              key: "warn",
              icon: "⚠",
              text: "Проверьте фурнитуру с жёлтой отметкой — там написано, на что посмотреть.",
              tone: "warn",
            }
          : !touched && hasEditable
            ? {
                key: "check",
                icon: "👆",
                text: "Отверстия стоят. Нажмите на отверстие или строку ниже — увидите размеры. Отверстие можно потянуть.",
                tone: "info",
              }
            : {
                key: "done",
                icon: "✓",
                text: "Готово. Цена — внизу окна. Если есть такая же деталь — «Копировать».",
                tone: "done",
              };
  // Нажали на отверстие на чертеже: выбираем фурнитуру и показываем её
  // карточку в списке.
  const selectFromDrawing = (id: string) => {
    setSelected(id);
    window.requestAnimationFrame(() => {
      const card = document.getElementById(`drill-card-${id}`);
      if (!card) return;
      // Ближайший прокручиваемый блок: на телефоне — всё окно под
      // прилипшим чертежом, на компьютере — правая колонка.
      let box = card.parentElement;
      while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) {
        box = box.parentElement;
      }
      if (!box) return;
      const panel = drawingPanel.current;
      const covered =
        panel && getComputedStyle(panel).position === "sticky"
          ? panel.getBoundingClientRect().height
          : 0;
      const boxRect = box.getBoundingClientRect();
      const cardRect = card.getBoundingClientRect();
      const top = cardRect.top - boxRect.top - covered;
      const bottom = cardRect.bottom - boxRect.bottom;
      if (top >= 8 && bottom <= -8) return;
      box.scrollTo({
        top: box.scrollTop + top - 8,
        behavior: "smooth",
      });
    });
  };
  const millingCost = useMemo(() => {
    const meters = millingMeters(length, width, milling);
    return (
      (meters.curve * prices.milling +
        meters.bevel * prices.bevel +
        meters.groove * prices.groove +
        meters.chamfer * prices.cornerCut) *
      quantity
    );
  }, [
    length,
    milling,
    prices.bevel,
    prices.cornerCut,
    prices.groove,
    prices.milling,
    quantity,
    width,
  ]);
  const setGrooves = (grooves: PartGroove[]) => {
    const base = milling ?? emptyMilling();
    const updated: PartMilling = { ...base, grooves };
    if (grooves.length === 0) delete updated.grooves;
    onMillingChange(hasMilling(updated) ? updated : undefined);
  };
  const grooves = milling?.grooves ?? [];
  const setNotches = (notches: PartNotch[]) => {
    const base = milling ?? emptyMilling();
    const updated: PartMilling = { ...base, notches };
    if (notches.length === 0) delete updated.notches;
    onMillingChange(hasMilling(updated) ? updated : undefined);
  };
  const notches = milling?.notches ?? [];
  const setSlots = (slots: PartSlot[]) => {
    const base = milling ?? emptyMilling();
    const updated: PartMilling = { ...base, slots };
    if (slots.length === 0) delete updated.slots;
    onMillingChange(hasMilling(updated) ? updated : undefined);
  };
  const slots = milling?.slots ?? [];
  const notchError = notchProblem(milling, length, width);
  // Блок «Фрезеровка» открыт, если она есть или её попросили с первого
  // экрана.
  const [millingOpen, setMillingOpen] = useState(() => hasMilling(milling));
  const millingBox = useRef<HTMLDetailsElement>(null);
  const openMilling = () => {
    setRoleScreen(false);
    setMillingOpen(true);
    window.setTimeout(
      () =>
        millingBox.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        }),
      60,
    );
  };
  const price = useMemo(
    () =>
      priceDrilling(
        [
          {
            drill: holesToDrillCounts(holes),
            work: hardwareWorkHoles(value, length, width, thickness),
            quantity,
          },
        ],
        prices.drilling,
        prices,
      ),
    [holes, length, prices, quantity, thickness, value, width],
  );

  const update = (id: string, patch: Partial<HardwareItem>) => {
    setTouched(true);
    change(
      value.map((item) => (item.id === id ? patchItem(item, patch) : item)),
    );
  };
  // Перетаскивание на чертеже: шаг отмены ставится в начале, а дальше
  // значения идут без записи в историю.
  const dragUpdate = (id: string, patch: Partial<HardwareItem>) => {
    setTouched(true);
    onChange(
      value.map((item) => (item.id === id ? patchItem(item, patch) : item)),
    );
  };
  const add = (item: HardwareItem) => {
    change([...value, item]);
    setSelected(item.id);
    setNotice(null);
    setPickerOpen(false);
  };
  const chooseRole = (next: PartRole) => {
    const template = partTemplate(next, length, width, thickness);
    // Пустой шаблон (полка, «другая») свою присадку не трогает.
    if (template.length > 0) {
      setBeforeTemplate(value.length > 0 ? { items: value, role } : null);
      change(template);
      setSelected(null);
    } else {
      setBeforeTemplate(null);
    }
    onRoleChange?.(next);
    setNotice(
      template.length > 0 || next === "shelf" ? PART_ROLE_HINTS[next] : null,
    );
    setRoleScreen(false);
  };
  // Ответ с первого экрана: фурнитура под задачу или типовая деталь.
  const applyStart = (result: StartResult) => {
    if (result.items.length === 0 && result.role) {
      chooseRole(result.role);
      return;
    }
    setBeforeTemplate(value.length > 0 ? { items: value, role } : null);
    change(result.items);
    if (result.role && result.role !== role) onRoleChange?.(result.role);
    setSelected(result.select ? (result.items[0]?.id ?? null) : null);
    setNotice(result.notice || null);
    setRoleScreen(false);
  };
  const undoTemplate = () => {
    if (!beforeTemplate) return;
    change(beforeTemplate.items);
    onRoleChange?.(beforeTemplate.role);
    setBeforeTemplate(null);
  };
  const toggleExpanded = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleCopyId = (id: string) =>
    setCopyIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const applyCopy = () => {
    if (!onCopyTo || copyIds.size === 0) return;
    onCopyTo([...copyIds], copyOptions);
    setNotice(
      `Присадку ${copyOptions.mode === "add" ? "добавили" : "скопировали"}${copyOptions.mirror ? " зеркально" : ""} на ${copyIds.size} ${copyIds.size === 1 ? "деталь" : copyIds.size < 5 ? "детали" : "деталей"}.`,
    );
    setCopyOpen(false);
  };

  const navButtonClass =
    "flex size-9 shrink-0 items-center justify-center rounded-lg border border-[color:var(--line)] text-[var(--foreground)] hover:border-[var(--foreground)] disabled:opacity-30 disabled:hover:border-[color:var(--line)]";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[rgba(21,20,17,0.45)] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Присадка: ${title}`}
      onClick={onClose}
    >
      <div
        className={cn(
          "relative flex h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl bg-[var(--surface-strong)] shadow-xl sm:h-[min(94vh,58rem)] sm:rounded-2xl",
          parts.length > 1 && "xl:max-w-[86rem]",
        )}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[color:var(--line)] px-3 py-2 sm:px-4">
          {position ? (
            <button
              type="button"
              onClick={onPrev}
              disabled={!onPrev}
              aria-label="Предыдущая деталь"
              title="Предыдущая деталь"
              className={navButtonClass}
            >
              <ChevronLeft className="size-4" />
            </button>
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold text-[var(--foreground)]">
              {position ? (
                <span className="font-normal text-[var(--muted)]">
                  {position.index + 1}/{position.total} ·{" "}
                </span>
              ) : null}
              {title || "Деталь"}
            </p>
            <p className="truncate text-xs text-[var(--muted)]">
              {length} × {width} × {thickness} мм · {quantity} шт. · вид на
              пласть A — {FACE_A_MEANING[role ?? "other"]}
            </p>
          </div>
          <button
            type="button"
            onClick={() => toggleGuide(!guideOpen)}
            aria-label="Как сделать присадку"
            title="Как сделать присадку"
            aria-pressed={guideOpen}
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-lg border text-[15px] font-bold transition",
              guideOpen
                ? "border-[var(--accent)] text-[var(--accent)]"
                : "border-[color:var(--line)] text-[var(--muted)] hover:text-[var(--foreground)]",
            )}
          >
            ?
          </button>
          {position ? (
            <button
              type="button"
              onClick={onNext}
              disabled={!onNext}
              aria-label="Следующая деталь"
              title="Следующая деталь"
              className={navButtonClass}
            >
              <ChevronRight className="size-4" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface)]"
          >
            <X className="size-5" />
          </button>
        </div>

        {onOperations && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-2">
            <button
              type="button"
              className="rounded-full bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-white"
              onClick={() => setManualOpen(true)}
            >
              Обработка
            </button>
            <span className="text-right text-xs text-[var(--muted)]">
              Отверстия, кернение, пазы, овалы и фрезеровка по точкам
            </span>
            {manualOpen && (
              <OperationsEditor
                title={title || "Деталь"}
                length={length}
                width={width}
                thickness={thickness}
                quantity={quantity}
                part={{ hardware: value, milling }}
                initial={operationsOf({ hardware: value, milling })}
                onClose={() => setManualOpen(false)}
                onApply={(ops) => {
                  onOperations(ops);
                  setManualOpen(false);
                  setRoleScreen(false);
                  setView("drawing");
                  setHistory([]);
                  setSelected(null);
                }}
              />
            )}
          </div>
        )}
        {roleScreen && onRoleChange ? (
          <DrillingStart
            length={length}
            width={width}
            thickness={thickness}
            role={role}
            hasHoles={value.length > 0}
            onResult={applyStart}
            onSkip={() => setRoleScreen(false)}
            onMilling={openMilling}
            onImport={onImport}
            roleTiles={
              <RoleTiles
                current={role}
                hasHoles={value.length > 0}
                onPick={chooseRole}
              />
            }
          />
        ) : (
          <div
            className={cn(
              "min-h-0 flex-1 overflow-x-hidden overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:overflow-hidden",
              parts.length > 1 &&
                "xl:grid-cols-[13rem_minmax(0,1.15fr)_minmax(0,1fr)]",
            )}
          >
            {parts.length > 1 ? (
              <nav
                aria-label="Детали заказа"
                className="hidden min-h-0 content-start gap-0.5 overflow-y-auto border-r border-[color:var(--line)] bg-[var(--surface)] p-2 xl:grid"
              >
                <p className="px-2 pt-1 pb-1.5 text-[11px] font-semibold tracking-wide text-[var(--muted)] uppercase">
                  Детали ·{" "}
                  {
                    parts.filter(
                      (part) => part.state === "ok" || part.state === "none",
                    ).length
                  }{" "}
                  из {parts.length}
                </p>
                {parts.map((part, index) => {
                  const look = PART_STATE[part.state];
                  const current = position?.index === index;
                  return (
                    <button
                      key={part.id}
                      type="button"
                      onClick={() => !current && onOpenPart?.(part.id)}
                      aria-current={current ? "true" : undefined}
                      title={look.label}
                      className={cn(
                        "flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors",
                        current
                          ? "bg-[var(--surface-strong)] font-semibold shadow-sm"
                          : "hover:bg-[var(--surface-strong)]/70",
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "w-3 shrink-0 text-center font-bold",
                          look.className,
                        )}
                      >
                        {look.mark}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">
                          {part.title || `Деталь ${index + 1}`}
                        </span>
                        <span className="block text-[11px] font-normal text-[var(--muted)]">
                          {part.size} · {look.label}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </nav>
            ) : null}
            {/* Чертёж всегда на виду: на телефоне прилипает к верху окна,
              на компьютере стоит слева, а листается только список. */}
            <div
              ref={drawingPanel}
              className="sticky top-0 z-10 grid content-start gap-2 border-b border-[color:var(--line)] bg-[var(--surface-strong)] px-3 pt-2 pb-2.5 sm:px-4 lg:static lg:overflow-y-auto lg:border-r lg:border-b-0 lg:py-4"
            >
              <div
                role="tablist"
                aria-label="Вид детали"
                className="flex justify-center"
              >
                <div className="inline-flex rounded-full border border-[color:var(--line)] bg-[var(--surface)] p-0.5 text-[12.5px] font-semibold">
                  {(
                    [
                      ["drawing", "Чертёж"],
                      ["3d", "3D"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={view === key}
                      onClick={() => setView(key)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-3.5 py-1 transition",
                        view === key
                          ? "bg-[var(--foreground)] text-[var(--background)] shadow-sm"
                          : "text-[var(--muted)] hover:text-[var(--foreground)]",
                      )}
                    >
                      {key === "3d" ? <BoxIcon className="size-3.5" /> : null}
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {view === "3d" ? (
                <Part3D
                  length={length}
                  width={width}
                  thickness={thickness}
                  holes={holes}
                  milling={milling}
                  edgedSides={edgedSides}
                  decor={decor}
                  className={cn(
                    "w-full transition-[height] duration-300",
                    bigDrawing ? "h-[56dvh]" : "h-[40dvh]",
                    "lg:h-[64vh]",
                  )}
                />
              ) : null}
              <div
                className={cn(
                  "relative flex justify-center",
                  view === "3d" && "hidden",
                )}
              >
                <PartDrawing
                  length={length}
                  width={width}
                  thickness={thickness}
                  groups={groups}
                  selectedId={selected}
                  onSelect={selectFromDrawing}
                  onDrag={dragUpdate}
                  onDragStart={() => {
                    pushHistory();
                    markDragHintSeen();
                  }}
                  dragHint={!dragHintSeen}
                  flash={flash}
                  side={side}
                  onSide={setSide}
                  milling={milling}
                  role={role}
                  focusField={focusField}
                  edgedSides={edgedSides}
                  grain={grain}
                  className={cn(
                    "h-auto w-full touch-manipulation transition-[max-height] duration-300 ease-out select-none",
                    bigDrawing ? "max-h-[56dvh]" : "max-h-[34dvh]",
                    "lg:max-h-[70vh]",
                  )}
                />
                <button
                  type="button"
                  onClick={() => setBigDrawing((current) => !current)}
                  aria-label={
                    bigDrawing ? "Уменьшить чертёж" : "Чертёж крупнее"
                  }
                  title={bigDrawing ? "Уменьшить чертёж" : "Чертёж крупнее"}
                  className="absolute top-0 right-0 flex size-8 items-center justify-center rounded-lg border border-[color:var(--line)] bg-[var(--surface-strong)]/90 text-[var(--muted)] backdrop-blur transition hover:text-[var(--foreground)] lg:hidden"
                >
                  {bigDrawing ? (
                    <Minimize2 className="size-4" />
                  ) : (
                    <Maximize2 className="size-4" />
                  )}
                </button>
              </div>
              {/* Условные знаки: как читать чертёж. */}
              <p
                className={cn(
                  "mt-1 flex flex-wrap justify-center gap-x-3 gap-y-0.5 text-[10.5px] leading-4 text-[var(--muted)]",
                  view === "3d" && "hidden",
                )}
              >
                <span>○ глухое</span>
                <span>● насквозь</span>
                <span>◌ с обратной (B)</span>
                <span>▭ в торец</span>
                {edgedSides?.length ? <span>┅ кромка</span> : null}
                <span>0 — начало координат</span>
                <span className="basis-full text-center">
                  {edgedSides?.length && edgeThickness
                    ? (() => {
                        const second =
                          edgeThickness2 && edgeSides2?.length
                            ? edgeSides2
                            : [];
                        const thick = (side: PartSide) =>
                          second.includes(side)
                            ? (edgeThickness2 ?? edgeThickness)
                            : edgeThickness;
                        const minus = (sides: PartSide[]) =>
                          edgedSides
                            .filter((item) => sides.includes(item))
                            .reduce((sum, item) => sum + thick(item), 0);
                        const mm = (value: number) =>
                          String(Math.round(value * 10) / 10).replace(".", ",");
                        const label = second.length
                          ? `${mm(edgeThickness)} и ${mm(edgeThickness2 ?? 0)} мм`
                          : `${mm(edgeThickness)} мм`;
                        return `Размеры и отступы — готовой детали с кромкой ${label}: ${length}×${width}. Пила отрежет ≈${mm(length - minus(["left", "right"]))}×${mm(width - minus(["top", "bottom"]))}, кромка доведёт до размера.`;
                      })()
                    : "Отступы — от края готовой детали с кромкой."}
                </span>
              </p>
            </div>

            <div className="grid min-w-0 content-start gap-2 p-3 sm:p-4 lg:overflow-y-auto">
              {copyOpen ? (
                <div className="grid gap-2 rounded-xl border border-[var(--accent)] p-3">
                  <p className="text-sm font-semibold">
                    Скопировать присадку на детали
                  </p>
                  <div className="grid gap-1 text-[13px]">
                    <label className="flex items-start gap-2">
                      <input
                        type="radio"
                        name="drill-copy-mode"
                        checked={copyOptions.mode === "replace"}
                        onChange={() =>
                          setCopyOptions((current) => ({
                            ...current,
                            mode: "replace",
                          }))
                        }
                        className="mt-1"
                      />
                      <span>
                        <b>Заменить</b> — присадка на выбранных деталях станет
                        такой же
                      </span>
                    </label>
                    <label className="flex items-start gap-2">
                      <input
                        type="radio"
                        name="drill-copy-mode"
                        checked={copyOptions.mode === "add"}
                        onChange={() =>
                          setCopyOptions((current) => ({
                            ...current,
                            mode: "add",
                          }))
                        }
                        className="mt-1"
                      />
                      <span>
                        <b>Добавить</b> — к той присадке, что уже есть
                      </span>
                    </label>
                    <label className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={copyOptions.mirror}
                        onChange={(event) =>
                          setCopyOptions((current) => ({
                            ...current,
                            mirror: event.target.checked,
                          }))
                        }
                        className="mt-1"
                      />
                      <span>
                        <b>Зеркально</b> — для парной детали (левая ↔ правая
                        боковина): {edgeName("top", role, SIDE_LABELS)} и{" "}
                        {edgeName("bottom", role, SIDE_LABELS)} меняются местами
                      </span>
                    </label>
                  </div>
                  <p className="text-[12px] leading-5 text-[var(--muted)]">
                    Детали того же размера отмечены сразу.
                  </p>
                  <div className="grid max-h-60 gap-1 overflow-y-auto">
                    {copyTargets.map((target) => (
                      <label
                        key={target.id}
                        className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] hover:bg-[var(--surface)]"
                      >
                        <input
                          type="checkbox"
                          checked={copyIds.has(target.id)}
                          onChange={() => toggleCopyId(target.id)}
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {target.title || "Деталь"}{" "}
                          <span className="text-[var(--muted)]">
                            {target.size}
                            {target.holes > 0
                              ? ` · уже ${target.holes} отв.`
                              : ""}
                          </span>
                        </span>
                        {target.sameSize ? (
                          <span className="shrink-0 text-[11px] text-[var(--accent)]">
                            тот же размер
                          </span>
                        ) : null}
                      </label>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={applyCopy}
                      disabled={copyIds.size === 0}
                      className="inline-flex h-9 items-center rounded-full bg-[var(--accent)] px-4 text-[13px] font-semibold text-[var(--accent-ink)] disabled:opacity-40"
                    >
                      Скопировать ({copyIds.size})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCopyOpen(false)}
                      className="inline-flex h-9 items-center rounded-full border border-[color:var(--line)] px-4 text-[13px]"
                    >
                      Отмена
                    </button>
                  </div>
                </div>
              ) : null}

              {!tourSeen ? (
                <DrillingTour
                  onShow3d={() => {
                    setView("3d");
                    hideTour();
                  }}
                  onHide={hideTour}
                />
              ) : null}
              {guideOpen ? (
                <DrillingGuide
                  withRole={Boolean(onRoleChange)}
                  movable={hasEditable || value.length === 0}
                  steps={[
                    Boolean(role) || value.length > 0,
                    value.length > 0,
                    touched,
                  ]}
                  onHide={() => toggleGuide(false)}
                />
              ) : null}
              {/* Что делать дальше — одной строкой, по тому, что уже есть. */}
              <p
                key={`${nextStep.key}-${notice ?? ""}`}
                role="status"
                className={cn(
                  "drill-rise flex items-start gap-2 rounded-xl px-3 py-2 text-[13px] leading-5",
                  nextStep.tone === "warn"
                    ? "bg-[#fef3c7] text-[#7c3a06]"
                    : nextStep.tone === "done"
                      ? "bg-[#e8f3ec] text-[#1f5a37]"
                      : "bg-[var(--surface)] text-[var(--foreground)]",
                )}
              >
                <span aria-hidden className="shrink-0">
                  {nextStep.icon}
                </span>
                <span className="grid gap-0.5">
                  {/* Сообщение после действия (шаблон детали, копирование)
                      идёт в ту же строку, а не отдельной плашкой. */}
                  {/* При ошибке «Поставили…» сбивает с толку: прячем. */}
                  {notice && nextStep.tone !== "warn" ? (
                    <span className="font-medium">{notice}</span>
                  ) : null}
                  <span
                    className={
                      notice && nextStep.tone !== "warn"
                        ? "opacity-80"
                        : undefined
                    }
                  >
                    {nextStep.text}
                  </span>
                </span>
              </p>
              {onRoleChange ? (
                <div className="flex items-center gap-2 text-[13px]">
                  <span className="text-[var(--muted)]">Деталь:</span>
                  <button
                    type="button"
                    onClick={() => setRoleScreen(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[color:var(--line)] px-3 py-1 font-semibold hover:border-[var(--foreground)]"
                  >
                    {role ? PART_ROLE_LABELS[role] : "не выбрана"}
                    <span className="font-normal text-[var(--muted)]">
                      · изменить
                    </span>
                  </button>
                  {beforeTemplate ? (
                    <button
                      type="button"
                      onClick={undoTemplate}
                      className="text-[12px] font-semibold text-[var(--accent)] underline underline-offset-2"
                    >
                      Вернуть как было
                    </button>
                  ) : null}
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--accent)] text-[14px] font-semibold text-[var(--accent)] transition hover:bg-[var(--accent)]/5"
              >
                <Plus className="size-4" />
                Добавить фурнитуру
              </button>
              {value.map((item) => {
                if (item.manual && onOperations)
                  return (
                    <button
                      type="button"
                      key={item.id}
                      onClick={() => setManualOpen(true)}
                      className="rounded-lg border border-[var(--line)] p-2 text-left text-sm"
                    >
                      {item.manual === "punch" ? "Кернение" : "Отверстие"} ·{" "}
                      {item.back ? "B" : "A"} · Ø{item.holes[0].diameter} ·{" "}
                      {item.holes[0].depth
                        ? item.holes[0].depth + " мм"
                        : "насквозь"}{" "}
                      · изменить
                    </button>
                  );
                const definition = HARDWARE[item.kind];
                const count = byItem.get(item.id)?.length ?? 0;
                const open = selected === item.id;
                const depthOpen = expanded.has(item.id);
                const itemWarnings = warnings.get(item.id) ?? [];
                if (item.kind === "bazis") {
                  return (
                    <BazisHolesCard
                      key={item.id}
                      holes={byItem.get(item.id) ?? []}
                      selected={selected === item.id}
                      onSelect={() => setSelected(item.id)}
                      onRemove={() =>
                        change(value.filter((other) => other.id !== item.id))
                      }
                    />
                  );
                }
                return (
                  <div
                    key={item.id}
                    id={`drill-card-${item.id}`}
                    className={cn(
                      "drill-rise grid rounded-xl border transition-[border-color,box-shadow,background-color] duration-200",
                      open
                        ? "border-[var(--accent)] bg-[var(--surface-strong)] shadow-[0_0_0_3px_rgba(196,83,43,0.1)]"
                        : "border-[color:var(--line)] hover:border-[#cbbfae]",
                    )}
                  >
                    {/* Строка фурнитуры: нажатие раскрывает поля. */}
                    <button
                      type="button"
                      onClick={() => setSelected(open ? null : item.id)}
                      aria-expanded={open}
                      className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left"
                    >
                      <span
                        aria-hidden
                        className="mt-1.5 size-2.5 shrink-0 rounded-full transition-colors"
                        style={{
                          background: open
                            ? "var(--accent)"
                            : colorOf.get(item.id),
                        }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-semibold text-[var(--foreground)]">
                          {itemLabel(item)}
                          <span className="ml-1.5 font-normal text-[var(--muted)]">
                            {count} отв.
                          </span>
                          {itemWarnings.some(isDrillingError) ? (
                            <span className="ml-1.5 text-[#b42318]">⚠</span>
                          ) : itemWarnings.some(
                              (warning) => warning.level === "check",
                            ) ? (
                            <span className="ml-1.5 text-[#b45309]">⚠</span>
                          ) : itemWarnings.length > 0 ? (
                            <span className="ml-1.5 text-[var(--muted)]">
                              💡
                            </span>
                          ) : null}
                        </span>
                        <span className="block text-[12px] leading-5 text-[var(--muted)]">
                          {describeItem(item, role)}
                        </span>
                      </span>
                      <ChevronDown
                        aria-hidden
                        className={cn(
                          "mt-1 size-4 shrink-0 text-[var(--muted)] transition-transform duration-300",
                          open && "rotate-180",
                        )}
                      />
                    </button>
                    {[...itemWarnings]
                      .sort(
                        (a, b) =>
                          WARNING_ORDER[a.level ?? "error"] -
                          WARNING_ORDER[b.level ?? "error"],
                      )
                      .map((warning) => {
                        const level = warning.level ?? "error";
                        const look = WARNING_LOOK[level];
                        return (
                          <div
                            key={warning.text}
                            role={level === "hint" ? "note" : "alert"}
                            className={cn(
                              "mx-3 mb-2 grid gap-1 rounded-lg px-2.5 py-1.5 text-[12px] leading-5",
                              look.box,
                            )}
                          >
                            <span className="flex items-start gap-1.5">
                              <span aria-hidden>{look.icon}</span>
                              <span className="min-w-0 flex-1">
                                <b className="font-semibold">{look.label}</b>{" "}
                                {warning.text}
                              </span>
                            </span>
                            <span className="flex flex-wrap justify-end gap-1.5">
                              {level !== "hint" ? (
                                <button
                                  type="button"
                                  onClick={() => showOnDrawing(item.id)}
                                  className={cn(
                                    "rounded-md border px-2 py-0.5 text-[12px] font-semibold",
                                    look.ghost,
                                  )}
                                >
                                  Показать на чертеже
                                </button>
                              ) : null}
                              {warning.fix ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    update(item.id, warning.fix!.patch);
                                    setFlash((current) => ({
                                      id: item.id,
                                      key: (current?.key ?? 0) + 1,
                                    }));
                                  }}
                                  className={cn(
                                    "rounded-md px-2 py-0.5 text-[12px] font-semibold text-white",
                                    look.button,
                                  )}
                                >
                                  {warning.fix.label}
                                </button>
                              ) : warning.field ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    fixWarning(item.id, warning.field)
                                  }
                                  className={cn(
                                    "rounded-md px-2 py-0.5 text-[12px] font-semibold text-white",
                                    look.button,
                                  )}
                                >
                                  Исправить
                                </button>
                              ) : null}
                            </span>
                          </div>
                        );
                      })}
                    {/* Поля — только у раскрытой: плавно, без прыжков. */}
                    <div
                      className={cn(
                        "grid transition-[grid-template-rows] duration-300 ease-out",
                        open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                      )}
                    >
                      <div className="min-h-0 overflow-hidden" inert={!open}>
                        <div className="grid gap-2 border-t border-[color:var(--line)] px-3 pt-2.5 pb-3">
                          <div className="flex items-center gap-2 text-[12px]">
                            <span className="text-[var(--muted)]">Край:</span>
                            <select
                              aria-label="Край"
                              className={cn(
                                inputClass,
                                "h-8 w-auto text-[12px]",
                              )}
                              value={item.side}
                              onChange={(event) =>
                                update(item.id, {
                                  side: event.target.value as PartSide,
                                })
                              }
                            >
                              {SIDES.map((option) => (
                                <option key={option} value={option}>
                                  {edgeName(option, role, SIDE_LABELS)}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                change(
                                  value.filter((other) => other.id !== item.id),
                                )
                              }
                              className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--accent)]"
                            >
                              <Trash2 className="size-4" />
                              Убрать
                            </button>
                          </div>
                          {item.kind === "faceRow" && item.linkedFrom ? (
                            <p className="rounded-lg bg-[#e8f3ec] px-2.5 py-1.5 text-[12px] leading-5 text-[#1f5a37]">
                              Эти отверстия — ответ под крепёж соседней детали.
                              Меняете крепёж там — здесь они встают сами.
                            </p>
                          ) : null}
                          {isLinkable(item) &&
                          onLinkConnectors &&
                          copyTargets.length > 0 ? (
                            <LinkConnector
                              item={item}
                              targets={copyTargets}
                              partWidth={width}
                              role={role}
                              onApply={(ids, link) => {
                                onLinkConnectors(ids, item, link);
                                setNotice(
                                  `Ответные отверстия поставлены на ${ids.length} ${ids.length === 1 ? "деталь" : ids.length < 5 ? "детали" : "деталей"}. Двигаете крепёж здесь — на боковине он двигается сам.`,
                                );
                              }}
                            />
                          ) : null}
                          {item.kind === "hingePlate" && item.linkedFrom ? (
                            <p className="rounded-lg bg-[#e8f3ec] px-2.5 py-1.5 text-[12px] leading-5 text-[#1f5a37]">
                              Планки связаны с петлями двери: меняете петли на
                              двери — планки здесь встают так же.
                            </p>
                          ) : null}
                          {item.kind === "hinge" ? (
                            <>
                              <HingeModelPicker
                                item={item}
                                onChange={(patch) => update(item.id, patch)}
                              />
                              <PartnerChoice
                                value={item.partner}
                                onChange={(partner) =>
                                  update(item.id, { partner })
                                }
                              />
                              {onLinkPlates && copyTargets.length > 0 ? (
                                <LinkPlates
                                  targets={copyTargets}
                                  onApply={(ids) => {
                                    onLinkPlates(ids, item);
                                    setNotice(
                                      `Планки поставлены на ${ids.length} ${ids.length === 1 ? "деталь" : ids.length < 5 ? "детали" : "деталей"}. Двигаете петли — планки двигаются сами.`,
                                    );
                                  }}
                                />
                              ) : null}
                            </>
                          ) : item.kind === "minifix" ? (
                            <ConnectorModelPicker
                              item={item}
                              onChange={(patch) => update(item.id, patch)}
                            />
                          ) : item.kind === "shelfPins" ? (
                            <ShelfPinPicker
                              item={item}
                              onChange={(patch) => update(item.id, patch)}
                            />
                          ) : item.kind === "handle" ||
                            item.kind === "slide" ? (
                            <QuickSizes
                              label={
                                item.kind === "handle"
                                  ? "Межосевое ручки:"
                                  : "Длина направляющей:"
                              }
                              values={
                                item.kind === "handle"
                                  ? HANDLE_SPACINGS
                                  : SLIDE_LENGTHS
                              }
                              current={item.spacing}
                              onPick={(spacing) => update(item.id, { spacing })}
                              note={
                                item.kind === "slide"
                                  ? "Nuomi YOUTH и MEHR, SMART, SO-CLASS, Push open, Hettich Actro YOU — из каталога. Точные места крепежа проверит технолог."
                                  : undefined
                              }
                            />
                          ) : null}
                          {hasOwnPlaces(item) &&
                          item.count > 1 &&
                          item.count <= 12 ? (
                            <PlacesEditor
                              item={item}
                              length={length}
                              width={width}
                              onChange={(patch) => update(item.id, patch)}
                            />
                          ) : null}
                          <div className="grid grid-cols-4 items-end gap-1.5">
                            {definition.fields.map((field) => (
                              <NumberField
                                key={field}
                                field={field}
                                invalid={itemWarnings.some(
                                  (warning) => warning.field === field,
                                )}
                                label={fieldLabel(field, item)}
                                title={FIELD_LABELS[field]}
                                value={item[field]}
                                step={field === "indent" ? 0.5 : 1}
                                onFocus={() => {
                                  setSelected(item.id);
                                  setFocusField(field);
                                  editing.current = { pushed: false };
                                }}
                                onBlur={() => {
                                  setFocusField(null);
                                  editing.current = null;
                                }}
                                help={{
                                  open:
                                    help?.id === item.id &&
                                    help.field === field,
                                  onToggle: () =>
                                    setHelp((current) =>
                                      current?.id === item.id &&
                                      current.field === field
                                        ? null
                                        : { id: item.id, field },
                                    ),
                                }}
                                onChange={(next) =>
                                  update(item.id, { [field]: next })
                                }
                              />
                            ))}
                          </div>
                          {help?.id === item.id ? (
                            <FieldHelp
                              key={help.field}
                              field={help.field}
                              item={item}
                              sideName={edgeName(
                                item.side,
                                role,
                                SIDE_LABELS,
                              ).replace(" край", "")}
                            />
                          ) : null}
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]">
                            <button
                              type="button"
                              onClick={() => toggleExpanded(item.id)}
                              aria-expanded={depthOpen}
                              className="text-[var(--muted)] underline underline-offset-2 hover:text-[var(--foreground)]"
                            >
                              {depthOpen
                                ? "Скрыть диаметр и глубину"
                                : `${item.holes
                                    .filter(
                                      (_, index) =>
                                        item.kind !== "hinge" ||
                                        index === 0 ||
                                        hingeModel(item.model),
                                    )
                                    .map(
                                      (hole, index) =>
                                        `Ø${String(hole.diameter).replace(".", ",")} ${depthText(item, index, hole.depth)}`,
                                    )
                                    .join(" и ")} · изменить`}
                            </button>
                            <label className="flex items-center gap-1.5">
                              <input
                                type="checkbox"
                                checked={item.mirror}
                                onChange={(event) =>
                                  update(item.id, {
                                    mirror: event.target.checked,
                                  })
                                }
                              />
                              И у противоположного края («
                              {edgeName(
                                OPPOSITE_SIDE[item.side],
                                role,
                                SIDE_LABELS,
                              ).replace(" край", "")}
                              »)
                            </label>
                            {item.kind !== "confirmatEdge" &&
                            item.kind !== "dowelEdge" &&
                            item.kind !== "edgeFitting" &&
                            !(item.kind === "hole" && item.edge) ? (
                              <label
                                className="flex items-center gap-1.5"
                                title="Пласть B — обратная сторона детали. На чертеже такие отверстия пунктиром."
                              >
                                <input
                                  type="checkbox"
                                  checked={item.back === true}
                                  onChange={(event) =>
                                    update(item.id, {
                                      back: event.target.checked || undefined,
                                    })
                                  }
                                />
                                С обратной стороны (пласть B)
                              </label>
                            ) : null}
                            {item.kind === "hole" ? (
                              <label className="flex items-center gap-1.5">
                                <input
                                  type="checkbox"
                                  checked={item.edge}
                                  onChange={(event) =>
                                    update(item.id, {
                                      edge: event.target.checked,
                                    })
                                  }
                                />
                                В торец
                              </label>
                            ) : null}
                          </div>
                          {depthOpen
                            ? item.holes.map((hole, index) =>
                                item.kind === "hinge" &&
                                index > 0 &&
                                !hingeModel(item.model) ? null : (
                                  <div
                                    key={index}
                                    className="grid grid-cols-[minmax(0,1fr)_72px_72px] items-end gap-1.5"
                                  >
                                    <span className="pb-2 text-[12px] leading-tight font-medium">
                                      {definition.holeLabels[index]}
                                    </span>
                                    <NumberField
                                      label="Ø, мм"
                                      value={hole.diameter}
                                      onChange={(next) =>
                                        update(item.id, {
                                          holes: item.holes.map(
                                            (spec, specIndex) =>
                                              specIndex === index
                                                ? { ...spec, diameter: next }
                                                : spec,
                                          ),
                                        })
                                      }
                                    />
                                    <NumberField
                                      field="depth"
                                      invalid={itemWarnings.some(
                                        (warning) => warning.field === "depth",
                                      )}
                                      label={
                                        isEdgeHole(item, index)
                                          ? "Глубина, мм"
                                          : "Глубина, 0 — насквозь"
                                      }
                                      value={hole.depth}
                                      onChange={(next) =>
                                        update(item.id, {
                                          holes: item.holes.map(
                                            (spec, specIndex) =>
                                              specIndex === index
                                                ? { ...spec, depth: next }
                                                : spec,
                                          ),
                                        })
                                      }
                                    />
                                  </div>
                                ),
                              )
                            : null}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              <DrillingProTools
                items={value}
                byItem={byItem}
                length={length}
                width={width}
                thickness={thickness}
                role={role}
                onApply={(items, templateRole) => {
                  change(items);
                  if (templateRole && onRoleChange) onRoleChange(templateRole);
                  setSelected(null);
                  setNotice("Шаблон поставлен. Если не то — «Отменить» внизу.");
                }}
              />

              <details
                ref={millingBox}
                open={millingOpen}
                onToggle={(event) => setMillingOpen(event.currentTarget.open)}
                className="scroll-mt-2 rounded-xl border border-[color:var(--line)] px-3 py-2"
              >
                <summary className="cursor-pointer text-[13px] font-semibold">
                  Фрезеровка: вырез угла, скругления, скосы, пазы
                </summary>
                <div className="mt-3 grid gap-3">
                  <div className="grid gap-2">
                    {notches.map((notch, index) => {
                      const change = (patch: Partial<PartNotch>) =>
                        setNotches(
                          notches.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, ...patch } : item,
                          ),
                        );
                      return (
                        <div
                          key={index}
                          className="grid gap-2 rounded-lg bg-[var(--surface)] p-2"
                        >
                          <div className="flex items-center justify-between gap-2 text-[12px] font-semibold">
                            Вырез угла {index + 1}
                            <button
                              type="button"
                              onClick={() =>
                                setNotches(
                                  notches.filter(
                                    (_, itemIndex) => itemIndex !== index,
                                  ),
                                )
                              }
                              className="text-[12px] font-normal text-[var(--muted)] underline underline-offset-2"
                            >
                              Убрать
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                            <label className="col-span-2 grid gap-1 text-[11px] text-[var(--muted)] sm:col-span-1">
                              Угол
                              <select
                                className={inputClass}
                                value={notch.corner}
                                onChange={(event) =>
                                  change({
                                    corner: event.target.value as PartCorner,
                                  })
                                }
                              >
                                {CORNERS.map((corner) => (
                                  <option
                                    key={corner}
                                    value={corner}
                                    disabled={
                                      corner !== notch.corner &&
                                      notches.some(
                                        (item) => item.corner === corner,
                                      )
                                    }
                                  >
                                    {CORNER_LABELS[corner]}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <NumberField
                              label={`По длине (${length}), мм`}
                              value={notch.along}
                              invalid={
                                !(notch.along > 0 && notch.along < length)
                              }
                              onChange={(along) => change({ along })}
                            />
                            <NumberField
                              label={`По ширине (${width}), мм`}
                              value={notch.across}
                              invalid={
                                !(notch.across > 0 && notch.across < width)
                              }
                              onChange={(across) => change({ across })}
                            />
                          </div>
                          <label className="flex items-center gap-2 text-[12px]">
                            <input
                              type="checkbox"
                              checked={notch.edge}
                              onChange={(event) =>
                                change({ edge: event.target.checked })
                              }
                            />
                            Кромка по вырезу (
                            {Math.round(notch.along + notch.across)} мм)
                          </label>
                        </div>
                      );
                    })}
                    {notchError ? (
                      <p
                        role="alert"
                        className="text-[12px] leading-5 text-[#b42318]"
                      >
                        {notchError}
                      </p>
                    ) : null}
                    {notches.length < 4 ? (
                      <button
                        type="button"
                        onClick={() => {
                          const corner =
                            CORNERS.find(
                              (item) =>
                                !notches.some((notch) => notch.corner === item),
                            ) ?? "topLeft";
                          setNotches([
                            ...notches,
                            {
                              corner,
                              along: Math.round(length / 2),
                              across: Math.round(width / 2),
                              edge: false,
                            },
                          ]);
                        }}
                        className="justify-self-start rounded-full border border-[color:var(--line)] px-3 py-1.5 text-[13px] font-medium"
                      >
                        + Вырез угла (Г-образная деталь, ступенька)
                      </button>
                    ) : null}
                    <p className="text-[12px] leading-5 text-[var(--muted)]">
                      Вводите размер всей заготовки, а вырез — отдельно: сколько
                      мм убрать по длине и по ширине от выбранного угла. Чертёж
                      слева сразу покажет форму. Внутренний угол выреза остаётся
                      со скруглением радиусом фрезы.
                    </p>
                  </div>
                  <div className="grid gap-2">
                    {grooves.map((groove, index) => {
                      const change = (patch: Partial<PartGroove>) =>
                        setGrooves(
                          grooves.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, ...patch } : item,
                          ),
                        );
                      return (
                        <div
                          key={index}
                          className="grid gap-2 rounded-lg bg-[var(--surface)] p-2"
                        >
                          <div className="flex items-center justify-between gap-2 text-[12px] font-semibold">
                            Паз {index + 1}: вдоль края
                            <button
                              type="button"
                              onClick={() =>
                                setGrooves(
                                  grooves.filter(
                                    (_, itemIndex) => itemIndex !== index,
                                  ),
                                )
                              }
                              className="text-[12px] font-normal text-[var(--muted)] underline underline-offset-2"
                            >
                              Убрать
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <label className="grid gap-1 text-[11px] text-[var(--muted)]">
                              Край
                              <select
                                className={inputClass}
                                value={groove.side}
                                onChange={(event) =>
                                  change({
                                    side: event.target.value as PartSide,
                                  })
                                }
                              >
                                {SIDES.map((item) => (
                                  <option key={item} value={item}>
                                    {edgeName(item, role, SIDE_LABELS)}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <NumberField
                              label="От края, мм"
                              value={groove.indent}
                              onChange={(indent) => change({ indent })}
                            />
                            <NumberField
                              label="Ширина, мм"
                              value={groove.width}
                              onChange={(next) => change({ width: next })}
                            />
                            <NumberField
                              label="Глубина, мм"
                              value={groove.depth}
                              onChange={(depth) => change({ depth })}
                            />
                          </div>
                        </div>
                      );
                    })}
                    {slots.map((slot, index) => {
                      const change = (patch: Partial<PartSlot>) =>
                        setSlots(
                          slots.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, ...patch } : item,
                          ),
                        );
                      return (
                        <div
                          key={`slot-${index}`}
                          className="grid gap-2 rounded-lg bg-[var(--surface)] p-2"
                        >
                          <div className="flex items-center justify-between gap-2 text-[12px] font-semibold">
                            Прорезь {fmtMm(slot.width)} × {fmtMm(slot.length)}
                            {slot.depth > 0
                              ? ` глубиной ${fmtMm(slot.depth)}`
                              : " насквозь"}
                            {slot.label ? ` · ${slot.label}` : ""}
                            <button
                              type="button"
                              onClick={() =>
                                setSlots(
                                  slots.filter(
                                    (_, itemIndex) => itemIndex !== index,
                                  ),
                                )
                              }
                              className="text-[12px] font-normal text-[var(--muted)] underline underline-offset-2"
                            >
                              Убрать
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <NumberField
                              label="Центр от левого края, мм"
                              value={slot.x}
                              onChange={(x) => change({ x })}
                            />
                            <NumberField
                              label="Центр от нижнего края, мм"
                              value={slot.y}
                              onChange={(y) => change({ y })}
                            />
                          </div>
                        </div>
                      );
                    })}
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setGrooves([
                            ...grooves,
                            {
                              side:
                                role === "side" || role === "roof"
                                  ? "bottom"
                                  : side,
                              indent: 16,
                              width: 4,
                              depth: Math.max(
                                6,
                                Math.min(10, Math.round(thickness / 2)),
                              ),
                            },
                          ])
                        }
                        className="justify-self-start rounded-full border border-[color:var(--line)] px-3 py-1.5 text-[13px] font-medium"
                      >
                        + Паз под ХДФ 4 мм
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setGrooves([
                            ...grooves,
                            { side, indent: 20, ...LED_GROOVE },
                          ])
                        }
                        className="justify-self-start rounded-full border border-[color:var(--line)] px-3 py-1.5 text-[13px] font-medium"
                      >
                        + Паз под LED-профиль 10×10
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {CORNERS.map((corner) => (
                      <NumberField
                        key={corner}
                        label={`${CORNER_LABELS[corner]} угол, радиус мм`}
                        value={milling?.corners[corner] ?? 0}
                        onChange={(next) => {
                          const base = milling ?? emptyMilling();
                          const updated = {
                            ...base,
                            corners: { ...base.corners, [corner]: next },
                          };
                          onMillingChange(
                            hasMilling(updated) ? updated : undefined,
                          );
                        }}
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {SIDES.map((item) => (
                      <label
                        key={item}
                        className="grid gap-1 text-[11px] text-[var(--muted)]"
                      >
                        Скос: {SIDE_LABELS[item]}
                        <select
                          className={inputClass}
                          value={milling?.bevels[item] ?? 0}
                          onChange={(event) => {
                            const base = milling ?? emptyMilling();
                            const updated = {
                              ...base,
                              bevels: {
                                ...base.bevels,
                                [item]: Number(event.target.value),
                              },
                            };
                            onMillingChange(
                              hasMilling(updated) ? updated : undefined,
                            );
                          }}
                        >
                          {BEVEL_ANGLES.map((angle) => (
                            <option key={angle} value={angle}>
                              {angle === 0
                                ? "без скоса"
                                : `${String(angle).replace(".", ",")}°`}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                  <p className="text-[12px] leading-5 text-[var(--muted)]">
                    Вырез, скругление и паз уходят в файл GibLab фрезеровкой,
                    скос — в заявку и в название детали. Паз идёт по лицевой
                    пласти на всю длину края.{" "}
                    {millingCost > 0
                      ? `На ${quantity} шт.: ${formatPrice(Math.round(millingCost))} по прайсу за метр (вырезы ${formatSitePrice(prices.cornerCut)} сом/м, скругления ${formatSitePrice(prices.milling)} сом/м, скосы ${formatSitePrice(prices.bevel)} сом/м, пазы ${formatSitePrice(prices.groove)} сом/м).`
                      : `Цена за метр: вырезы ${formatSitePrice(prices.cornerCut)} сом, скругления ${formatSitePrice(prices.milling)} сом, скосы ${formatSitePrice(prices.bevel)} сом, пазы ${formatSitePrice(prices.groove)} сом.`}
                  </p>
                </div>
              </details>
            </div>
          </div>
        )}

        {pickerOpen ? (
          <div className="drill-rise absolute inset-x-0 top-0 bottom-0 z-30 flex flex-col bg-[var(--surface-strong)]">
            <div className="flex items-center gap-2 border-b border-[color:var(--line)] px-3 py-2">
              <p className="min-w-0 flex-1 text-[15px] font-semibold">
                Добавить фурнитуру
              </p>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="Закрыть выбор фурнитуры"
                className="flex size-9 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface)]"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              <div className="mx-auto grid w-full max-w-3xl gap-3">
                <div className="flex items-center gap-3 rounded-xl bg-[var(--surface)] p-2.5">
                  <EdgePicker
                    length={length}
                    width={width}
                    side={side}
                    onSide={setSide}
                    role={role}
                  />
                  <div className="grid min-w-0 gap-1.5">
                    <p className="text-[13px] leading-5 text-[var(--foreground)]">
                      <span className="font-semibold">1. Край детали.</span>{" "}
                      Нажмите на нужный край на картинке.
                    </p>
                    <div className="flex flex-wrap gap-1 text-[12px]">
                      {SIDES.map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setSide(item)}
                          className={cn(
                            "rounded-full border px-2.5 py-1 whitespace-nowrap transition-colors",
                            item === side
                              ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                              : "border-[color:var(--line)] bg-[var(--surface-strong)]",
                          )}
                        >
                          {edgeName(item, role, SIDE_LABELS).replace(
                            " край",
                            "",
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <p className="text-[13px] font-semibold text-[var(--foreground)]">
                  2. Что поставить
                </p>
                <HardwarePicker
                  role={role}
                  side={side}
                  thickness={thickness}
                  length={length}
                  width={width}
                  onPick={add}
                  onMilling={(pick) => {
                    onMillingChange(pick.update(milling ?? emptyMilling()));
                    setNotice(pick.notice);
                    setPickerOpen(false);
                    setMillingOpen(true);
                  }}
                />
              </div>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[color:var(--line)] px-3 py-2.5 sm:px-4">
          <p className="min-w-0 flex-1 text-[13px] text-[var(--foreground)]">
            {price.holes > 0 ? (
              <>
                {quantity > 1 ? (
                  <>
                    {Math.round(price.holes / quantity)} отв. ·{" "}
                    {formatPrice(Math.round(price.cost / quantity))} за шт. ×{" "}
                    {quantity} ={" "}
                  </>
                ) : (
                  <>{price.holes} отв. — </>
                )}
                <span className="font-semibold">{formatPrice(price.cost)}</span>
                <span className="hidden text-[var(--muted)] sm:inline">
                  {" "}
                  · только сверление
                </span>
                {price.unpricedHoles > 0
                  ? ` (ещё ${price.unpricedHoles} отв. без цены, посчитает менеджер)`
                  : ""}
                {warnings.errors > 0 ? (
                  <span className="font-medium text-[#b42318]">
                    {" "}
                    · ⚠ есть ошибки, цена может измениться
                  </span>
                ) : null}
              </>
            ) : warnings.errors > 0 ? (
              <span className="font-medium text-[#b42318]">
                ⚠ Отверстия не посчитаны — в фурнитуре ошибка. Нажмите
                «Исправить».
              </span>
            ) : (
              <span className="text-[var(--muted)]">
                Отверстий пока нет.
                <span className="hidden sm:inline">
                  {" "}
                  Выберите деталь или добавьте фурнитуру.
                </span>
              </span>
            )}
          </p>
          <div className="flex gap-2">
            {history.length > 0 ? (
              <button
                type="button"
                onClick={undo}
                title="Отменить последнее изменение (Ctrl+Z)"
                className="drill-rise inline-flex h-10 items-center gap-1.5 rounded-full border border-[color:var(--line)] px-3 text-sm font-semibold text-[var(--foreground)] hover:border-[var(--foreground)] sm:px-4"
              >
                <Undo2 className="size-4" />
                <span className="hidden sm:inline">Отменить</span>
              </button>
            ) : null}
            {onCopyTo && copyTargets.length > 0 ? (
              <button
                type="button"
                onClick={() => setCopyOpen((current) => !current)}
                disabled={value.length === 0}
                title={
                  value.length === 0
                    ? "Сначала добавьте фурнитуру"
                    : "Та же присадка на другие детали"
                }
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[color:var(--line)] px-4 text-sm font-semibold text-[var(--foreground)] hover:border-[var(--foreground)] disabled:opacity-40"
              >
                <CopyIcon className="size-4" />
                <span className="hidden sm:inline">Копировать на…</span>
                <span className="sm:hidden">Копировать</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center rounded-full bg-[var(--foreground)] px-5 text-sm font-semibold text-[var(--background)]"
            >
              Готово
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
