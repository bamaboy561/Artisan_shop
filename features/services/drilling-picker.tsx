"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";
import {
  createHardware,
  type HardwareItem,
  type PartSide,
} from "./drilling-hardware";
import {
  dowelPlaces,
  minifixPlaces,
  type PartRole,
} from "./drilling-templates";
import { connectorModel } from "./connector-models";
import type { PartMilling } from "./part-milling";
import {
  CATALOG_STATUS_LABELS,
  catalogMatch,
  catalogStatus,
  searchCatalog,
  type CatalogProduct,
  type CatalogStatus,
} from "./hardware-catalog";

// Выбор фурнитуры карточками: что это и для чего, по группам. Крепёж
// («Эксцентрик», «Конфирмат», «Шкант») сам встаёт как надо: на боковине —
// отверстия в пласть, на крыше и дне — в торец. Если вид детали не выбран,
// карточка спрашивает, для какой детали.

type Variant = "side" | "roof";

/** Фрезеровка из карточки: что добавить и что сказать мебельщику. */
export type MillingPick = {
  update: (milling: PartMilling) => PartMilling;
  notice: string;
};

type Pick = {
  key: string;
  title: string;
  hint: string;
  icon: ReactNode;
  /** edge — длина выбранного края, мм: от неё зависит, сколько мест крепежа. */
  make?: (
    side: PartSide,
    thickness: number,
    variant: Variant,
    edge: number,
  ) => HardwareItem;
  /** Не отверстия, а фрезеровка: паз, прорезь. */
  mill?: (
    side: PartSide,
    thickness: number,
    variant: Variant | null,
    length: number,
    width: number,
  ) => MillingPick;
  /** Крепёж: на боковине и на крыше сверлится по-разному. */
  joint?: boolean;
};

const mm = (value: number) =>
  String(Math.round(value * 10) / 10).replace(".", ",");

// Навес LIBRA H1 (справочник Italiana Ferramenta, стр. 19): прорезь
// 12 × 54,5 в задней стенке, 18,5 мм от внутренней стороны боковины и
// 25 мм под крышей. Корпус считаем 16 мм.
const LIBRA = { width: 12, length: 54.5, fromSide: 18.5, belowTop: 25 };
const CASE_T = 16;

function libraSlots(side: PartSide, length: number, width: number) {
  const across = CASE_T + LIBRA.belowTop + LIBRA.length / 2;
  const along = CASE_T + LIBRA.fromSide;
  const slot = { width: LIBRA.width, length: LIBRA.length, depth: 0 };
  const label = "навес LIBRA H1";
  switch (side) {
    case "top":
    case "bottom": {
      const y = side === "top" ? width - across : across;
      return [along, length - along].map((x) => ({
        ...slot,
        x,
        y,
        vertical: true,
        label,
      }));
    }
    case "left":
    case "right": {
      const x = side === "right" ? length - across : across;
      return [along, width - along].map((y) => ({
        ...slot,
        x,
        y,
        vertical: false,
        label,
      }));
    }
  }
}

const round = (value: number) => Math.round(value * 10) / 10;

const icon = (children: ReactNode) => (
  <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
    {children}
  </svg>
);

const ACCENT = "var(--accent)";
const MUTED = "#6E6B63";

