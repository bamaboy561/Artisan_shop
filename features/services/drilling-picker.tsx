"use client";

import type { ReactNode } from "react";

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
