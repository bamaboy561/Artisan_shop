"use client";

// Первый экран присадки. Два пути с общими данными: «Помогите подобрать» —
// с задачи («Что вы хотите сделать с деталью?») и коротких вопросов;
// «У меня есть размеры» — сразу типовая деталь или свой ввод. Выбор
// запоминается в браузере: мебельщику не нужно каждый раз листать подсказки.

import {
  Archive,
  ChevronLeft,
  Columns2,
  Crosshair,
  DoorOpen,
  FileUp,
  GripHorizontal,
  Lock,
  Rows3,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

import {
  DRILLING_TASKS,
  doorHinges,
  drawerSlides,
  fixedShelf,
  handleCentered,
  shelfPinsOnSide,
  type DrillingTask,
} from "./drilling-tasks";
import { createHardware, type HardwareItem } from "./drilling-hardware";
import type { PartRole } from "./drilling-templates";
import { HINGE_MODELS, type HingeMount } from "./hinge-models";

const MODE_KEY = "artisan:drilling-mode:v1";

type Mode = "guide" | "pro";

const readMode = (): Mode => {
  try {
    return window.localStorage.getItem(MODE_KEY) === "pro" ? "pro" : "guide";
  } catch {
    return "guide";
  }
};

const TASK_ICONS: Record<DrillingTask, typeof DoorOpen> = {
  door: DoorOpen,
  shelfPins: Rows3,
  fixedShelf: Lock,
  carcass: Columns2,
  drawer: Archive,
  handle: GripHorizontal,
  hole: Crosshair,
};

const MOUNTS: { id: HingeMount; title: string; hint: string }[] = [
  {
    id: "overlay",
    title: "Закрывает торец корпуса",
    hint: "накладная — обычная дверь шкафа",
  },
  {
    id: "half",
    title: "Две двери на одной стенке",
    hint: "полунакладная — двери делят перегородку",
  },
  {
    id: "inset",
    title: "Стоит внутри проёма",
    hint: "вкладная — дверь вровень с корпусом",
  },
];

const MOUNT_PLURAL: Partial<Record<HingeMount, string>> = {
  overlay: "Накладные петли",
  half: "Полунакладные петли",
  inset: "Вкладные петли",
};

export type StartResult = {
  items: HardwareItem[];
  role?: PartRole;
  notice: string;
  /** Открыть эту фурнитуру сразу после экрана. */
  select?: boolean;
};

const tileClass =
  "group grid content-start justify-items-start gap-1 rounded-2xl border border-[color:var(--line)] bg-[var(--surface-strong)] p-3 text-left transition duration-200 hover:-translate-y-0.5 hover:border-[var(--accent)] hover:shadow-[0_8px_24px_-12px_rgba(196,83,43,0.45)] active:translate-y-0";

function Choice({
  title,
  hint,
  onClick,
  icon,
}: {
  title: string;
  hint?: string;
  onClick: () => void;
  icon?: ReactNode;
}) {
  return (
    <button type="button" onClick={onClick} className={tileClass}>
      {icon}
      <span className="text-[15px] leading-5 font-semibold text-[var(--foreground)]">
        {title}
      </span>
      {hint ? (
        <span className="text-[12px] leading-4 text-[var(--muted)]">
          {hint}
        </span>
      ) : null}
    </button>
  );
}

export function DrillingStart({
  length,
  width,
  thickness,
  role,
  hasHoles,
  onResult,
  onSkip,
  onMilling,
  onImport,
  roleTiles,
}: {
  length: number;
  width: number;
  thickness: number;
  role: PartRole | undefined;
  hasHoles: boolean;
  onResult: (result: StartResult) => void;
  onSkip: () => void;
  /** Сразу к фрезеровке: вырез угла, скругления, пазы. */
  onMilling?: () => void;
  onImport?: () => void;
  /** Плитки «Что это за деталь?» — типовая присадка одним нажатием. */
  roleTiles: ReactNode;
}) {
  const [mode, setModeState] = useState<Mode>(readMode);
  const [step, setStep] = useState<
    | { id: "home" }
    | { id: "door"; onLength?: boolean; mount?: HingeMount }
    | { id: "fixedShelf" }
    | { id: "carcass" }
    | { id: "drawer" }
  >({ id: "home" });
  const setMode = (next: Mode) => {
    setModeState(next);
    setStep({ id: "home" });
    try {
      window.localStorage.setItem(MODE_KEY, next);
    } catch {
      // Без памяти браузера просто не запомним выбор.
    }
  };
  const fmt = (value: number) => String(Math.round(value));

  const pickTask = (task: DrillingTask) => {
    switch (task) {
      case "door":
        setStep({ id: "door" });
        return;
      case "fixedShelf":
      case "carcass":
      case "drawer":
        setStep({ id: task });
        return;
      case "shelfPins":
        onResult({
          items: [shelfPinsOnSide(length)],
          role: "side",
          notice:
            "Поставили полкодержатели посередине высоты, у переднего и заднего края. Потяните ряд на чертеже на нужную высоту.",
        });
        return;
      case "handle":
        onResult({
          items: [handleCentered(length, width, role)],
          role: role ?? "drawerFront",
          notice:
            "Поставили ручку 128 мм по центру. Межосевое — кнопками под полями, место — потяните на чертеже.",
          select: true,
        });
        return;
      case "hole":
        onResult({
          items: [createHardware("hole", "left")],
          role,
          notice:
            "Впишите диаметр, глубину и место отверстия. Его можно и потянуть на чертеже.",
          select: true,
        });
    }
  };

  const back = (
    <button
      type="button"
      onClick={() =>
        setStep((current) =>
          current.id === "door" && current.mount
            ? { id: "door", onLength: current.onLength }
            : current.id === "door" && current.onLength !== undefined
              ? { id: "door" }
              : { id: "home" },
        )
      }
      className="inline-flex items-center gap-1 justify-self-start text-[13px] text-[var(--muted)] hover:text-[var(--foreground)]"
    >
      <ChevronLeft className="size-4" />
      Назад
    </button>
  );

  const title = (text: string, hint?: string) => (
    <div className="grid gap-1 text-center">
      <p className="text-[19px] font-semibold text-[var(--foreground)] sm:text-[22px]">
        {text}
      </p>
      {hint ? (
        <p className="text-[13px] leading-5 text-[var(--muted)]">{hint}</p>
      ) : null}
    </div>
  );

  let body: ReactNode;
  if (mode === "pro") {
    body = roleTiles;
  } else if (step.id === "door" && step.onLength === undefined) {
    body = (
      <>
        {back}
        {title(
          "Где у двери петли?",
          "Дверь — это эта деталь. Выберите сторону, на которой она висит.",
        )}
        <div className="grid grid-cols-2 gap-2 sm:gap-3">
          {[true, false].map((onLength) => (
            <Choice
              key={String(onLength)}
              title={`На стороне ${fmt(onLength ? length : width)} мм`}
              hint={
                (onLength ? length : width) >= (onLength ? width : length)
                  ? "обычная дверь — петли сбоку"
                  : "откидная дверь — петли сверху или снизу"
              }
              onClick={() => setStep({ id: "door", onLength })}
              icon={
                <svg viewBox="0 0 60 44" className="h-11 w-16" aria-hidden>
                  <rect
                    x="6"
                    y="4"
                    width="48"
                    height="36"
                    rx="2"
                    fill="var(--surface)"
                    stroke="currentColor"
                    strokeOpacity="0.4"
                  />
                  {(onLength ? [16, 44] : [12, 32]).map((at) =>
                    onLength ? (
                      <circle
                        key={at}
                        cx={at}
                        cy="34"
                        r="3.5"
                        fill="none"
                        stroke="var(--accent)"
                        strokeWidth="1.6"
                      />
                    ) : (
                      <circle
                        key={at}
                        cx="12"
                        cy={at}
                        r="3.5"
                        fill="none"
                        stroke="var(--accent)"
                        strokeWidth="1.6"
                      />
                    ),
                  )}
                  <path
                    d={onLength ? "M6 40H54" : "M6 4V40"}
                    stroke="var(--accent)"
                    strokeWidth="2.5"
                  />
                </svg>
              }
            />
          ))}
        </div>
      </>
    );
  } else if (step.id === "door" && !step.mount) {
    body = (
      <>
        {back}
        {title("Как дверь стоит на корпусе?")}
        <div className="grid gap-2 sm:grid-cols-3 sm:gap-3">
          {MOUNTS.map((mount) => (
            <Choice
              key={mount.id}
              title={mount.title}
              hint={mount.hint}
              onClick={() => setStep({ ...step, mount: mount.id })}
            />
          ))}
        </div>
      </>
    );
  } else if (step.id === "door" && step.mount) {
    const models = HINGE_MODELS.filter((model) => model.mount === step.mount);
    const finish = (modelId?: string) => {
      const hinge = doorHinges(length, width, step.onLength ?? true, modelId);
      onResult({
        items: [hinge],
        role: "door",
        notice: `Поставили ${hinge.count} ${hinge.count === 2 ? "петли" : hinge.count < 5 ? "петли" : "петель"}${modelId ? " с отверстиями под крепёж" : ""}. Планки на боковину — кнопкой в карточке петли.`,
        select: true,
      });
    };
    body = (
      <>
        {back}
        {title(
          "Какие петли?",
          `${MOUNT_PLURAL[step.mount] ?? "Петли"} из каталога Artisan. Возьмём их размеры: глубину чашки и крепёж.`,
        )}
        <div className="grid gap-2 sm:grid-cols-2 sm:gap-3">
          {models.map((model) => (
            <Choice
              key={model.id}
              title={
                model.name.startsWith(model.brand)
                  ? model.name
                  : `${model.brand} ${model.name}`
              }
              hint={
                model.verified
                  ? `чашка Ø35, глубина ${model.cupDepth} мм`
                  : `чашка Ø35 — схему крепежа проверит технолог`
              }
              onClick={() => finish(model.id)}
            />
          ))}
          <Choice
            title="Петли уже куплены / другие"
            hint="поставим только чашку Ø35, крепёж — по месту"
            onClick={() => finish()}
          />
        </div>
      </>
    );
  } else if (step.id === "fixedShelf") {
    body = (
      <>
        {back}
        {title("Что это за деталь?", "Полка крепится конфирматами 7×50.")}
        <div className="grid grid-cols-2 gap-2 sm:gap-3">
          <Choice
            title="Боковина"
            hint="сквозные Ø7 на высоте полки"
            onClick={() =>
              onResult({
                items: fixedShelf("side", length, width, thickness),
                role: "side",
                notice:
                  "Поставили ряд Ø7 посередине высоты. Потяните его на высоту полки или впишите «От края до центра».",
                select: true,
              })
            }
          />
          <Choice
            title="Сама полка"
            hint="Ø5 в оба торца"
            onClick={() =>
              onResult({
                items: fixedShelf("shelf", length, width, thickness),
                role: "roof",
                notice: "Поставили Ø5 в оба торца полки под конфирматы.",
              })
            }
          />
        </div>
      </>
    );
  } else if (step.id === "carcass") {
    body = (
      <>
        {back}
        {title("Что это за деталь корпуса?")}
        <div className="grid grid-cols-2 gap-2 sm:gap-3">
          <Choice
            title="Боковина"
            hint="эксцентрики и шканты к крыше и дну"
            onClick={() => onResult({ items: [], role: "side", notice: "" })}
          />
          <Choice
            title="Крыша или дно"
            hint="эксцентрики и шканты к боковинам"
            onClick={() => onResult({ items: [], role: "roof", notice: "" })}
          />
        </div>
      </>
    );
  } else if (step.id === "drawer") {
    body = (
      <>
        {back}
        {title("Что это за деталь?")}
        <div className="grid grid-cols-2 gap-2 sm:gap-3">
          <Choice
            title="Боковина шкафа"
            hint="кернения под направляющие"
            onClick={() => {
              const slide = drawerSlides(width);
              onResult({
                items: [slide],
                role: "side",
                notice: `Поставили направляющую ${slide.spacing} мм посередине высоты. Длину и высоту поправьте в карточке.`,
                select: true,
              });
            }}
          />
          <Choice
            title="Фасад ящика"
            hint="отверстия под ручку"
            onClick={() =>
              onResult({ items: [], role: "drawerFront", notice: "" })
            }
          />
        </div>
      </>
    );
  } else {
    body = (
      <>
        {title(
          "Что вы хотите сделать с этой деталью?",
          `Поставим отверстия сами, потом любое можно поправить.${hasHoles ? " Отверстия, что уже есть, заменятся." : ""}`,
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          {DRILLING_TASKS.map((task) => {
            const Icon = TASK_ICONS[task.id];
            return (
              <Choice
                key={task.id}
                title={task.title}
                hint={task.hint}
                onClick={() => pickTask(task.id)}
                icon={
                  <Icon
                    aria-hidden
                    className="size-6 text-[var(--accent)] transition-transform duration-200 group-hover:scale-110"
                  />
                }
              />
            );
          })}
          {onImport ? (
            <Choice
              title="Есть файл проекта"
              hint="Базис .b3d — присадка встанет сама"
              onClick={onImport}
              icon={
                <FileUp
                  aria-hidden
                  className="size-6 text-[var(--accent)] transition-transform duration-200 group-hover:scale-110"
                />
              }
            />
          ) : null}
        </div>
      </>
    );
  }

  return (
    <div className="drill-rise min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-6">
      <div className="mx-auto grid max-w-3xl gap-4">
        <div
          role="tablist"
          aria-label="Как настроить присадку"
          className="mx-auto grid w-full max-w-md grid-cols-2 rounded-full bg-[var(--surface)] p-1 text-[13px]"
        >
          {(
            [
              ["guide", "Помогите подобрать"],
              ["pro", "У меня есть размеры"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              onClick={() => setMode(id)}
              className={cn(
                "h-9 rounded-full px-3 font-semibold transition-colors",
                mode === id
                  ? "bg-[var(--surface-strong)] text-[var(--foreground)] shadow-sm"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {body}
        {onMilling ? (
          <button
            type="button"
            onClick={onMilling}
            className="justify-self-center rounded-full border border-[color:var(--line)] px-4 py-2 text-[13px] font-semibold hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            Нужна фрезеровка: вырез угла, скругление, паз →
          </button>
        ) : null}
        <button
          type="button"
          onClick={onSkip}
          className="justify-self-center text-[13px] text-[var(--muted)] underline underline-offset-2 hover:text-[var(--foreground)]"
        >
          {role ? "Оставить как есть" : "Пропустить — поставлю отверстия сам"}
        </button>
      </div>
    </div>
  );
}