const GROUPS: { title: string; picks: Pick[] }[] = [
  {
    title: "Соединить детали",
    picks: [
      {
        key: "minifix",
        title: "Эксцентрик",
        hint: "стяжка, шкаф можно разобрать",
        joint: true,
        icon: icon(
          <>
            <circle
              cx="15"
              cy="15"
              r="10"
              fill="none"
              stroke={ACCENT}
              strokeWidth="2.5"
            />
            <path d="M9 15h12" stroke={ACCENT} strokeWidth="2.5" />
          </>,
        ),
        // На боковине — отверстие под шток, на крыше — корпус и канал.
        make: (side, t, variant, edge) =>
          variant === "side"
            ? {
                ...createHardware("faceRow", side),
                ...minifixPlaces(edge),
                indent: round(t / 2),
                mirror: true,
                holes: [{ diameter: 5, depth: 12 }],
              }
            : {
                ...createHardware("minifix", side),
                ...minifixPlaces(edge),
                mirror: true,
              },
      },
      {
        key: "confirmat",
        title: "Конфирмат",
        hint: "винт-стяжка, крепко и недорого",
        joint: true,
        icon: icon(
          <>
            <path d="M8 6h14v4H8z" fill={ACCENT} />
            <path d="M15 10v15" stroke={ACCENT} strokeWidth="3" />
          </>,
        ),
        make: (side, t, variant, edge) =>
          variant === "side"
            ? {
                ...createHardware("faceRow", side),
                ...minifixPlaces(edge),
                indent: round(t / 2),
                mirror: true,
                holes: [{ diameter: 7, depth: 0 }],
              }
            : {
                ...createHardware("confirmatEdge", side),
                ...minifixPlaces(edge),
                mirror: true,
              },
      },
      {
        key: "dowel",
        title: "Шкант",
        hint: "штырь, держит детали ровно",
        joint: true,
        icon: icon(
          <>
            <rect x="11" y="4" width="8" height="22" rx="3" fill="#c99558" />
            <path d="M11 9h8M11 13h8M11 17h8M11 21h8" stroke="#a87a42" />
          </>,
        ),
        make: (side, t, variant, edge) =>
          variant === "side"
            ? {
                ...createHardware("faceRow", side),
                ...dowelPlaces(edge),
                indent: round(t / 2),
                mirror: true,
                holes: [{ diameter: 8, depth: 12 }],
              }
            : {
                ...createHardware("dowelEdge", side),
                ...dowelPlaces(edge),
                mirror: true,
                holes: [{ diameter: 8, depth: 20 }],
              },
      },
    ],
  },
  {
    title: "Полки и двери",
    picks: [
      {
        key: "shelfPins",
        title: "Полкодержатели",
        hint: "полка на нужной высоте",
        icon: icon(
          <>
            <path d="M5 16h20" stroke={MUTED} strokeWidth="3" />
            <circle cx="9" cy="21" r="2" fill={ACCENT} />
            <circle cx="21" cy="21" r="2" fill={ACCENT} />
          </>,
        ),
        make: (side) => createHardware("shelfPins", side),
      },
      {
        key: "hinge",
        title: "Петля",
        hint: "чашка Ø35 на двери",
        icon: icon(
          <>
            <circle
              cx="12"
              cy="15"
              r="7"
              fill="none"
              stroke={ACCENT}
              strokeWidth="2.5"
            />
            <path d="M19 15h7" stroke={MUTED} strokeWidth="3" />
          </>,
        ),
        make: (side) => createHardware("hinge", side),
      },
      {
        key: "hingePlate",
        title: "Планка петли",
        hint: "на боковину, напротив петли",
        icon: icon(
          <>
            <rect
              x="9"
              y="6"
              width="12"
              height="18"
              rx="2"
              fill="none"
              stroke={MUTED}
              strokeWidth="2"
            />
            <circle cx="15" cy="11" r="1.8" fill={ACCENT} />
            <circle cx="15" cy="19" r="1.8" fill={ACCENT} />
          </>,
        ),
        make: (side) => createHardware("hingePlate", side),
      },
    ],
  },
  {
    title: "Паз и задняя стенка",
    picks: [
      {
        key: "hdfGroove",
        title: "Паз под ХДФ 4 мм",
        hint: "задняя стенка в паз",
        icon: icon(
          <>
            <rect x="4" y="6" width="22" height="18" rx="2" fill="#e9e2d6" />
            <path d="M4 19h22" stroke={ACCENT} strokeWidth="3" />
          </>,
        ),
        // На боковине и крыше паз идёт вдоль заднего края.
        mill: (side, t, variant) => {
          const edge = variant ? "bottom" : side;
          const depth = Math.max(6, Math.min(10, Math.round(t / 2)));
          const indent = 16;
          return {
            update: (milling) => ({
              ...milling,
              grooves: [
                ...(milling.grooves ?? []),
                { side: edge, indent, width: 4, depth },
              ],
            }),
            notice: `Паз 4 × ${depth} мм в ${indent} мм от ${variant ? "заднего" : "выбранного"} края. ХДФ заходит в паз: режьте её на ${(depth - 1) * 2} мм больше проёма по ширине и высоте (по ${depth - 1} мм в каждый паз).`,
          };
        },
      },
    ],
  },
  {
    title: "Italiana Ferramenta",
    picks: [
      {
        key: "kintai",
        title: "KINTAI",
        hint: "скрытый полкодержатель",
        joint: true,
        icon: icon(
          <>
            <path d="M4 12h22v7H4z" fill="#e9e2d6" />
            <path d="M4 16.5h9" stroke={ACCENT} strokeWidth="3.5" />
            <path d="M13 16.5h7" stroke={ACCENT} strokeWidth="2" />
          </>,
        ),
        // В полке — две выборки в торец, в боковине — Ø5 × 9.
        make: (side, _t, variant, edge) =>
          variant === "side"
            ? {
                ...createHardware("shelfPins", side),
                holes: [{ diameter: 5, depth: 9 }],
              }
            : {
                ...createHardware("edgeFitting", side),
                ...minifixPlaces(edge),
              },
      },
      {
        key: "target",
        title: "TARGET J10",
        hint: "стяжка Ø10, плита 15–25",
        joint: true,
        icon: icon(
          <>
            <circle
              cx="11"
              cy="15"
              r="5"
              fill="none"
              stroke={ACCENT}
              strokeWidth="2.5"
            />
            <path d="M11 15h14" stroke={ACCENT} strokeWidth="3" />
          </>,
        ),
        make: (side, t, variant, edge) => {
          const model = connectorModel("if-target-j10")!;
          return variant === "side"
            ? {
                ...createHardware("faceRow", side),
                ...minifixPlaces(edge),
                indent: round(t / 2),
                mirror: true,
                holes: [{ ...model.partner }],
              }
            : {
                ...createHardware("minifix", side),
                ...minifixPlaces(edge),
                mirror: true,
                model: model.id,
                indent: model.indent,
                holes: model.holes.map((hole) => ({ ...hole })),
              };
        },
      },
      {
        key: "libra",
        title: "Навес LIBRA H1",
        hint: "прорези в задней стенке",
        icon: icon(
          <>
            <rect x="4" y="5" width="22" height="20" rx="2" fill="#e9e2d6" />
            <rect x="8" y="9" width="3.5" height="8" rx="1.75" fill={ACCENT} />
            <rect
              x="18.5"
              y="9"
              width="3.5"
              height="8"
              rx="1.75"
              fill={ACCENT}
            />
          </>,
        ),
        mill: (side, _t, _variant, length, width) => ({
          update: (milling) => ({
            ...milling,
            slots: [
              ...(milling.slots ?? []),
              ...libraSlots(side, length, width),
            ],
          }),
          notice: `Две прорези ${mm(LIBRA.width)} × ${mm(LIBRA.length)} насквозь под навесы LIBRA H1 у выбранного края (это верх шкафа): ${mm(LIBRA.fromSide)} мм от боковины и ${mm(LIBRA.belowTop)} мм под крышей, корпус ${CASE_T} мм. Другой корпус — поправьте места в «Фрезеровка».`,
        }),
      },
    ],
  },
  {
    title: "Другое",
    picks: [
      {
        key: "handle",
        title: "Ручка",
        hint: "2 отверстия на межосевом",
        icon: icon(
          <>
            <path
              d="M7 12c0 6 16 6 16 0"
              fill="none"
              stroke={MUTED}
              strokeWidth="3"
            />
            <circle cx="7" cy="12" r="2" fill={ACCENT} />
            <circle cx="23" cy="12" r="2" fill={ACCENT} />
          </>,
        ),
        make: (side) => createHardware("handle", side),
      },
      {
        key: "slide",
        title: "Направляющие ящика",
        hint: "кернения на боковину, по длине",
        icon: icon(
          <>
            <path d="M4 15h22" stroke={MUTED} strokeWidth="3" />
            <circle cx="7" cy="15" r="2" fill={ACCENT} />
            <circle cx="15" cy="15" r="2" fill={ACCENT} />
            <circle cx="23" cy="15" r="2" fill={ACCENT} />
          </>,
        ),
        // На боковине край — передний («перед», верхний на чертеже).
        make: (side, _t, variant) =>
          createHardware("slide", variant === "side" ? "top" : side),
      },
      {
        key: "hole",
        title: "Своё отверстие",
        hint: "любой диаметр и глубина",
        icon: icon(
          <circle
            cx="15"
            cy="15"
            r="6"
            fill="none"
            stroke={ACCENT}
            strokeWidth="2.5"
            strokeDasharray="3 2"
          />,
        ),
        make: (side) => createHardware("hole", side),
      },
    ],
  },
];

