"use client";

// «Проверьте заказ» перед отправкой: что изготовим, где сверлим, что ещё
// нужно решить. Для покупателя — простым языком, для мебельщика — полная
// ведомость отверстий по деталям.

import { Check, TriangleAlert } from "lucide-react";

import { cn } from "@/lib/utils";

import { connectorModel } from "./connector-models";
import {
  HARDWARE,
  SIDE_LABELS,
  hardwareHoles,
  type HardwareItem,
} from "./drilling-hardware";
import { holeTable } from "./drilling-pro";
import {
  PART_ROLE_LABELS,
  edgeName,
  type PartRole,
} from "./drilling-templates";
import { hingeModel } from "./hinge-models";

export type ReviewRow = {
  thickness?: number;
  id: string;
  title: string;
  length: number;
  width: number;
  quantity: number;
  role?: PartRole;
  hardware: HardwareItem[];
  milling?: string;
  status?: "error" | "none";
  problems?: string[];
};

const itemName = (item: HardwareItem) => {
  const hinge = item.kind === "hinge" ? hingeModel(item.model) : null;
  const connector = item.kind === "minifix" ? connectorModel(item.model) : null;
  const base = HARDWARE[item.kind].label.replace(/ \(.+\)$/, "");
  return hinge
    ? `${base} ${hinge.brand} ${hinge.name.replace(hinge.brand, "").trim()}`
    : connector
      ? connector.name
      : base;
};

const plural = (n: number, one: string, few: string, many: string) => {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
};

