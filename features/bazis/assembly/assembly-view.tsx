"use client";

import dynamic from "next/dynamic";
import type { Object3D } from "three";
import {
  type PointerEvent as ReactPointerEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Footprints,
  Layers,
  MessageCircle,
  Package,
  ScanLine,
  Search,
  X,
} from "lucide-react";

import { BazisViewer } from "@/components/bazis/bazis-viewer";
import { ArtisanLogo } from "@/components/brand/artisan-logo";
import { guessDecorColor } from "@/features/bazis/decor-color";
import {
  describeEdgedSides,
  findSameParts,
  getPartGroupKey,
} from "@/features/bazis/part-groups";
import { planAssemblySteps } from "@/features/bazis/assembly/steps";
import { parsePartQuery, partMatchesQuery } from "@/features/bazis/part-search";
import { PartSheet, PartThumb, edgeShort } from "@/features/bazis/part-sheet";
import {
  type BazisViewPanel,
  type BazisViewProject,
  isFrontPanel,
  toBazisPartInfo,
} from "@/features/bazis/project-view";

// Фото «как в рендере» тяжёлое (трассировка лучей): грузим только по кнопке.
const Studio = dynamic(() => import("./studio"), {
  ssr: false,
  loading: () => <p className="p-6 text-sm">Загружаем 3D…</p>,
});

const PhotoRender = dynamic(
  () => import("./photo-render").then((module) => module.PhotoRender),
  { ssr: false },
);

// Страница сборки заказа по QR-коду (свой стиль Artisan, «Тёмный орех»).
// Отметки «поставил» хранятся только в браузере сборщика.

const numberFormatter = new Intl.NumberFormat("ru-RU", {
  maximumFractionDigits: 1,
});
const STORAGE_PREFIX = "artisan:sborka:v1:";
// Янтарь сайта для выбранной детали на макете.
const AMBER = [232, 176, 75];
// Терракота витрины: выделение детали на светлом фоне «студии».
const TERRACOTTA = [196, 83, 43];
const NO_BLOCK = "Без блока";

export { isFrontPanel };

function size(panel: BazisViewPanel) {
  return `${numberFormatter.format(panel.length)} × ${numberFormatter.format(panel.width)}`;
}

// «№ 3», «№ 1–2», «№ 4, 9, 12».
function positionsLabel(panels: BazisViewPanel[], indexes: number[]) {
  const values = [
    ...new Set(indexes.map((index) => panels[index].position).filter(Boolean)),
  ];

  if (values.length === 0) {
    return "";
  }

  const numbers = values.map(Number);

  if (
    numbers.every(Number.isInteger) &&
    numbers.length > 1 &&
    numbers.every(
      (value, index) => index === 0 || value === numbers[index - 1] + 1,
    )
  ) {
    return `№ ${numbers[0]}–${numbers[numbers.length - 1]}`;
  }

  return values.length > 3
    ? `№ ${values.slice(0, 3).join(", ")}…`
    : `№ ${values.join(", ")}`;
}

function pluralParts(count: number) {
  const last = count % 10;
  const lastTwo = count % 100;

  if (last === 1 && lastTwo !== 11) return "деталь";
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return "детали";
  return "деталей";
}

// Отметки «поставил» в localStorage. Через useSyncExternalStore: на сервере
// отметок нет, в браузере они читаются без лишнего кадра и обновляются
// между вкладками.
const doneListeners = new Set<() => void>();