// Поиск по ассортименту сайта: мебельщик пишет, что купил («Sensys
// 8645», «Quadro 450», «AKS:128»), и ставит присадку этого изделия.
let catalogCache: Promise<CatalogProduct[]> | null = null;

function loadCatalog() {
  catalogCache ??= fetch("/api/catalog/hardware")
    .then((response) => (response.ok ? response.json() : { products: [] }))
    .then((data: { products?: CatalogProduct[] }) => data.products ?? [])
    .catch(() => {
      catalogCache = null;
      return [];
    });
  return catalogCache;
}

const STATUS_STYLE: Record<CatalogStatus, string> = {
  maker: "bg-emerald-50 text-emerald-800 border-emerald-200",
  shop: "bg-emerald-50 text-emerald-800 border-emerald-200",
  typical: "bg-amber-50 text-amber-800 border-amber-200",
  noDrill: "bg-stone-100 text-stone-600 border-stone-200",
  unknown: "bg-rose-50 text-rose-800 border-rose-200",
};

const STATUS_MARK: Record<CatalogStatus, string> = {
  maker: "✓",
  shop: "✓",
  typical: "!",
  noDrill: "—",
  unknown: "?",
};

function StatusBadge({ status }: { status: CatalogStatus }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10.5px] leading-none font-semibold",
        STATUS_STYLE[status],
      )}
    >
      {STATUS_MARK[status]} {CATALOG_STATUS_LABELS[status]}
    </span>
  );
}

