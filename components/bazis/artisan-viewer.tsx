"use client";

import { lazy, Suspense, useMemo, useState } from "react";
import {
  Box,
  DraftingCompass,
  Eye,
  EyeOff,
  Layers,
  MousePointer2,
  X,
} from "lucide-react";
import { BazisViewer } from "./bazis-viewer";
import { guessDecorColor } from "@/features/bazis/decor-color";
import {
  isFrontPanel,
  toViewerBoxes,
  type BazisViewProject,
} from "@/features/bazis/project-view";
import {
  decorPattern,
  PATTERN_COLORS,
} from "@/features/constructor/decor-texture";

function previewColor(name: string) {
  if (/с[іи]рий шифер|серый шифер|slate grey/i.test(name)) return [94, 98, 100];
  if (/поролон/i.test(name)) return [218, 208, 191];
  return guessDecorColor(name) ?? PATTERN_COLORS[decorPattern(name)];
}

const Studio = lazy(() => import("@/features/bazis/assembly/studio"));

export function ArtisanViewer({
  project,
  title,
  reference,
}: {
  project: BazisViewProject;
  title: string;
  reference?: string;
}) {
  const [technical, setTechnical] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [open, setOpen] = useState(false);
  const [selected, select] = useState<number | null>(null);
  const boxes = useMemo(() => toViewerBoxes(project), [project]);
  const fronts = useMemo(
    () =>
      project.panels.flatMap((panel, i) => (isFrontPanel(panel) ? [i] : [])),
    [project],
  );
  const colors = useMemo(() => project.materials.map(previewColor), [project]);
  const counts = useMemo(() => {
    const result = project.materials.map(() => 0);
    for (const box of boxes) result[box.tone]++;
    return result;
  }, [boxes, project.materials]);
  const hidden = open ? fronts : undefined;
  const info = selected === null ? null : boxes[selected]?.info;
  const button =
    "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition hover:bg-neutral-200 aria-pressed:bg-neutral-900 aria-pressed:text-white";

  return (
    <section
      className="mb-6 min-w-0 rounded-2xl border border-neutral-200 bg-white text-neutral-900 shadow-sm print:hidden"
      aria-label="Просмотр проекта БАЗИС"
    >
      <header className="flex flex-wrap items-center justify-between gap-4 p-4 md:px-6">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-wide text-neutral-500">
            {reference && <>Заявка {reference} · </>}БАЗИС
          </p>
          <h2 className="mt-1 text-xl font-semibold break-words">{title}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl bg-neutral-100 p-1">
            <button
              type="button"
              aria-pressed={!technical}
              onClick={() => {
                setUnavailable(false);
                setTechnical(false);
              }}
              className={button}
            >
              <Box size={16} />
              3D-модель
            </button>
            <button
              type="button"
              aria-pressed={technical}
              onClick={() => setTechnical(true)}
              className={button}
            >
              <DraftingCompass size={16} />
              Схема
            </button>
          </div>
          {fronts.length > 0 && fronts.length < boxes.length && (
            <button
              type="button"
              aria-pressed={open}
              className={button + " border border-neutral-200"}
              onClick={() => {
                if (!open && selected !== null && fronts.includes(selected))
                  select(null);
                setOpen(!open);
              }}
            >
              {open ? <Eye size={16} /> : <EyeOff size={16} />}
              {open ? "Показать фасады" : "Скрыть фасады"}
            </button>
          )}
        </div>
      </header>
      {unavailable && (
        <p role="status" className="bg-amber-50 p-3 text-sm">
          3D недоступно в этом браузере. Открыта техническая схема.
        </p>
      )}
      {technical ? (
        <div className="min-w-0 p-3">
          <BazisViewer
            boxes={boxes}
            joints={project.joints}
            selectedIndex={selected}
            onSelectChange={select}
            hiddenBoxes={hidden}
            toneColors={colors}
          />
        </div>
      ) : (
        <div className="grid min-w-0 border-t border-neutral-200 lg:grid-cols-[minmax(0,1fr)_292px]">
          <div className="min-w-0">
            <Suspense
              fallback={
                <p className="grid h-[65svh] place-items-center bg-neutral-100 text-sm">
                  Загружаем 3D…
                </p>
              }
            >
              <Studio
                presentation
                colors={colors}
                project={project}
                selected={selected}
                hidden={hidden}
                onSelect={select}
                onUnavailable={() => {
                  setTechnical(true);
                  setUnavailable(true);
                }}
              />
            </Suspense>
          </div>
          <aside className="min-w-0 space-y-5 border-neutral-200 p-5 text-sm lg:border-l">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-semibold">
                <Layers size={17} />
                Детали
              </h3>
              <span className="rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold tabular-nums">
                {open ? boxes.length - fronts.length + " из " : ""}
                {boxes.length}
              </span>
            </div>
            <select
              aria-label="Выбрать деталь"
              className="w-full rounded-lg border border-neutral-300 bg-white p-2.5 text-sm"
              value={selected ?? ""}
              onChange={(e) =>
                select(e.target.value === "" ? null : Number(e.target.value))
              }
            >
              <option value="">Все видимые детали</option>
              {boxes.map(({ index, info }) =>
                hidden?.includes(index) ? null : (
                  <option key={index} value={index}>
                    №{index + 1} · {info.name} · {info.length} × {info.width}
                  </option>
                ),
              )}
            </select>
            {info ? (
              <div className="space-y-3 rounded-xl bg-amber-50 p-4 break-words">
                <div className="flex items-start justify-between gap-2">
                  <strong>{info.name}</strong>
                  <button
                    type="button"
                    aria-label="Снять выделение"
                    onClick={() => select(null)}
                  >
                    <X size={18} />
                  </button>
                </div>
                {info.position && <p>Позиция БАЗИС · {info.position}</p>}
                <p className="font-medium">
                  {info.length} × {info.width} × {info.thickness} мм
                </p>
                <p>{info.material}</p>
                {info.block && <p>Блок · {info.block}</p>}
                {!!info.edges && (
                  <p>
                    Кромка · {info.edges} {info.edgeMaterial}
                  </p>
                )}
                {!!info.holes && <p>Отверстий · {info.holes}</p>}
                <button
                  type="button"
                  className="font-semibold underline underline-offset-4"
                  onClick={() => setTechnical(true)}
                >
                  Показать на схеме
                </button>
              </div>
            ) : (
              <p className="flex gap-2 text-xs leading-relaxed text-neutral-500">
                <MousePointer2 size={16} className="shrink-0" />
                Выберите деталь на модели или в списке, чтобы проверить размеры
                и кромку.
              </p>
            )}
            <div className="border-t border-neutral-200 pt-5">
              <h3 className="mb-4 font-semibold">Материалы проекта</h3>
              <ul className="space-y-4">
                {project.materials.map((name, i) => (
                  <li key={i} className="flex items-center gap-3">
                    <span
                      className="size-9 shrink-0 rounded-lg border border-black/10"
                      style={{
                        backgroundColor: "rgb(" + colors[i].join(",") + ")",
                      }}
                    />
                    <span className="min-w-0 grow text-[13px] leading-snug break-words">
                      {name || "Без названия"}
                    </span>
                    <span className="text-xs text-neutral-500 tabular-nums">
                      {counts[i]}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-xs leading-relaxed text-neutral-500">
                Оттенки ориентировочные. Для проверки присадки откройте схему.
              </p>
            </div>
            {!!project.hardware.length && (
              <details className="border-t border-neutral-200 pt-4">
                <summary className="cursor-pointer font-semibold">
                  Фурнитура по файлу · {project.hardware.length}
                </summary>
                <ul className="mt-4 max-h-72 space-y-3 overflow-y-auto pr-2 text-xs">
                  {project.hardware.map(({ name, quantity }, i) => (
                    <li
                      className="flex items-baseline justify-between gap-3"
                      key={i}
                    >
                      <span className="min-w-0 break-words">{name}</span>
                      <span className="font-semibold tabular-nums">
                        {quantity}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}
