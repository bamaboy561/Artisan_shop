"use client";

import { useMemo, useRef, useState } from "react";
import type { Object3D } from "three";

import { guessDecorColor } from "../decor-color";
import { toBazisPartInfo, type BazisViewProject } from "../project-view";
import { decorPattern, PATTERN_COLORS } from "@/features/constructor/decor-texture";
import {
  FurnitureScene,
  type FurnitureSceneApi,
} from "@/features/constructor/furniture-scene";

export default function Studio({
  project,
  original,
  selected,
  hidden,
  onSelect,
  onUnavailable,
}: {
  project: BazisViewProject;
  original?: Object3D;
  selected: number | null;
  hidden?: number[];
  onSelect: (index: number | null) => void;
  onUnavailable: () => void;
}) {
  const api = useRef<FurnitureSceneApi | null>(null);
  const [error, setError] = useState(false);
  const tones = useMemo(() => project.materials.map((name, i) => {
    const pattern = decorPattern(name);
    const image = project.materialImages?.[i];
    return {
      name,
      pattern,
      color: guessDecorColor(name) ?? PATTERN_COLORS[pattern],
      imageUrls: image ? [image] : [],
    };
  }), [project]);

  // Номер в отфильтрованной сцене не равен номеру в спецификации.
  const boxes = useMemo(() => {
    if (original) return [];
    const removed = new Set(hidden);
    return project.panels.flatMap((panel, index) => removed.has(index) ? [] : [{
      ...panel.box,
      index,
      thickness: panel.thickness,
      tone: panel.material,
      info: toBazisPartInfo(panel, project.materials),
    }]);
  }, [original, project, hidden]);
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
          boxes={boxes}
          tones={tones}
          handleTone={null}
          handlePlacement="middle"
          backWall={false}
          className="h-[46svh] min-h-72 rounded-2xl text-[#2b241d] lg:h-[56vh]"
          onUnavailable={onUnavailable}
          focus={focus < 0 ? null : focus}
          highlight={boxes.map((box) => box.index === selected)}
          onScenePick={original ? undefined : ({ index }) =>
            onSelect(index === null ? null : boxes[index]?.index ?? null)
          }
          hint={original ? "Вращайте модель мышью или пальцем" :
            panel ? `${panel.name} · ${panel.length} × ${panel.width} × ${panel.thickness} мм` :
            "Нажмите на деталь, чтобы выделить её"}
        />
      ) : <p className="p-6">Все детали скрыты. Включите фасады.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-2 text-xs">
        <span className="text-[var(--muted)]">
          {original
            ? "Исходная геометрия. В расчёт входят только распознанные плиты."
            : "Макет из плит. Точные контуры и присадку смотрите на чертеже."}
        </span>
        <button type="button" disabled={!original && !boxes.length}
          className="rounded-full border px-3 py-2 font-semibold" onClick={save}>
          Сохранить JPG
        </button>
        {error ? <span role="alert">Не удалось сохранить снимок.</span> : null}
      </div>
    </>
  );
}