function CatalogSearch({
  variant,
  side,
  thickness,
  edge,
  onPick,
}: {
  variant: Variant | null;
  side: PartSide;
  thickness: number;
  edge: number;
  onPick: (item: HardwareItem) => void;
}) {
  const [products, setProducts] = useState<CatalogProduct[] | null>(null);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<CatalogProduct | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  useEffect(() => {
    if (!query.trim() || products) return;
    let alive = true;
    void loadCatalog().then((list) => {
      if (alive) setProducts(list);
    });
    return () => {
      alive = false;
    };
  }, [query, products]);

  const results = useMemo(
    () => (products ? searchCatalog(products, query) : []),
    [products, query],
  );
  const match = chosen ? catalogMatch(chosen.name) : null;
  const status = chosen ? catalogStatus(chosen.name) : null;
  const make = match?.make ?? null;

  const add = (value: Variant) => {
    if (!make || !chosen) return;
    onPick(make(side, thickness, value, edge));
    setAdded(chosen.name);
  };

  return (
    <div className="grid gap-1.5 rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)] p-2">
      <label className="grid gap-1">
        <span className="text-[10.5px] font-bold tracking-[0.06em] text-[var(--muted)] uppercase">
          Фурнитура с нашего сайта
        </span>
        <input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setChosen(null);
            setAdded(null);
          }}
          placeholder="Например: Sensys 8645, Quadro 450, Rastex, AKS:128"
          className="w-full rounded-lg border border-[color:var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-[13px] outline-none focus:border-[var(--accent)]"
        />
      </label>
      {query.trim() && !chosen ? (
        products === null ? (
          <p className="text-[11.5px] text-[var(--muted)]">Ищем в каталоге…</p>
        ) : results.length ? (
          <ul className="grid gap-1">
            {results.map((product) => {
              const productStatus = catalogStatus(product.name);
              return (
                <li key={product.slug}>
                  <button
                    type="button"
                    onClick={() => setChosen(product)}
                    className="grid w-full gap-1 rounded-lg border border-[color:var(--line)] px-2 py-1.5 text-left hover:border-[var(--accent)]"
                  >
                    <span className="text-[12.5px] leading-tight text-[var(--foreground)]">
                      {product.name}
                    </span>
                    <StatusBadge status={productStatus} />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-[11.5px] text-[var(--muted)]">
            Такого товара в разделе «Фурнитура» нет. Попробуйте одно слово:
            серию или артикул.
          </p>
        )
      ) : null}
      {chosen && status ? (
        <div className="grid gap-1.5 rounded-lg border border-[color:var(--line)] bg-[var(--surface)] p-2">
          <p className="text-[12.5px] leading-tight font-semibold text-[var(--foreground)]">
            {chosen.name}
          </p>
          <StatusBadge status={status} />
          {match ? (
            <>
              <p className="text-[12px] leading-5 text-[var(--foreground)]">
                {match.family.note}
              </p>
              {match.family.source !== "—" ? (
                <p className="text-[10.5px] leading-4 text-[var(--muted)]">
                  Откуда: {match.family.source}
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-[12px] leading-5 text-[var(--foreground)]">
              Для этого товара схемы пока нет. Поставьте отверстия вручную или
              спросите технолога.
            </p>
          )}
          {make ? (
            match?.family.joint && !variant ? (
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["side", "на боковину"],
                    ["roof", "на крышу, дно, полку"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => add(value)}
                    className="rounded-full border border-[var(--accent)] px-2.5 py-1 text-[12px] font-semibold text-[var(--accent)]"
                  >
                    + {label}
                  </button>
                ))}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => add(variant ?? "roof")}
                className="justify-self-start rounded-full bg-[var(--accent)] px-3 py-1 text-[12px] font-semibold text-white"
              >
                + Поставить на деталь
              </button>
            )
          ) : null}
          {added ? (
            <p className="text-[11.5px] text-emerald-700">
              Добавлено. Места и отступы поправьте в карточке ниже.
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setChosen(null);
              setAdded(null);
            }}
            className="justify-self-start text-[11.5px] text-[var(--muted)] underline underline-offset-2"
          >
            ← к списку
          </button>
        </div>
      ) : null}
    </div>
  );
}

