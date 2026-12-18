"use client";

import {
  hingeArticles,
  hingeDocs,
  runnerMotion,
} from "../services/motion-profiles";
import { inputClass } from "@/features/services/number-field";
import { connectorModel } from "@/features/services/connector-models";
import { openingAngle } from "../services/hardware-systems";
import { hingeModel } from "@/features/services/hinge-models";
import {
  CONNECTOR_ORDER,
  CONNECTOR_SYSTEMS,
  DRAWER_SYSTEMS,
  DRAWER_SYSTEM_ORDER,
  HINGE_SYSTEMS,
  HINGE_SYSTEM_ORDER,
  LIFT_SYSTEMS,
  LIFT_SYSTEM_ORDER,
  SHELF_SUPPORTS,
  SHELF_SUPPORT_ORDER,
  type CabinetHardware,
} from "@/features/services/hardware-systems";

// Выбор систем фурнитуры: от направляющих зависят короба ящиков, от
// петель — сверловка чашки, от остальных — товары в списке.
export function HardwarePicker({
  value,
  onChange,
  drawers,
  hinges,
  shelves = true,
  lift = false,
  connector = false,
  folding = false,
  kupe = false,
}: {
  value: CabinetHardware | undefined;
  onChange: (next: CabinetHardware) => void;
  drawers: boolean;
  hinges: boolean;
  shelves?: boolean;
  lift?: boolean;
  // Корпус на эксцентриках: выбор модели стяжки.
  connector?: boolean;
  // Есть складные двери или двери-купе: показать, как их сверлим.
  folding?: boolean;
  kupe?: boolean;
}) {
  const current = value ?? {};
  const set = (patch: Partial<CabinetHardware>) =>
    onChange({ ...current, ...patch });
  const drawer = DRAWER_SYSTEMS[current.drawers ?? "ball"];
  const hinge = HINGE_SYSTEMS[current.hinges ?? "standard"];
  const articles = hingeArticles[hinge.id];
  const sku = articles.find((v) => v === current.hingeSku) ?? articles[0];
  const liftSystem = LIFT_SYSTEMS[current.lift ?? "any"];

  return (
    <>
      {drawers ? (
        <label className="grid gap-1 text-[12px] text-[var(--muted)]">
          Направляющие ящиков
          <select
            className={inputClass}
            value={drawer.id}
            onChange={(event) =>
              set({ drawers: event.target.value as typeof drawer.id })
            }
          >
            {DRAWER_SYSTEM_ORDER.map((id) => (
              <option key={id} value={id}>
                {DRAWER_SYSTEMS[id].label}
              </option>
            ))}
          </select>
          <span className="text-[11px] leading-4">
            {drawer.hint}{" "}
            {drawer.id === "hettich-quadro-25-you"
              ? "Ход по таблице Hettich NL − EL."
              : drawer.id === "samet-so-class"
                ? "По каталогу SAMET ход 335 / 385 / 450 / 500 мм для длин 350 / 400 / 450 / 500 мм."
                : "Расчётный ход равен номинальной длине. Сверьте с паспортом."}
          </span>
        </label>
      ) : null}
      {drawers && drawer.id !== "ball" && (
        <details className="text-xs text-[var(--muted)]">
          <summary className="cursor-pointer">
            Артикулы и ход направляющих
          </summary>
          <p>
            В 3D показаны упрощённые профили. Перед изготовлением сверьте зазоры
            и крепления с чертежом.
          </p>
          {drawer.lengths.map((n) => {
            const m = runnerMotion(drawer.id, n);
            return (
              <p key={n} className="my-2">
                {n} мм · {m.skus.join(" / ")} · ход {m.stroke} мм{" "}
                {m.measured ? "по каталогу" : "расчётный"}{" "}
                {m.source && (
                  <a
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                    href={m.source}
                  >
                    Каталог
                  </a>
                )}{" "}
                {m.profile && (
                  <a
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                    href={m.profile.url}
                  >
                    CAD (ZIP)
                  </a>
                )}
              </p>
            );
          })}
        </details>
      )}
      {hinges ? (
        <label className="grid gap-1 text-[12px] text-[var(--muted)]">
          Петли
          <select
            className={inputClass}
            value={hinge.id}
            onChange={(event) =>
              set({
                hinges: event.target.value as typeof hinge.id,
                hingeSku: undefined,
              })
            }
          >
            {HINGE_SYSTEM_ORDER.map((id) => (
              <option key={id} value={id}>
                {HINGE_SYSTEMS[id].label}
              </option>
            ))}
          </select>
          <span className="text-[11px] leading-4">
            {hinge.hint} В 3D до {openingAngle(hinge.id)}° по расчётной
            траектории.
          </span>
        </label>
      ) : null}
      {hinges && (
        <fieldset className="grid gap-2 rounded-lg border p-2 text-xs text-[var(--muted)]">
          <legend>Четырёхзвенная петля</legend>
          <div className="grid grid-cols-2 gap-2">
            <label>
              От края до чашки C
              <select
                className={inputClass}
                value={current.cupGap ?? 5}
                onChange={(e) => set({ cupGap: Number(e.target.value) })}
              >
                {Array.from({ length: 9 }, (_, i) => 3 + i / 2).map((v) => (
                  <option key={v} value={v}>
                    {mm(v)} мм
                  </option>
                ))}
              </select>
            </label>
            <label>
              Высота планки D
              <select
                className={inputClass}
                value={current.plateHeight ?? 0}
                onChange={(e) => set({ plateHeight: Number(e.target.value) })}
              >
                {Array.from({ length: 13 }, (_, i) => i / 2).map((v) => (
                  <option key={v} value={v}>
                    {mm(v)} мм
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p>
            Центр чашки Ø35 в {mm(17.5 + (current.cupGap ?? 5))} мм от края.
            Наложение задаётся боковым зазором в геометрии фасада и считается
            отдельно слева и справа.
          </p>
          <p>
            Для прямых распашных дверей. Оси рычагов расчётные. До сверления
            сверьте C, D и наложение с картой конкретной петли.
          </p>
        </fieldset>
      )}
      {hinges && sku && (
        <div className="grid gap-1 text-xs text-[var(--muted)]">
          {articles.length > 1 ? (
            <label>
              Артикул петли
              <select
                className={inputClass}
                value={sku}
                onChange={(e) => set({ hingeSku: e.target.value })}
              >
                {articles.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          ) : (
            <span>Артикул {sku}</span>
          )}
          {hinge.id === "nuomi" && (
            <span>
              Проверьте планку и присадку по образцу. Для 8022061 и 8022161
              комплектация различается.
            </span>
          )}
          {sku === "9005604" && (
            <span>
              По двум положениям Intermat 9943 (фасад 19 мм, C5, D0). Для 9973
              путь приближённый. Проверьте разметку 52 × 5,5 мм по упаковке.
            </span>
          )}
          <a
            href={hingeDocs[sku]}
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            {hingeDocs[sku].endsWith(".zip")
              ? "Чертёж производителя (ZIP)"
              : "Материалы производителя"}
          </a>
        </div>
      )}
      {shelves ? (
        <label className="grid gap-1 text-[12px] text-[var(--muted)]">
          Полкодержатели
          <select
            className={inputClass}
            value={current.shelves ?? "pin"}
            onChange={(event) =>
              set({
                shelves: event.target.value as CabinetHardware["shelves"],
              })
            }
          >
            {SHELF_SUPPORT_ORDER.map((id) => (
              <option key={id} value={id}>
                {SHELF_SUPPORTS[id].label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {connector ? (
        <label className="grid gap-1 text-[12px] text-[var(--muted)]">
          Стяжка корпуса
          <select
            className={inputClass}
            value={current.connector ?? "cam15-34"}
            onChange={(event) =>
              set({
                connector: event.target.value as CabinetHardware["connector"],
              })
            }
          >
            {CONNECTOR_ORDER.map((id) => (
              <option key={id} value={id}>
                {CONNECTOR_SYSTEMS[id].label}
              </option>
            ))}
          </select>
          <span className="text-[11px] leading-4">
            {CONNECTOR_SYSTEMS[current.connector ?? "cam15-34"].hint}
          </span>
        </label>
      ) : null}
      {lift ? (
        <label className="grid gap-1 text-[12px] text-[var(--muted)]">
          Подъёмный механизм
          <select
            className={inputClass}
            value={current.lift ?? "any"}
            onChange={(event) =>
              set({ lift: event.target.value as CabinetHardware["lift"] })
            }
          >
            {LIFT_SYSTEM_ORDER.map((id) => (
              <option key={id} value={id}>
                {LIFT_SYSTEMS[id].label}
              </option>
            ))}
          </select>
          <span className="text-[11px] leading-4">{liftSystem.hint}</span>
        </label>
      ) : null}
      <DrillingNotes
        value={current}
        drawers={drawers}
        hinges={hinges}
        shelves={shelves}
        connector={connector}
        folding={folding}
        kupe={kupe}
      />
    </>
  );
}

// Что меняется в присадке и деталях от выбранной фурнитуры: человек видит,
// что система — не просто товар в списке.
const mm = (value: number | undefined) => String(value ?? "").replace(".", ",");

export function drillingNotes(
  value: CabinetHardware | undefined,
  show: {
    drawers?: boolean;
    hinges?: boolean;
    shelves?: boolean;
    connector?: boolean;
    folding?: boolean;
    kupe?: boolean;
  },
): string[] {
  const notes: string[] = [];
  if (show.hinges) {
    const hinge = HINGE_SYSTEMS[value?.hinges ?? "standard"];
    const model = hingeModel(hinge.model);
    if (value?.cupGap !== undefined || value?.plateHeight !== undefined)
      notes.push(
        "Центр чашки от края " +
          mm(17.5 + (value?.cupGap ?? 5)) +
          " мм, высота планки " +
          mm(value?.plateHeight ?? 0) +
          " мм.",
      );
    notes.push(
      model
        ? `Петли: чашка Ø35 × ${mm(hinge.cupDepth)} и крепёж ${model.pattern.spacing} × ${mm(model.pattern.offset)} мм (Ø${mm(hinge.pilot?.diameter)}); планка на боковине — 37 мм от края, шаг 32.`
        : `Петли: чашка Ø35 × ${mm(hinge.cupDepth)}; планка на боковине — 37 мм от края, шаг 32.`,
    );
  }
  if (show.drawers) {
    const drawer = DRAWER_SYSTEMS[value?.drawers ?? "ball"];
    notes.push(
      drawer.box
        ? `Дно поднято на ${drawer.box.bottomRecess} мм. Крючки входят в заднюю стенку ящика, фиксаторы крепятся снизу спереди. Схема для накладного фасада зависит от артикула и длины.`
        : drawer.id === "samet-so-class"
          ? "Направляющие по центру высоты короба. От переднего торца обеих шин отступ 2 мм."
          : "Без размерной схемы кернения направляющих отключены. Дно из ХДФ.",
    );
  }
  if (show.connector) {
    const model = connectorModel(value?.connector ?? "cam15-34");
    if (model) {
      notes.push(
        `Стяжка: ${model.holes.map((hole) => `Ø${hole.diameter} × ${hole.depth}`).join(" и ")} в крыше и дне (${model.indent} мм от торца), в боковине Ø${model.partner.diameter} × ${model.partner.depth}.`,
      );
    }
  }
  if (show.shelves) {
    const support = SHELF_SUPPORTS[value?.shelves ?? "pin"];
    notes.push(
      `Полкодержатели: Ø5 × ${support.pinDepth ?? 12} в боковинах.${support.shelfNote ? ` ${support.shelfNote}` : ""}`,
    );
  }
  if (show.folding) {
    notes.push(
      "Складные двери Hettich WingLine L: створка 250–600 мм, высота до 2400, плита 16–25; петель на створку по высоте 2–5, чашка Ø35 × 13. Каретка и петли между створками — по кондуктору.",
    );
  }
  if (show.kupe) {
    notes.push(
      "Двери-купе Hettich TopLine L: в каждой двери Ø5 × 12 под ролики сверху и снизу — ряды в 10 и 42 мм от края, в 68 и 132 мм от боков.",
    );
  }
  return notes;
}

function DrillingNotes({
  value,
  ...show
}: {
  value: CabinetHardware;
  drawers: boolean;
  hinges: boolean;
  shelves: boolean;
  connector: boolean;
  folding: boolean;
  kupe: boolean;
}) {
  const notes = drillingNotes(value, show);
  if (notes.length === 0) return null;
  return (
    <div className="grid gap-1 rounded-xl bg-[var(--surface)] p-3 text-[12px] leading-5">
      <p className="font-medium">Присадка под эту фурнитуру</p>
      {notes.map((note) => (
        <p key={note} className="text-[var(--muted)]">
          {note}
        </p>
      ))}
    </div>
  );
}

// Коротко для заголовка шага: бренды выбранных систем.
export function hardwareSummary(value: CabinetHardware | undefined) {
  const brands = [
    DRAWER_SYSTEMS[value?.drawers ?? "ball"].brand,
    HINGE_SYSTEMS[value?.hinges ?? "standard"].brand,
  ].filter(Boolean);
  return [...new Set(brands)].join(", ");
}