export function OrderReview({
  rows,
  material,
  edge,
  thickness,
  onOpenDrilling,
  materialCheck,
}: {
  rows: ReviewRow[];
  material: string;
  edge: string;
  thickness: number;
  onOpenDrilling: (id: string) => void;
  // Материал подставился сам и клиент его не подтвердил.
  materialCheck?: { onConfirm: () => void; onChange: () => void };
}) {
  const pieces = rows.reduce((sum, row) => sum + row.quantity, 0);
  const drilled = rows.filter((row) => row.hardware.length > 0 || row.milling);
  const errors = rows.filter((row) => row.status === "error");
  // Петли без планок на боковине и без ответа «почему».
  const linked = new Set(
    rows.flatMap((row) =>
      row.hardware.flatMap((item) =>
        item.kind === "hingePlate" && item.linkedFrom ? [item.linkedFrom] : [],
      ),
    ),
  );
  const hingesWithoutPlates = rows.filter((row) =>
    row.hardware.some(
      (item) => item.kind === "hinge" && !linked.has(item.id) && !item.partner,
    ),
  );
  const partnerNotes = rows.flatMap((row) =>
    row.hardware.flatMap((item) =>
      item.kind === "hinge" && item.partner
        ? [
            `${row.title}: ${
              item.partner === "made"
                ? "боковина уже есть"
                : item.partner === "self"
                  ? "планки клиент сверлит сам"
                  : "боковину добавит позже"
            }`,
          ]
        : [],
    ),
  );
  const doorsWithoutHinges = rows.filter(
    (row) =>
      row.role === "door" &&
      !row.hardware.some((item) => item.kind === "hinge"),
  );
  const unverified = [
    ...new Set(
      rows.flatMap((row) =>
        row.hardware.flatMap((item) => {
          const hinge = item.kind === "hinge" ? hingeModel(item.model) : null;
          if (hinge && !hinge.verified) return [`петли ${hinge.brand}`];
          const connector =
            item.kind === "minifix" ? connectorModel(item.model) : null;
          return connector && !connector.verified ? [connector.name] : [];
        }),
      ),
    ),
  ];
  const decisions =
    errors.length +
    doorsWithoutHinges.length +
    unverified.length +
    (materialCheck ? 1 : 0);

  return (
    <section
      aria-label="Проверьте заказ"
      className="mt-4 grid gap-3 rounded-[20px] border border-[color:var(--line)] bg-[var(--surface-strong)] p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[15px] font-semibold text-[var(--foreground)]">
          Проверьте заказ
        </p>
        <p
          className={cn(
            "inline-flex items-center gap-1 text-[12px] font-medium",
            errors.length > 0
              ? "text-[#b42318]"
              : decisions > 0
                ? "text-[#7c3a06]"
                : "text-[#1f7a4d]",
          )}
        >
          {decisions > 0 ? (
            <TriangleAlert className="size-3.5" />
          ) : (
            <Check className="size-3.5" />
          )}
          {decisions > 0
            ? `Нужно решить: ${decisions}`
            : "Всё проверено — можно отправлять"}
        </p>
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
        <dt className="text-[var(--muted)]">Изготовим</dt>
        <dd className="text-[var(--foreground)]">
          {pieces} {plural(pieces, "деталь", "детали", "деталей")} (
          {rows.length} {plural(rows.length, "позиция", "позиции", "позиций")})
        </dd>
        <dt className="text-[var(--muted)]">Материал</dt>
        <dd className="text-[var(--foreground)]">
          {material}
          {materialCheck ? (
            <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#7c3a06]">
              <span className="inline-flex items-center gap-1">
                <TriangleAlert className="size-3.5" />
                выбран сам — проверьте
              </span>
              <button
                type="button"
                onClick={materialCheck.onChange}
                className="font-semibold underline underline-offset-2"
              >
                Выбрать плиту
              </button>
              <button
                type="button"
                onClick={materialCheck.onConfirm}
                className="font-semibold underline underline-offset-2"
              >
                Да, эта
              </button>
            </span>
          ) : null}
        </dd>
        <dt className="text-[var(--muted)]">Кромка</dt>
        <dd className="text-[var(--foreground)]">{edge}</dd>
        {partnerNotes.length > 0 ? (
          <>
            <dt className="text-[var(--muted)]">Без пары</dt>
            <dd className="text-[var(--foreground)]">
              {partnerNotes.join("; ")}
            </dd>
          </>
        ) : null}
        <dt className="text-[var(--muted)]">Присадка</dt>
        <dd className="text-[var(--foreground)]">
          {drilled.length > 0
            ? `на ${drilled.length} из ${rows.length} ${plural(rows.length, "позиции", "позиций", "позиций")}`
            : "без присадки — только распил"}
        </dd>
      </dl>

      {decisions > 0 ? (
        <div className="grid gap-1.5">
          {errors.map((row) => (
            <div
              key={row.id}
              className="flex flex-wrap items-start gap-2 rounded-lg bg-[#fef3f2] px-2.5 py-2 text-[12.5px] leading-5 text-[#912018]"
            >
              <span className="min-w-0 flex-1">
                <b>{row.title}:</b> {row.problems?.[0] ?? "ошибка в присадке"}
              </span>
              <button
                type="button"
                onClick={() => onOpenDrilling(row.id)}
                className="shrink-0 rounded-md bg-[#b42318] px-2 py-0.5 font-semibold text-white"
              >
                Исправить
              </button>
            </div>
          ))}
          {doorsWithoutHinges.map((row) => (
            <div
              key={row.id}
              className="flex flex-wrap items-start gap-2 rounded-lg bg-[#fef3c7] px-2.5 py-2 text-[12.5px] leading-5 text-[#7c3a06]"
            >
              <span className="min-w-0 flex-1">
                <b>{row.title}</b> — дверь без петель. Если петли не нужны,
                можно оставить так.
              </span>
              <button
                type="button"
                onClick={() => onOpenDrilling(row.id)}
                className="shrink-0 rounded-md border border-[#f2d49a] px-2 py-0.5 font-semibold"
              >
                Поставить петли
              </button>
            </div>
          ))}
          {hingesWithoutPlates.map((row) => (
            <div
              key={`plates-${row.id}`}
              className="flex flex-wrap items-start gap-2 rounded-lg bg-[#fef3c7] px-2.5 py-2 text-[12.5px] leading-5 text-[#7c3a06]"
            >
              <span className="min-w-0 flex-1">
                <b>{row.title}</b> — петли есть, а планок на боковине нет.
                Поставьте их или отметьте, что боковина уже есть.
              </span>
              <button
                type="button"
                onClick={() => onOpenDrilling(row.id)}
                className="shrink-0 rounded-md border border-[#f2d49a] px-2 py-0.5 font-semibold"
              >
                Открыть дверь
              </button>
            </div>
          ))}
          {unverified.length > 0 ? (
            <p className="rounded-lg bg-[#fef3c7] px-2.5 py-2 text-[12.5px] leading-5 text-[#7c3a06]">
              <b>Предварительно:</b> крепёж {unverified.join(", ")} — технолог
              сверит со схемой производителя и позвонит, если что-то не так.
            </p>
          ) : null}
        </div>
      ) : null}

      {drilled.length > 0 ? (
        <details className="rounded-xl border border-[color:var(--line)] px-3 py-2">
          <summary className="cursor-pointer text-[13px] font-semibold">
            Где сверлим — по деталям
          </summary>
          <ul className="mt-2 grid gap-2 text-[12.5px] leading-5">
            {drilled.map((row) => (
              <li key={row.id} className="grid gap-0.5">
                <span className="font-semibold text-[var(--foreground)]">
                  {row.title}
                  <span className="font-normal text-[var(--muted)]">
                    {" "}
                    · {row.length}×{row.width} · {row.quantity} шт.
                    {row.role
                      ? ` · ${PART_ROLE_LABELS[row.role].toLowerCase()}`
                      : ""}
                  </span>
                </span>
                <span className="text-[var(--muted)]">
                  {row.hardware
                    .map(
                      (item) =>
                        `${itemName(item)}${item.kind === "handle" || item.kind === "bazis" ? "" : ` ×${item.count}`}${item.kind === "bazis" ? "" : ` — ${edgeName(item.side, row.role, SIDE_LABELS).replace(" край", "")}${item.mirror ? " и напротив" : ""}${item.back ? ", пласть B" : ""}`}`,
                    )
                    .concat(row.milling ? [row.milling] : [])
                    .join("; ")}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {drilled.some((row) => row.hardware.length > 0) ? (
        <details className="rounded-xl border border-[color:var(--line)] px-3 py-2">
          <summary className="cursor-pointer text-[13px] font-semibold">
            Ведомость отверстий (для мебельщика)
          </summary>
          <div className="mt-2 grid max-h-96 gap-3 overflow-auto">
            {drilled
              .filter((row) => row.hardware.length > 0)
              .map((row) => {
                const partThickness = row.thickness ?? thickness;
                const table = holeTable(
                  row.hardware.map((item) => ({
                    label: itemName(item),
                    holes: hardwareHoles(
                      [item],
                      row.length,
                      row.width,
                      partThickness,
                    ),
                  })),
                  row.length,
                  row.width,
                  partThickness,
                );
                return (
                  <div key={row.id} className="grid gap-1">
                    <p className="text-[12.5px] font-semibold">
                      {row.title} · {row.length}×{row.width}×{partThickness} ·{" "}
                      {row.quantity} шт.
                    </p>
                    <table className="w-full text-left text-[11.5px] tabular-nums">
                      <thead className="text-[var(--muted)]">
                        <tr>
                          {[
                            "X",
                            "Y",
                            "Z",
                            "Ø",
                            "Глуб.",
                            "Пласть",
                            "Для чего",
                          ].map((head) => (
                            <th
                              key={head}
                              className="px-1.5 py-0.5 font-medium"
                            >
                              {head}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {table.map((hole) => (
                          <tr
                            key={hole.n}
                            className="border-t border-[color:var(--line)]"
                          >
                            <td className="px-1.5 py-0.5">{hole.x}</td>
                            <td className="px-1.5 py-0.5">{hole.y}</td>
                            <td className="px-1.5 py-0.5">{hole.z ?? "—"}</td>
                            <td className="px-1.5 py-0.5">{hole.diameter}</td>
                            <td className="px-1.5 py-0.5">{hole.depth}</td>
                            <td className="px-1.5 py-0.5 whitespace-nowrap">
                              {hole.face}
                            </td>
                            <td className="px-1.5 py-0.5 whitespace-nowrap">
                              {hole.purpose}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })}
          </div>
        </details>
      ) : null}
    </section>
  );
}
