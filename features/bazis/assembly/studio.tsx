"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Object3D } from "three";

import { guessDecorColor } from "../decor-color";
import { toViewerBoxes, type BazisViewProject } from "../project-view";
import {
  decorPattern,
  PATTERN_COLORS,
} from "@/features/constructor/decor-texture";
import {
  FurnitureScene,
  type FurnitureSceneApi,
} from "@/features/constructor/furniture-scene";

import { posedMatrix, type Motion } from "../preview-motion";

function useTravel(opened?: Set<number>) {
  const [travel, setTravel] = useState(
    () => new Map([...(opened ?? [])].map((id) => [id, 1])),
  );
  const latest = useRef(travel);
  useEffect(() => {
    if (!opened) return;
    const start = latest.current;
    const ids = new Set([...start.keys(), ...opened]);
    if (!ids.size) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const begin = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = reduced ? 1 : Math.max(0, Math.min(1, (now - begin) / 650));
      const eased = t * t * (3 - 2 * t);
      const next = new Map<number, number>();
      for (const id of ids) {
        const initial = start.get(id) ?? 0;
        const value = initial + ((opened.has(id) ? 1 : 0) - initial) * eased;
        if (value > 0) next.set(id, value);
      }
      latest.current = next;
      setTravel(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [opened]);
  return travel;
}

export default function Studio({
  project,
  original,
  presentation = false,
  colors,
  motions,
  opened,
  selected,
  hidden,
  onSelect,
  onUnavailable,
}: {
  project: BazisViewProject;
  presentation?: boolean;
  motions?: Map<number, Motion>;
  opened?: Set<number>;
  colors?: number[][];
  original?: Object3D;
  selected: number | null;
  hidden?: number[];
  onSelect: (index: number | null) => void;
  onUnavailable: () => void;
}) {
  const api = useRef<FurnitureSceneApi | null>(null);
  const [error, setError] = useState(false);
  const tones = useMemo(
    () =>
      project.materials.map((name, i) => {
        const pattern = decorPattern(name);
        const image = project.materialImages?.[i];
        return {
          name,
          pattern,
          color:
            colors?.[i] ?? guessDecorColor(name) ?? PATTERN_COLORS[pattern],
          imageUrls: image ? [image] : [],
        };
      }),
    [project, colors],
  );

  // Номер в отфильтрованной сцене не равен номеру в спецификации.
  const travel = useTravel(opened);
  const baseBoxes = useMemo(() => {
    if (original) return [];
    const removed = new Set(hidden);
    return toViewerBoxes(project).filter((box) => !removed.has(box.index));
  }, [original, project, hidden]);
  const boxes = useMemo(
    () =>
      !motions
        ? baseBoxes
        : baseBoxes.map((box) => {
            const motion = motions.get(box.index);
            if (!motion) return box;
            return {
              ...box,
              matrix: posedMatrix(
                box.matrix,
                motion,
                travel.get(motion.id) ?? 0,
              ),
              importedHinge:
                motion.kind === "door" &&
                (selected === null || selected === box.index)
                  ? motion
                  : undefined,
            };
          }),
    [baseBoxes, motions, travel, selected],
  );
  const panel = selected === null ? null : project.panels[selected];
  const focus = boxes.findIndex((box) => box.index === selected);

  const save = () => {
    try {
      const data = api.current?.snapshot({ labels: false });
      if (!data) throw new Error();
      const link = document.createElement("a");
      link.download = original ? "Artisan-original.jpg" : "Artisan-3D.jpg";
      link.href = data;
      link.click();
      setError(false);
    } catch {
      setError(true);
    }
  };

  return (
    <>
      {original || boxes.length ? (
        <FurnitureScene
          apiRef={api}
          original={original}
          inspection={!original}
          presentation={presentation}
          viewDirection={presentation ? [0.5, 0.21, 1] : undefined}
          framingKey={presentation ? "assembly" : undefined}
          showDimensions={
            presentation && !travel.size && !opened?.size ? [] : undefined
          }
          boxes={boxes}
          tones={tones}
          handleTone={null}
          handlePlacement="middle"
          backWall={false}
          className={
            presentation
              ? "h-[65svh] max-h-[900px] min-h-96 text-neutral-800 max-sm:h-[49svh]"
              : "h-[46svh] min-h-72 rounded-2xl text-[#2b241d] lg:h-[56vh]"
          }
          onUnavailable={onUnavailable}
          focus={focus < 0 ? null : focus}
          highlight={boxes.map((box) => box.index === selected)}
          onScenePick={
            original
              ? undefined
              : ({ index }) =>
                  onSelect(
                    index === null ? null : (boxes[index]?.index ?? null),
                  )
          }
          hint={
            original
              ? "Вращайте модель мышью или пальцем"
              : panel
                ? `${panel.name} · ${panel.length} × ${panel.width} × ${panel.thickness} мм`
                : "Нажмите на деталь, чтобы выделить её"
          }
        />
      ) : (
        <p className="p-6">Все детали скрыты. Включите фасады.</p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-2 text-xs">
        <span className="text-[var(--muted)]">
          {original
            ? "Исходная геометрия. В расчёт входят только распознанные плиты."
            : presentation
              ? "Вращайте модель мышью или пальцем. Колесо меняет масштаб."
              : "Макет из плит. Точные контуры и присадку смотрите на чертеже."}
        </span>
        <button
          type="button"
          disabled={!original && !boxes.length}
          className="rounded-full border px-3 py-2 font-semibold"
          onClick={save}
        >
          Сохранить JPG
        </button>
        {error ? <span role="alert">Не удалось сохранить снимок.</span> : null}
      </div>
    </>
  );
}