function subscribeDone(listener: () => void) {
  doneListeners.add(listener);
  window.addEventListener("storage", listener);

  return () => {
    doneListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

// Если браузер не даёт сохранить (приватный режим, нет места), отметки
// живут в памяти до перезагрузки страницы: кнопка всё равно работает.
const memoryMarks = new Map<string, string>();

function readStorage(key: string) {
  const inMemory = memoryMarks.get(key);

  if (inMemory !== undefined) {
    return inMemory;
  }

  try {
    return window.localStorage.getItem(key) ?? "[]";
  } catch {
    return "[]";
  }
}

function useDoneParts(storageKey: string, total: number) {
  const key = `${STORAGE_PREFIX}${storageKey}`;
  const raw = useSyncExternalStore(
    subscribeDone,
    () => readStorage(key),
    () => "[]",
  );
  const done = useMemo(() => {
    try {
      const saved: unknown = JSON.parse(raw);

      return new Set(
        Array.isArray(saved)
          ? saved.filter(
              (value): value is number =>
                Number.isInteger(value) && value >= 0 && value < total,
            )
          : [],
      );
    } catch {
      return new Set<number>();
    }
  }, [raw, total]);

  const update = (change: (current: Set<number>) => Set<number>) => {
    const value = JSON.stringify([...change(done)]);

    try {
      window.localStorage.setItem(key, value);
      memoryMarks.delete(key);
    } catch {
      memoryMarks.set(key, value);
    }

    doneListeners.forEach((listener) => listener());
  };

  return [done, update] as const;
}

export function AssemblyNotice({
  title,
  text,
}: {
  title: string;
  text: string;
}) {
  return (
    <div className="theme-walnut flex min-h-svh flex-col">
      <header className="flex items-center justify-between px-4 py-4 sm:px-8">
        <ArtisanLogo className="h-5 w-auto" />
      </header>
      <main className="mx-auto grid w-full max-w-lg flex-1 content-center gap-3 px-4 pb-20">
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="leading-6 text-[var(--muted)]">{text}</p>
      </main>
    </div>
  );
}

// Другой файл Базиса того же заказа: поиск детали идёт и по нему.
export type AssemblyOrderFile = {
  label: string;
  name: string;
  // Страница файла; деталь — ?part=<номер>.
  href: string;
  current: boolean;
  parts: {
    name: string;
    position: string;
    length: number;
    width: number;
    thickness: number;
    // Название материала и кромка: одинаковыми считаем детали, как в списке.
    material: string;
    edgedLengthSides: number;
    edgedWidthSides: number;
  }[];
};

type PartRow = {
  key: string;
  indexes: number[];
  panel: BazisViewPanel;
};

type BlockGroup = {
  key: string;
  label: string;
  rows: PartRow[];
  total: number;
};

export function AssemblyView({
  original,
  project,
  initialPanel,
  storageKey,
  whatsapp,
  embedded = false,
  tone = "walnut",
  findHint = false,
  orderFiles,
}: {
  original?: Object3D;
  project: BazisViewProject;
  initialPanel: number | null;
  storageKey: string;
  whatsapp: string;
  // Встроено в страницу (калькулятор, форма заявки): без своей шапки и
  // без закрепления на весь экран, высота по содержимому.
  embedded?: boolean;
  // walnut — тёмный цех (страница сборки по QR); studio — светлый вид
  // витрины для калькулятора распила.
  tone?: "walnut" | "studio";
  // Открыто с этикетки без номера детали: подсказываем найти её по
  // названию или размерам.
  findHint?: boolean;
  // Все файлы Базиса заказа, если их больше одного.
  orderFiles?: AssemblyOrderFile[];
}) {
  const studio = tone === "studio";
  const panels = project.panels;
  const [selected, setSelected] = useState<number | null>(initialPanel);
  const [tab, setTab] = useState<"parts" | "hardware">("parts");
  // Поиск детали по названию, размерам или позиции с этикетки.
  const [query, setQuery] = useState("");
  // «По шагам»: номер текущего шага; null — обычный просмотр изделия.
  const [stepIndex, setStepIndex] = useState<number | null>(null);
  // Куда листали шаги: карточка въезжает с этой стороны.
  const [stepDirection, setStepDirection] = useState<"next" | "prev">("next");
  const viewerRef = useRef<HTMLDivElement | null>(null);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const [hideFronts, setHideFronts] = useState(false);
  const [exploded, setExploded] = useState(false);
  const [mode, setMode] = useState<"original" | "parts" | "assembly">(
    original && panels.length <= 350
      ? "original"
      : embedded && panels.length <= 350
        ? "parts"
        : "assembly",
  );
  const [photo, setPhoto] = useState(false);
  // Каждый выбор детали запускает показ её места заново.
  const [replay, setReplay] = useState(0);
  const [done, updateDone] = useDoneParts(storageKey, panels.length);

  const boxes = useMemo(
    () =>
      panels.map((panel) => ({
        ...panel.box,
        thickness: panel.thickness,
        tone: panel.material,
        ...(panel.outline ? { outline: panel.outline } : {}),
        ...(panel.cutouts ? { cutouts: panel.cutouts } : {}),
        info: toBazisPartInfo(panel, project.materials),
      })),
    [panels, project.materials],
  );
  const toneColors = useMemo(
    () => project.materials.map((name) => guessDecorColor(name)),
    [project.materials],
  );
  const fronts = useMemo(
    () =>
      panels.flatMap((panel, index) => (isFrontPanel(panel) ? [index] : [])),
    [panels],
  );
  const sameParts = useMemo(
    () => (selected !== null ? findSameParts(panels, selected) : undefined),
    [panels, selected],
  );
  const plan = useMemo(() => planAssemblySteps(project), [project]);
  // Список деталей — по тем же блокам, что и сборка по шагам (ящик вместе
  // со своим фасадом, короткие названия).
  const groups = useMemo<BlockGroup[]>(() => {
    const blocks = new Map<string, BlockGroup>();
    const blockOfPanel = new Map<number, { key: string; label: string }>();

    for (const item of plan.steps) {
      blockOfPanel.set(item.panel, {
        key: item.blockKey,
        label: item.blockLabel,
      });
    }

    panels.forEach((panel, index) => {
      const { key: blockKey, label } = blockOfPanel.get(index) ?? {
        key: panel.blockId || panel.block || NO_BLOCK,
        label: panel.block || NO_BLOCK,
      };
      const block =
        blocks.get(blockKey) ??
        ({
          key: blockKey,
          label,
          rows: [],
          total: 0,
        } satisfies BlockGroup);
      const rowKey = getPartGroupKey(panel);
      const row = block.rows.find((item) => item.key === rowKey);

      if (row) {
        row.indexes.push(index);
      } else {
        block.rows.push({ key: rowKey, indexes: [index], panel });
      }

      block.total += 1;
      blocks.set(blockKey, block);
    });

    // Порядок блоков — как в сборке.
    const order = new Map(
      plan.blocks.map((block, index) => [block.key, index]),
    );

    return [...blocks.values()].sort(
      (a, b) => (order.get(a.key) ?? Infinity) - (order.get(b.key) ?? Infinity),
    );
  }, [panels, plan]);

  const shownGroups = useMemo(() => {
    const parsed = parsePartQuery(query);

    if (
      parsed.numbers.length === 0 &&
      parsed.words.length === 0 &&
      parsed.positions.length === 0
    ) {
      return groups;
    }

    return groups
      .map((group) => ({
        ...group,
        rows: group.rows.filter((row) =>
          row.indexes.some((index) => partMatchesQuery(panels[index], parsed)),
        ),
      }))
      .filter((group) => group.rows.length > 0);
  }, [groups, panels, query]);
  // Совпадения в других файлах заказа: деталь со старой этикетки без номера
  // файла может оказаться не в этом файле. Одинаковые детали — одной строкой.
  const otherMatches = useMemo(() => {
    const parsed = parsePartQuery(query);

    if (
      !orderFiles ||
      (parsed.numbers.length === 0 &&
        parsed.words.length === 0 &&
        parsed.positions.length === 0)
    ) {
      return [];
    }

    return orderFiles
      .filter((file) => !file.current)
      .flatMap((file) => {
        const seen = new Map<
          string,
          {
            key: string;
            href: string;
            file: AssemblyOrderFile;
            part: AssemblyOrderFile["parts"][number];
            count: number;
          }
        >();

        file.parts.forEach((part, index) => {
          if (!partMatchesQuery(part, parsed)) {
            return;
          }

          const key = `${file.href}|${getPartGroupKey(part)}`;
          const row = seen.get(key);

          if (row) {
            row.count += 1;
          } else {
            seen.set(key, {
              key,
              href: `${file.href}?part=${index}`,
              file,
              part,
              count: 1,
            });
          }
        });

        return [...seen.values()];
      })
      .slice(0, 30);
  }, [orderFiles, query]);
  const step = stepIndex !== null ? plan.steps[stepIndex] : null;
  const stepOfPanel = useMemo(() => {
    const map = new Map<number, number>();

    plan.steps.forEach((item, index) => map.set(item.panel, index));
    return map;
  }, [plan]);
  // В сборке по шагам поставленное видно в своём цвете, текущая деталь
  // выделена, а всё, что ещё впереди, — едва заметными призраками: видно,
  // во что превращается изделие.
  const ghostBoxes = useMemo(() => {
    if (stepIndex === null) return undefined;
    const current = plan.steps[stepIndex]?.panel;

    return plan.steps
      .map((item) => item.panel)
      .filter((panel) => panel !== current && !done.has(panel));
  }, [done, plan, stepIndex]);
  const hiddenBoxes = useMemo(() => {
    if (stepIndex !== null) return undefined;

    return hideFronts
      ? fronts.filter((index) => index !== selected)
      : undefined;
  }, [fronts, hideFronts, selected, stepIndex]);
  const doneList = useMemo(() => [...done], [done]);

  // На телефоне макет может уйти за экран: возвращаем его плавно.
  const revealViewer = () => {
    const element = viewerRef.current;
    if (!element) return;
    const { top, bottom } = element.getBoundingClientRect();

    if (top < 0 || bottom > window.innerHeight) {
      element.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };
  const goToStep = (index: number) => {
    const next = Math.max(0, Math.min(plan.steps.length - 1, index));

    setStepDirection(stepIndex !== null && next < stepIndex ? "prev" : "next");
    setStepIndex(next);
    setSelected(plan.steps[next]?.panel ?? null);
  };
  const startSteps = () => {
    // Продолжаем с первой не поставленной детали.
    const firstOpen = plan.steps.findIndex((item) => !done.has(item.panel));

    goToStep(firstOpen >= 0 ? firstOpen : 0);
  };
  const leaveSteps = () => {
    setStepIndex(null);
    setSelected(null);
  };
  const stepDone = () => {
    if (!step || stepIndex === null) return;
    updateDone((current) => new Set(current).add(step.panel));

    if (stepIndex < plan.steps.length - 1) {
      goToStep(stepIndex + 1);
    }
  };

  const select = (index: number | null) => {
    if (stepIndex !== null) {
      // Нажатие на поставленную деталь — к её шагу.
      const target = index !== null ? stepOfPanel.get(index) : undefined;

      if (target !== undefined) goToStep(target);
      return;
    }

    if (mode === "original" && index !== null) setMode("parts");
    setSelected(index);

    if (index !== null) {
      setReplay((current) => current + 1);
      revealViewer();
    }
  };
  // Листание шага пальцем по карточке: влево — дальше, вправо — назад.
  const onSwipeStart = (event: ReactPointerEvent) => {
    if (event.pointerType === "mouse") return;
    swipeStart.current = { x: event.clientX, y: event.clientY };
  };
  const onSwipeEnd = (event: ReactPointerEvent) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start || stepIndex === null) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;

    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      goToStep(stepIndex + (dx < 0 ? 1 : -1));
    }
  };

  const panel = selected !== null ? panels[selected] : null;
  const sameCount = sameParts?.length ?? 0;
  const sameDone = sameParts?.filter((index) => done.has(index)).length ?? 0;
  const selectedDone = selected !== null && done.has(selected);
  // Одинаковые детали взаимозаменяемы: отмечаем ту, что отсканировали, а
  // если она уже стоит — следующую такую же.
  const nextToMark =
    selected === null
      ? null
      : !selectedDone
        ? selected
        : (sameParts?.find((index) => !done.has(index)) ?? null);

  const markPlaced = () => {
    if (nextToMark === null) return;
    updateDone((current) => new Set(current).add(nextToMark));
  };
  const unmark = () => {
    if (selected === null) return;
    const target = selectedDone
      ? selected
      : [...(sameParts ?? [])].reverse().find((index) => done.has(index));

    if (target === undefined) return;
    updateDone((current) => {
      const next = new Set(current);
      next.delete(target);
      return next;
    });
  };

  const progress = panels.length > 0 ? done.size / panels.length : 0;
  const askText = encodeURIComponent(
    `Вопрос по сборке: ${project.orderName || "заказ"}${panel ? `, деталь № ${panel.position} «${panel.name}»` : ""}`,
  );
  const askHref = `${whatsapp}?text=${askText}`;
  const facts: Array<[string, string]> = panel
    ? [
        [
          "Размер",
          `${size(panel)} × ${numberFormatter.format(panel.thickness)}`,
        ],
        ["Материал", project.materials[panel.material] || "не указан"],
        [
          "Кромка",
          `${describeEdgedSides(panel.edgedLengthSides, panel.edgedWidthSides)}${
            panel.edgeMaterial &&
            (panel.edgedLengthSides > 0 || panel.edgedWidthSides > 0)
              ? ` · ${panel.edgeMaterial}`
              : ""
          }`,
        ],
        [
          "Присадка",
          panel.drillHoles?.length ? `${panel.drillHoles.length} отв.` : "нет",
        ],
        [
          "Текстура",
          panel.textured
            ? "вдоль длины, не поворачивать"
            : "можно поворачивать",
        ],
      ]
    : [];

  const renderPartCard = (extra: string) =>
    panel && selected !== null ? (
      <section
        key={selected}
        aria-live="polite"
        className={`${extra} sborka-fade mx-2 mt-2 rounded-t-[22px] border border-b-0 border-[color:var(--line-strong)] bg-[var(--surface)] px-4 pt-4 pb-5 sm:mx-6 sm:rounded-[22px] sm:border-b lg:mb-6`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[22px] leading-tight font-bold break-words">
              {panel.name}
            </h2>
            {panel.block ? (
              <p className="mt-1 text-[13px] text-[var(--muted)]">
                {panel.block}
              </p>
            ) : null}
          </div>
          {panel.position ? (
            <div className="grid h-[52px] min-w-[52px] place-items-center rounded-xl bg-[var(--accent)] px-2 text-xl font-extrabold text-[var(--accent-ink)] tabular-nums">
              {panel.position}
            </div>
          ) : null}
        </div>
        <div
          className={
            embedded
              ? "lg:grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start lg:gap-4"
              : ""
          }
        >
          <PartSheet
            panel={panel}
            materialName={project.materials[panel.material] || ""}
            className="mt-3 rounded-2xl border border-[color:var(--line)] bg-[#fbf9f5] p-3 text-[#1b1c19] sm:p-4"
          />
          <div>
            <dl
              className={`mt-2.5 grid gap-2 ${embedded ? "sm:grid-cols-2 lg:mt-3" : "grid-cols-2 lg:grid-cols-3"}`}
            >
              {facts.map(([label, value], index) => (
                <div
                  key={label}
                  className={`${index === 0 && !embedded ? "col-span-2 lg:col-span-1" : ""} rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 py-2`}
                >
                  <dt className="text-[11.5px] text-[var(--muted)]">{label}</dt>
                  <dd className="mt-0.5 text-[14.5px] font-semibold break-words tabular-nums">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-2.5 text-[13.5px] leading-snug text-[var(--muted)]">
              {sameCount > 1 ? (
                <>
                  <b className="font-semibold text-[var(--foreground)]">
                    {embedded
                      ? `Таких деталей в проекте ${sameCount}.`
                      : `Таких деталей ${sameCount}, поставлено ${sameDone}.`}
                  </b>{" "}
                  {embedded
                    ? "Все они выделены на макете."
                    : "Подходит в любое из выделенных мест."}
                </>
              ) : selectedDone ? (
                <b className="font-semibold text-[var(--done,#7fbf8a)]">
                  Деталь отмечена как поставленная.
                </b>
              ) : (
                `Место детали в изделии выделено ${studio ? "на макете" : "янтарным"}.`
              )}
            </p>
          </div>
        </div>
        {embedded ? null : (
          <div className="mt-3.5 grid grid-cols-[1fr_auto] gap-2">
            {nextToMark !== null ? (
              <button
                type="button"
                onClick={markPlaced}
                className="inline-flex h-[50px] items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] text-[15.5px] font-bold text-[var(--accent-ink)]"
              >
                <Check className="size-5" />
                {selectedDone ? "Поставил ещё одну такую" : "Поставил на место"}
              </button>
            ) : (
              <button
                type="button"
                onClick={unmark}
                className="inline-flex h-[50px] items-center justify-center gap-2 rounded-2xl border border-[color:var(--line-strong)] text-[15px] font-semibold"
              >
                Снять отметку
              </button>
            )}
            <a
              href={askHref}
              target="_blank"
              rel="noreferrer"
              aria-label="Вопрос в цех по этой детали"
              className="grid h-[50px] w-[54px] place-items-center rounded-2xl border border-[color:var(--line-strong)]"
            >
              <MessageCircle className="size-5" />
            </a>
          </div>
        )}
        {!embedded && nextToMark !== null && sameDone > 0 ? (
          <button
            type="button"
            onClick={unmark}
            className="mt-2 text-[13px] text-[var(--muted)] underline underline-offset-4"
          >
            Снять последнюю отметку
          </button>
        ) : null}
      </section>
    ) : null;

  // Карточка шага: на телефоне под макетом, на компьютере справа, чтобы
  // макет и инструкция были видны одновременно.
  const renderStepCard = (
    step: (typeof plan.steps)[number],
    stepIndex: number,
  ) => (
    <section
      key={stepIndex}
      aria-live="polite"
      onPointerDown={onSwipeStart}
      onPointerUp={onSwipeEnd}
      onPointerCancel={() => (swipeStart.current = null)}
      className={`${
        stepDirection === "next" ? "sborka-step-next" : "sborka-step-prev"
      } mx-2 mt-2 touch-pan-y rounded-t-[22px] border border-b-0 border-[color:var(--line-strong)] bg-[var(--surface)] px-4 pt-4 pb-5 sm:mx-6 sm:rounded-[22px] sm:border-b lg:mb-6`}
    >
      <div className="flex items-baseline justify-between gap-3 text-[12.5px] font-bold">
        <span className="min-w-0 truncate text-[var(--accent)] uppercase">
          Шаг {step.inBlock} из {step.blockSteps} · {step.blockLabel}
        </span>
        <span className="shrink-0 font-medium text-[var(--muted)] tabular-nums">
          {stepIndex + 1} / {plan.steps.length}
        </span>
      </div>
      <div className="mt-1.5 flex items-start justify-between gap-3">
        <h2 className="text-[20px] leading-tight font-bold break-words">
          Поставьте: {panels[step.panel].name}
        </h2>
        {panels[step.panel].position ? (
          <div className="grid h-11 min-w-11 shrink-0 place-items-center rounded-xl bg-[var(--accent)] px-2 text-lg font-extrabold text-[var(--accent-ink)] tabular-nums">
            {panels[step.panel].position}
          </div>
        ) : null}
      </div>
      <p className="mt-1.5 text-[13.5px] leading-snug text-[var(--muted)]">
        {size(panels[step.panel])} мм. {step.hint}
      </p>
      <ul className="mt-3 grid gap-1.5">
        {step.fasteners.map((item) => (
          <li
            key={item.name}
            className="flex items-center justify-between gap-3 rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-sm"
          >
            <span className="min-w-0 break-words">{item.name}</span>
            <b className="font-bold whitespace-nowrap text-[var(--accent)] tabular-nums">
              × {item.count}
            </b>
          </li>
        ))}
        {step.tools.map((tool) => (
          <li
            key={tool}
            className="flex items-center justify-between gap-3 rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-sm"
          >
            <span>{tool}</span>
            <b className="font-bold text-[var(--accent)]">инструмент</b>
          </li>
        ))}
        {step.attachedTo.length > 0 ? (
          <li className="rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 py-2 text-sm">
            <span className="text-[var(--muted)]">Крепится к: </span>
            {step.attachedTo
              .slice(0, 4)
              .map((index) =>
                panels[index].position
                  ? `${panels[index].name} № ${panels[index].position}`
                  : panels[index].name,
              )
              .join(", ")}
          </li>
        ) : null}
      </ul>
      <div className="mt-3.5 grid grid-cols-[48px_minmax(0,1fr)_48px] gap-2">
        <button
          type="button"
          onClick={() => goToStep(stepIndex - 1)}
          disabled={stepIndex === 0}
          aria-label="Предыдущий шаг"
          className="grid h-[50px] place-items-center rounded-2xl border border-[color:var(--line-strong)] disabled:opacity-40"
        >
          <ChevronLeft className="size-5" />
        </button>
        <button
          type="button"
          onClick={stepDone}
          className="inline-flex h-[50px] min-w-0 items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-3 text-[15px] font-bold whitespace-nowrap text-[var(--accent-ink)] transition active:scale-[0.98]"
        >
          <Check className="size-5 shrink-0" />
          {stepIndex < plan.steps.length - 1 ? (
            <span>
              Готово<span className="max-[400px]:hidden">, дальше</span>
            </span>
          ) : (
            "Всё собрано"
          )}
        </button>
        <button
          type="button"
          onClick={() => goToStep(stepIndex + 1)}
          disabled={stepIndex >= plan.steps.length - 1}
          aria-label="Следующий шаг"
          className="grid h-[50px] place-items-center rounded-2xl border border-[color:var(--line-strong)] disabled:opacity-40"
        >
          <ChevronRight className="size-5" />
        </button>
      </div>
    </section>
  );

  const chip = (active: boolean) =>
    `inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition ${
      active
        ? "border-[var(--foreground)] bg-[var(--foreground)] text-[var(--background)]"
        : "border-[color:var(--line-strong)] text-[var(--muted)] hover:text-[var(--foreground)]"
    }`;

  return (
    <div
      className={
        embedded
          ? `${studio ? "theme-studio" : "theme-walnut"} overflow-clip rounded-2xl`
          : `${studio ? "theme-studio" : "theme-walnut"} min-h-svh`
      }
    >
      {photo ? (
        <PhotoRender
          project={project}
          hidden={hideFronts ? fronts : undefined}
          title={project.orderName}
          onClose={() => setPhoto(false)}
        />
      ) : null}
      <header
        className={`${embedded ? "hidden" : ""} sticky top-0 z-30 border-b border-[color:var(--line)] bg-[var(--background)]/95 backdrop-blur`}
      >
        <div className="flex items-center gap-4 px-4 py-3 sm:px-6">
          <ArtisanLogo className="h-[18px] w-auto shrink-0 sm:h-5" />
          <span className="hidden h-6 w-px bg-[var(--line-strong)] lg:block" />
          <h1 className="hidden min-w-0 truncate text-[17px] font-semibold lg:block">
            {project.orderName || "Заказ"}{" "}
            <span className="font-normal text-[var(--muted)]">
              · {panels.length} {pluralParts(panels.length)}
            </span>
          </h1>
          <div className="ml-auto flex items-center gap-3">
            <div className="hidden items-center gap-3 text-[13px] text-[var(--muted)] sm:flex">
              <div className="h-1.5 w-40 overflow-hidden rounded-full bg-[var(--line)] lg:w-56">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-[width]"
                  style={{ width: `${progress * 100}%` }}
                />
              </div>
              <span className="tabular-nums">
                {done.size} из {panels.length}
              </span>
            </div>
            <a
              href={askHref}
              target="_blank"
              rel="noreferrer"
              className="hidden h-10 items-center gap-2 rounded-xl border border-[color:var(--line-strong)] px-3.5 text-sm font-semibold sm:inline-flex"
            >
              <MessageCircle className="size-4" /> Вопрос в цех
            </a>
            <span className="rounded-full border border-[color:var(--line-strong)] px-3 py-1 text-xs font-semibold text-[var(--accent)] sm:hidden">
              Сборка
            </span>
          </div>
        </div>
      </header>

      <div
        className={`grid ${
          embedded
            ? "lg:grid-cols-[minmax(0,1fr)_360px]"
            : "lg:grid-cols-[minmax(0,1fr)_420px]"
        }`}
      >
        <main className="min-w-0">
          <div
            // Встроенный вид: название и счётчик уже в карточке проекта.
            className={embedded ? "hidden" : "px-4 pt-3 lg:hidden"}
          >
            <h1 className="text-xl leading-tight font-bold">
              {project.orderName || "Заказ"}
            </h1>
            <div className="mt-2.5 flex items-center gap-3 text-[13px] text-[var(--muted)]">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--line)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-[width]"
                  style={{ width: `${progress * 100}%` }}
                />
              </div>
              <span className="tabular-nums">
                {done.size} из {panels.length}
              </span>
            </div>
          </div>

          <div className="flex [scrollbar-width:none] gap-2 overflow-x-auto px-4 pt-3 sm:px-6">
            {stepIndex === null ? (
              <>
                {original ? (
                  <button
                    type="button"
                    className={chip(mode === "original")}
                    aria-pressed={mode === "original"}
                    onClick={() => {
                      setMode("original");
                      setExploded(false);
                      setHideFronts(false);
                      setSelected(null);
                    }}
                  >
                    Оригинал
                  </button>
                ) : null}
                <button
                  type="button"
                  className={chip(mode === "parts")}
                  aria-pressed={mode === "parts"}
                  onClick={() => {
                    setMode("parts");
                    setExploded(false);
                  }}
                >
                  Детали 3D
                </button>
                <button
                  type="button"
                  className={chip(mode === "assembly")}
                  aria-pressed={mode === "assembly"}
                  onClick={() => setMode("assembly")}
                >
                  Схема
                </button>
              </>
            ) : null}
            {plan.steps.length > 0 ? (
              <button
                type="button"
                aria-pressed={stepIndex !== null}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold transition ${
                  stepIndex !== null
                    ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                    : "border border-[var(--accent)] text-[var(--accent)]"
                }`}
                onClick={() =>
                  stepIndex === null ? startSteps() : leaveSteps()
                }
              >
                <Footprints className="size-4" />
                {stepIndex === null ? "Сборка по шагам" : "Выйти из шагов"}
              </button>
            ) : null}
            {stepIndex === null && mode !== "original" ? (
              <>
                <button
                  type="button"
                  className={chip(selected === null)}
                  onClick={() => select(null)}
                >
                  Всё изделие
                </button>
                {fronts.length > 0 ? (
                  <button
                    type="button"
                    aria-pressed={hideFronts}
                    className={chip(hideFronts)}
                    onClick={() => setHideFronts((current) => !current)}
                  >
                    Без фасадов
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-pressed={exploded}
                  className={chip(exploded)}
                  onClick={() => {
                    setMode("assembly");
                    setExploded((current) => !current);
                  }}
                >
                  Разнести
                </button>
                <button
                  type="button"
                  className={chip(false)}
                  onClick={() => setPhoto(true)}
                >
                  <Camera className="size-4" />
                  Фото как в рендере
                </button>
              </>
            ) : null}
          </div>

          {stepIndex !== null && plan.blocks.length > 1 ? (
            <div className="flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-4 pt-2 sm:px-6">
              {plan.blocks.map((block) => {
                const current =
                  stepIndex >= block.first && stepIndex <= block.last;
                const complete = plan.steps
                  .slice(block.first, block.last + 1)
                  .every((item) => done.has(item.panel));

                return (
                  <button
                    key={block.key}
                    type="button"
                    onClick={() => goToStep(block.first)}
                    className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-3 text-[12.5px] font-semibold ${
                      current
                        ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                        : complete
                          ? "border-[color:var(--done-line,#3d5a42)] text-[var(--done,#7fbf8a)]"
                          : "border-[color:var(--line-strong)] text-[var(--muted)]"
                    }`}
                  >
                    {complete && !current ? (
                      <Check className="size-3.5" />
                    ) : null}
                    {block.label}
                  </button>
                );
              })}
            </div>
          ) : null}

          <div
            ref={viewerRef}
            className={`scroll-mt-2 px-2 pt-2 sm:px-6 [&_canvas]:rounded-2xl ${
              stepIndex !== null
                ? `max-lg:sticky ${embedded ? "max-lg:top-0" : "max-lg:top-[57px]"} max-lg:z-20 max-lg:bg-[var(--background)] max-lg:pb-1`
                : ""
            }`}
          >
            {mode !== "assembly" && stepIndex === null ? (
              <Studio
                project={project}
                original={mode === "original" ? original : undefined}
                selected={selected}
                onSelect={select}
                hidden={hiddenBoxes}
                onUnavailable={() => setMode("assembly")}
              />
            ) : (
              <BazisViewer
                smooth
                ghostBoxes={ghostBoxes}
                bare
                boxes={boxes}
                joints={project.joints}
                toneColors={toneColors}
                highlightBoxes={step ? [step.panel] : sameParts}
                animationKey={
                  step ? (stepIndex ?? 0) : sameParts ? replay : undefined
                }
                selectedIndex={selected}
                onSelectChange={select}
                hiddenBoxes={hiddenBoxes}
                doneBoxes={stepIndex === null ? doneList : undefined}
                exploded={exploded}
                selectColor={studio ? TERRACOTTA : AMBER}
                canvasClassName={
                  studio
                    ? "bg-[#eee8de] bg-[radial-gradient(120%_90%_at_50%_15%,#faf7f2_0%,#eee8de_55%,#e3dbcd_100%)] border-transparent"
                    : "bg-[#1b1713] border-transparent"
                }
                heightClassName={
                  stepIndex !== null
                    ? embedded
                      ? "h-[38svh] min-h-60 lg:h-[56vh]"
                      : "h-[38svh] min-h-60 lg:h-[calc(100svh-330px)]"
                    : embedded
                      ? "h-[46svh] min-h-72 lg:h-[56vh]"
                      : "h-[46svh] min-h-72 lg:h-[calc(100svh-330px)]"
                }
              />
            )}
          </div>

          {step && stepIndex !== null ? (
            <div className="lg:hidden">{renderStepCard(step, stepIndex)}</div>
          ) : panel && selected !== null ? (
            renderPartCard(embedded ? "lg:hidden" : "")
          ) : (
            <p className="flex items-center gap-2 px-4 pt-3 pb-4 text-[13.5px] text-[var(--muted)] sm:px-6">
              <ScanLine className="size-4 shrink-0" />
              {findHint
                ? orderFiles
                  ? `На этикетке нет номера детали. Введите название или размеры с этикетки — ищем во всех ${orderFiles.length} файлах заказа.`
                  : "На этикетке нет номера детали. Найдите её в списке ниже: введите название или размеры с этикетки."
                : embedded
                  ? "Нажмите на деталь на макете или в списке — покажем её место и размеры."
                  : "Нажмите на деталь на макете или в списке, чтобы увидеть её место и размеры. Отсканируйте QR на детали, чтобы сразу открыть её."}
            </p>
          )}
        </main>

        <aside
          className={`border-t border-[color:var(--line)] bg-[var(--surface)] lg:overflow-y-auto lg:border-t-0 lg:border-l ${
            embedded
              ? "max-h-[52vh] overflow-y-auto lg:h-[calc(56vh+120px)] lg:max-h-none"
              : "lg:sticky lg:top-[65px] lg:h-[calc(100svh-65px)]"
          }`}
        >
          {step && stepIndex !== null ? (
            <div className="hidden px-3 pt-3 lg:block [&>section]:m-0 [&>section]:rounded-[22px] [&>section]:border-b">
              {renderStepCard(step, stepIndex)}
            </div>
          ) : null}
          <div
            className={`sticky ${embedded ? "top-0" : "top-[57px]"} z-10 bg-[var(--surface)] px-4 pt-4 pb-2 lg:top-0 lg:px-5`}
          >
            <div className="flex gap-1 rounded-2xl border border-[color:var(--line)] bg-[var(--surface-strong)] p-1">
              {(
                [
                  ["parts", "Детали", Layers],
                  ["hardware", "Фурнитура", Package],
                ] as const
              ).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setTab(value)}
                  aria-pressed={tab === value}
                  className={`inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold transition ${
                    tab === value
                      ? "bg-[var(--foreground)] text-[var(--background)]"
                      : "text-[var(--muted)]"
                  }`}
                >
                  <Icon className="size-4" /> {label}
                </button>
              ))}
            </div>
          </div>

          {tab === "parts" ? (
            <div className="px-4 pb-8 lg:px-5">
              {orderFiles ? (
                <nav
                  aria-label="Файлы заказа"
                  className="mt-3 flex gap-1.5 overflow-x-auto pb-1"
                >
                  {orderFiles.map((file) => (
                    <a
                      key={file.href}
                      href={`${file.href}?all=1`}
                      aria-current={file.current ? "page" : undefined}
                      title={file.name}
                      className={`max-w-[220px] shrink-0 truncate rounded-full border px-3 py-1.5 text-[12.5px] font-semibold ${
                        file.current
                          ? "border-[var(--accent)] bg-[var(--surface-strong)] text-[var(--foreground)]"
                          : "border-[color:var(--line)] text-[var(--muted)]"
                      }`}
                    >
                      {file.label}
                      {file.name ? ` · ${file.name}` : ""}
                    </a>
                  ))}
                </nav>
              ) : null}
              <label className="mt-3 flex h-11 items-center gap-2 rounded-xl border border-[color:var(--line-strong)] bg-[var(--surface-strong)] px-3">
                <Search className="size-4 shrink-0 text-[var(--muted)]" />
                <input
                  type="text"
                  enterKeyHint="search"
                  value={query}
                  autoFocus={findHint}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    const first = shownGroups[0]?.rows[0];

                    if (event.key === "Enter" && first) {
                      event.preventDefault();
                      select(
                        first.indexes.find((index) => !done.has(index)) ??
                          first.indexes[0],
                      );
                    } else if (event.key === "Enter" && otherMatches[0]) {
                      event.preventDefault();
                      window.location.assign(otherMatches[0].href);
                    }
                  }}
                  placeholder="Найти деталь: название, размер, №"
                  aria-label="Найти деталь по названию, размерам или номеру"
                  className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-[var(--muted)]"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Очистить поиск"
                    className="grid size-7 place-items-center rounded-lg text-[var(--muted)]"
                  >
                    <X className="size-4" />
                  </button>
                ) : null}
              </label>
              {query &&
              shownGroups.length === 0 &&
              otherMatches.length === 0 ? (
                <p className="mt-3 text-sm text-[var(--muted)]">
                  {orderFiles
                    ? "Такой детали нет ни в одном файле заказа. Проверьте размеры или напишите только название."
                    : "Такой детали нет. Проверьте размеры или напишите только название."}
                </p>
              ) : null}
              {otherMatches.length > 0 ? (
                <section className="mt-3">
                  <h3 className="mb-1.5 text-[12.5px] font-semibold text-[var(--muted)]">
                    {shownGroups.length === 0
                      ? "В этом файле нет, нашлось в других файлах заказа"
                      : "Ещё в других файлах заказа"}
                  </h3>
                  <ul className="grid gap-1">
                    {otherMatches.map((match) => (
                      <li key={match.key}>
                        <a
                          href={match.href}
                          className="grid gap-0.5 rounded-xl border border-[color:var(--line)] px-3 py-2 text-sm transition hover:border-[var(--accent)] hover:bg-[var(--surface-strong)]"
                        >
                          <span className="text-[12px] text-[var(--muted)]">
                            {match.file.label}
                            {match.file.name ? ` · ${match.file.name}` : ""}
                          </span>
                          <span className="font-medium break-words">
                            {match.part.name}
                          </span>
                          <span className="text-[12.5px] text-[var(--muted)] tabular-nums">
                            {numberFormatter.format(match.part.length)} ×{" "}
                            {numberFormatter.format(match.part.width)} ×{" "}
                            {numberFormatter.format(match.part.thickness)}
                            {match.part.position
                              ? ` · №${match.part.position}`
                              : ""}
                            {match.count > 1 ? ` · ${match.count} шт` : ""}
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {shownGroups.map((group) => {
                const groupDone = group.rows.reduce(
                  (sum, row) =>
                    sum + row.indexes.filter((index) => done.has(index)).length,
                  0,
                );

                return (
                  <section key={group.key} className="mt-3">
                    <h3 className="mb-1.5 flex justify-between gap-3 text-[12.5px] font-semibold text-[var(--muted)]">
                      <span className="min-w-0 truncate">{group.label}</span>
                      <span
                        className={`tabular-nums ${groupDone === group.total ? "text-[var(--done,#7fbf8a)]" : ""}`}
                      >
                        {groupDone} / {group.total}
                      </span>
                    </h3>
                    <ul className="grid">
                      {group.rows.map((row) => {
                        const rowDone = row.indexes.filter((index) =>
                          done.has(index),
                        ).length;
                        const complete = rowDone === row.indexes.length;
                        const isSelected =
                          selected !== null && row.indexes.includes(selected);

                        return (
                          <li key={row.key}>
                            <button
                              type="button"
                              onClick={() =>
                                select(
                                  row.indexes.find(
                                    (index) => !done.has(index),
                                  ) ?? row.indexes[0],
                                )
                              }
                              className={`grid w-full ${embedded ? "grid-cols-[34px_minmax(0,1fr)_auto]" : "grid-cols-[22px_minmax(0,1fr)_auto]"} items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left text-sm transition ${
                                isSelected
                                  ? "border-[var(--accent)] bg-[var(--surface-strong)]"
                                  : "border-transparent hover:bg-[var(--surface-strong)]"
                              }`}
                            >
                              {embedded ? (
                                <PartThumb panel={row.panel} />
                              ) : (
                                <span
                                  aria-hidden
                                  className={`grid size-5 place-items-center rounded-md border-[1.5px] ${
                                    complete
                                      ? "border-[var(--done,#7fbf8a)] bg-[var(--done,#7fbf8a)] text-[var(--done-ink,#10140f)]"
                                      : "border-[color:var(--line-strong)]"
                                  }`}
                                >
                                  {complete ? (
                                    <Check
                                      className="size-3.5"
                                      strokeWidth={3}
                                    />
                                  ) : null}
                                </span>
                              )}
                              <span className="min-w-0">
                                <span className="font-medium break-words">
                                  {row.panel.name}
                                </span>
                                {embedded ? (
                                  <span className="block text-[12.5px] text-[var(--muted)] tabular-nums">
                                    {size(row.panel)} ×{" "}
                                    {numberFormatter.format(
                                      row.panel.thickness,
                                    )}
                                    {row.indexes.length > 1
                                      ? ` · ${row.indexes.length} шт`
                                      : ""}
                                    {row.panel.edgedLengthSides +
                                      row.panel.edgedWidthSides >
                                    0
                                      ? ` · кромка ${edgeShort(row.panel)}`
                                      : ""}
                                    {row.panel.drillHoles?.length
                                      ? ` · ${row.panel.drillHoles.length} отв.`
                                      : ""}
                                  </span>
                                ) : (
                                  <>
                                    {" "}
                                    <span className="text-[12.5px] whitespace-nowrap text-[var(--muted)] tabular-nums">
                                      {size(row.panel)}
                                      {row.indexes.length > 1
                                        ? ` · ${rowDone}/${row.indexes.length} шт`
                                        : ""}
                                    </span>
                                  </>
                                )}
                              </span>
                              <span className="text-xs font-bold whitespace-nowrap text-[var(--muted)] tabular-nums">
                                {positionsLabel(panels, row.indexes)}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="px-4 pb-8 lg:px-5">
              {project.hardware.length > 0 ? (
                <ul className="mt-2 grid gap-1.5">
                  {project.hardware.map((item) => (
                    <li
                      key={item.name}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 py-2.5 text-sm"
                    >
                      <span className="min-w-0 break-words">{item.name}</span>
                      <b className="font-bold whitespace-nowrap text-[var(--accent)] tabular-nums">
                        × {numberFormatter.format(item.quantity)}
                      </b>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-[var(--muted)]">
                  В файле Базиса нет списка фурнитуры.
                </p>
              )}
            </div>
          )}

          <a
            href={askHref}
            target="_blank"
            rel="noreferrer"
            className="mx-4 mb-6 flex h-12 items-center justify-center gap-2 rounded-2xl border border-[color:var(--line-strong)] text-sm font-semibold sm:hidden"
          >
            <MessageCircle className="size-4" /> Вопрос в цех
          </a>
        </aside>
      </div>
      {embedded && stepIndex === null ? (
        <div className="hidden lg:block [&>section]:mx-6 [&>section]:mt-4">
          {renderPartCard("")}
        </div>
      ) : null}
    </div>
  );
}