function roleVariant(role: PartRole | undefined): Variant | null {
  if (role === "side") return "side";
  if (role === "roof" || role === "shelf") return "roof";
  return null;
}

export function HardwarePicker({
  role,
  side,
  thickness,
  length,
  width,
  onPick,
  onMilling,
  className,
}: {
  role?: PartRole;
  side: PartSide;
  thickness: number;
  /** Размеры детали, мм: «Длина» по x, «Ширина» по y. */
  length: number;
  width: number;
  onPick: (item: HardwareItem) => void;
  onMilling?: (pick: MillingPick) => void;
  className?: string;
}) {
  const variant = roleVariant(role);
  const edge = side === "top" || side === "bottom" ? length : width;
  const cardClass =
    "flex min-w-0 items-center gap-2 rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)] px-2 py-1.5 text-left";

  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      <CatalogSearch
        variant={variant}
        side={side}
        thickness={thickness}
        edge={edge}
        onPick={onPick}
      />
      {GROUPS.map((group) => (
        <div key={group.title} className="grid gap-1.5">
          <p className="mt-1 text-[10.5px] font-bold tracking-[0.06em] text-[var(--muted)] uppercase">
            {group.title}
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {group.picks.map((pick) => {
              if (pick.mill && !onMilling) return null;
              const text = (
                <span className="min-w-0">
                  <span className="block text-[13px] leading-tight font-semibold text-[var(--foreground)]">
                    {pick.title}
                  </span>
                  <span className="block text-[11px] leading-tight text-[var(--muted)]">
                    {pick.hint}
                  </span>
                </span>
              );
              if (pick.joint && !variant) {
                // Вид детали не выбран: спрашиваем, на какую деталь.
                return (
                  <div key={pick.key} className={cn(cardClass, "col-span-2")}>
                    <span className="shrink-0">{pick.icon}</span>
                    <span className="min-w-0 flex-1">{text}</span>
                    <span className="grid w-[124px] shrink-0 gap-1">
                      {(
                        [
                          ["side", "на боковину"],
                          ["roof", "на крышу, дно"],
                        ] as const
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() =>
                            pick.make &&
                            onPick(pick.make(side, thickness, value, edge))
                          }
                          className="rounded-full border border-[color:var(--line)] px-2 py-1 text-left text-[11.5px] whitespace-nowrap hover:border-[var(--accent)] hover:text-[var(--accent)]"
                        >
                          + {label}
                        </button>
                      ))}
                    </span>
                  </div>
                );
              }
              return (
                <button
                  key={pick.key}
                  type="button"
                  onClick={() => {
                    if (pick.mill) {
                      onMilling?.(
                        pick.mill(side, thickness, variant, length, width),
                      );
                      return;
                    }
                    if (pick.make) {
                      onPick(
                        pick.make(side, thickness, variant ?? "roof", edge),
                      );
                    }
                  }}
                  className={cn(
                    cardClass,
                    "transition hover:border-[var(--accent)]",
                  )}
                >
                  <span className="shrink-0">{pick.icon}</span>
                  {text}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {variant ? (
        <p className="mt-1 text-[11.5px] leading-5 text-[var(--muted)]">
          Крепёж сам встаёт как нужно:{" "}
          {variant === "side"
            ? "на боковине — отверстия в пласть."
            : "на крыше, дне и полке — в торец."}
        </p>
      ) : null}
    </div>
  );
}
