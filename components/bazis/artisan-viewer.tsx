"use client";

import { useEffect, lazy, Suspense, useMemo, useState } from "react";
import {
  Box,
  Camera,
  DoorOpen,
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

import { previewMotions, posedProject } from "@/features/bazis/preview-motion";
import { PreviewDecorPicker, type PreviewDecor } from "./preview-decor";
const PhotoRender = lazy(() =>
  import("@/features/bazis/assembly/photo-render").then((module) => ({
    default: module.PhotoRender,
  })),
);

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
  const [photo, setPhoto] = useState(false);
  const [picker, setPicker] = useState<number | null>(null);
  const [overrides, setOverrides] = useState<Record<number, PreviewDecor>>({});
  const [verified, setVerified] = useState<(string | null)[]>([]);
  useEffect(() => {
    let cancelled = false;
    if (project.materialImages?.some(Boolean)) {
      void import("@/features/constructor/furniture-scene")
        .then(async ({ findSwatch }) => {
          const images = await Promise.all(
            (project.materialImages ?? []).map(async (url) =>
              url && (await findSwatch([url])) ? url : null,
            ),
          );
          if (!cancelled) setVerified(images);
        })
        .catch(() => {
          /* Цвет по названию остаётся доступен. */
        });
    }
    return () => {
      cancelled = true;
    };
  }, [project]);
  const display = useMemo(
    () => ({
      ...project,
      materials: project.materials.map((name, i) => overrides[i]?.name ?? name),
      materialImages: project.materials.map(
        (_, i) => overrides[i]?.image ?? verified[i] ?? null,
      ),
    }),
    [project, overrides, verified],
  );
  const colors = useMemo(() => display.materials.map(previewColor), [display]);
  const motions = useMemo(() => previewMotions(project), [project]);
  const mechanisms = [...new Set(motions.values())];
  const doors = mechanisms.filter((m) => m.kind === "door");
  const drawers = mechanisms.filter((m) => m.kind === "drawer");
  const current = selected === null ? undefined : motions.get(selected);
  const [opened, setOpened] = useState<Set<number>>(() => new Set());
  function toggle(ids: number[]) {
    const next = new Set(opened);
    const close = ids.every((id) => next.has(id));
    ids.forEach((id) => (close ? next.delete(id) : next.add(id)));
    setOpened(next);
    select(null);
  }
  const shot = useMemo(
    () => (photo ? posedProject(display, motions, opened) : display),
    [photo, display, motions, opened],
  );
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
                setOpened(new Set());
                setOpen(!open);
              }}
            >
              {open ? <Eye size={16} /> : <EyeOff size={16} />}
              {open ? "Показать фасады" : "Скрыть фасады"}
            </button>
          )}
        </div>
      </header>
      {!technical && (
        <div className="flex flex-wrap items-center gap-2 border-t border-neutral-100 px-4 py-2 md:px-6">
          {!open && doors.length > 0 && (
            <button
              type="button"
              className={button + " border border-neutral-200"}
              aria-pressed={doors.every((m) => opened.has(m.id))}
              onClick={() => toggle(doors.map((m) => m.id))}
            >
              <DoorOpen size={16} />
              {doors.every((m) => opened.has(m.id))
                ? "Закрыть двери"
                : "Открыть двери"}{" "}
              · {doors.length}
            </button>
          )}
          {!open && drawers.length > 0 && (
            <button
              type="button"
              className={button + " border border-neutral-200"}
              aria-pressed={drawers.every((m) => opened.has(m.id))}
              onClick={() => toggle(drawers.map((m) => m.id))}
            >
              {drawers.every((m) => opened.has(m.id))
                ? "Задвинуть ящики"
                : "Выдвинуть ящики"}{" "}
              · {drawers.length}
            </button>
          )}
          {!!opened.size && (
            <button
              type="button"
              className={button}
              onClick={() => {
                setOpened(new Set());
                select(null);
              }}
            >
              Вернуть исходный вид
            </button>
          )}
          <button
            type="button"
            className={button + " ml-auto bg-amber-300 hover:bg-amber-400"}
            onClick={() => setPhoto(true)}
          >
            <Camera size={16} />
            Рендер
          </button>
        </div>
      )}
      {photo && (
        <Suspense
          fallback={
            <button
              type="button"
              onClick={() => setPhoto(false)}
              className={button}
            >
              Загружаем рендер… Отменить
            </button>
          }
        >
          <PhotoRender
            project={shot}
            hidden={hidden}
            title={title}
            colors={colors}
            onClose={() => setPhoto(false)}
          />
        </Suspense>
      )}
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
                motions={motions}
                opened={opened}
                project={display}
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
                {current && !open && (
                  <>
                    {current.kind === "door" && (
                      <p>
                        {current.names.join(", ")} · {current.cups.length} шт.
                      </p>
                    )}
                    <button
                      type="button"
                      className={button + " bg-white"}
                      onClick={() => toggle([current.id])}
                    >
                      {current.kind === "door"
                        ? opened.has(current.id)
                          ? "Закрыть дверь"
                          : "Открыть дверь"
                        : opened.has(current.id)
                          ? "Задвинуть ящик"
                          : "Выдвинуть ящик"}
                    </button>
                  </>
                )}
                {selected !== null &&
                  project.panels[selected]?.grooves?.map((g, i) => (
                    <p key={i}>
                      {g.name} · {Math.round(Math.max(g.width, g.height))} мм
                    </p>
                  ))}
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
                  <li key={i}>
                    <button
                      type="button"
                      className="flex w-full items-center gap-3 text-left hover:underline"
                      title="Выбрать декор из каталога"
                      onClick={() => setPicker(picker === i ? null : i)}
                    >
                      <span
                        className="size-9 shrink-0 rounded-lg border border-black/10"
                        style={{
                          backgroundSize: "cover",
                          backgroundImage: display.materialImages[i]
                            ? "url(" +
                              JSON.stringify(display.materialImages[i]) +
                              ")"
                            : undefined,
                          backgroundColor: "rgb(" + colors[i].join(",") + ")",
                        }}
                      />
                      <span className="min-w-0 grow text-[13px] leading-snug break-words">
                        {name || "Без названия"}
                        <span className="mt-1 block text-xs text-amber-800">
                          {overrides[i]?.name ??
                            (display.materialImages[i]
                              ? "Образец из каталога"
                              : "Выбрать декор")}
                        </span>
                      </span>
                      <span className="text-xs text-neutral-500 tabular-nums">
                        {counts[i]}
                      </span>
                    </button>
                    {overrides[i] && (
                      <button
                        type="button"
                        className="mt-1 text-xs underline"
                        onClick={() =>
                          setOverrides((prev) => {
                            const next = { ...prev };
                            delete next[i];
                            return next;
                          })
                        }
                      >
                        Вернуть декор
                      </button>
                    )}
                    {picker === i && (
                      <PreviewDecorPicker
                        key={i}
                        onClose={() => setPicker(null)}
                        onPick={(item) => {
                          setOverrides((prev) => ({ ...prev, [i]: item }));
                          setPicker(null);
                        }}
                      />
                    )}
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-xs leading-relaxed text-neutral-500">
                Декоры меняются только для просмотра. Цвета, движение и вид
                фурнитуры приблизительные. На схеме показана исходная сборка.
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
