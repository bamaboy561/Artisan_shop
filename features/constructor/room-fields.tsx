"use client";

import { Plus, Trash2 } from "lucide-react";

import { Field, inputClass } from "@/features/services/number-field";
import {
  obstacleDefaults,
  SITE_OBSTACLES,
  type SiteNote,
  type SiteObstacle,
  type SiteObstacleKind,
  type SiteRoom,
} from "@/features/services/site-measure";
import { cn } from "@/lib/utils";

import { More, secondaryButton } from "./constructor-shell";

const OBSTACLE_KINDS = Object.keys(SITE_OBSTACLES) as SiteObstacleKind[];

// Замер: потолок и плинтус, у кухни ещё то, что есть на стенах. 0 — не
// знаю: тогда вопрос уходит в список «Уточните на замере».
export function RoomFields({
  room,
  onChange,
  walls,
}: {
  room: SiteRoom | undefined;
  onChange: (room: SiteRoom) => void;
  // Подписи стен кухни; у шкафа стен нет.
  walls?: string[];
}) {
  const current = room ?? {};
  const set = (patch: Partial<SiteRoom>) => onChange({ ...current, ...patch });
  const obstacles = current.obstacles ?? [];
  const setObstacle = (index: number, patch: Partial<SiteObstacle>) =>
    set({
      obstacles: obstacles.map((item, at) =>
        at === index ? { ...item, ...patch } : item,
      ),
    });
  const filled =
    (current.ceiling ? 1 : 0) +
    (current.front ? 1 : 0) +
    (current.skirting ? 1 : 0) +
    obstacles.length;

  return (
    <More
      title={filled > 0 ? `Замер помещения · ${filled}` : "Замер помещения"}
    >
      <p className="text-[12px] leading-5 text-[var(--muted)]">
        Впишите, что знаете, — подскажем, что не встанет. 0 — не знаю, спросим
        на замере.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Field
          label="Потолок, мм"
          value={current.ceiling ?? 0}
          onChange={(ceiling) =>
            set({ ceiling: ceiling > 0 ? ceiling : undefined })
          }
        />
        <Field
          label="Свободно перед, мм"
          value={current.front ?? 0}
          onChange={(front) => set({ front: front > 0 ? front : undefined })}
        />
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
        {(["left", "right"] as const).map((side) => (
          <label key={side} className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={Boolean(current.walls?.[side])}
              onChange={(event) =>
                set({
                  walls: { ...current.walls, [side]: event.target.checked },
                })
              }
              className="size-4 accent-[var(--accent)]"
            />
            Стена вплотную {side === "left" ? "слева" : "справа"}
          </label>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field
          label="Плинтус: высота, мм"
          value={current.skirting?.height ?? 0}
          onChange={(height) =>
            set({
              skirting:
                height > 0
                  ? { height, thickness: current.skirting?.thickness ?? 15 }
                  : undefined,
            })
          }
        />
        <Field
          label="Плинтус: толщина, мм"
          value={current.skirting?.thickness ?? 0}
          onChange={(thickness) =>
            set({
              skirting:
                thickness > 0
                  ? { height: current.skirting?.height ?? 60, thickness }
                  : undefined,
            })
          }
        />
      </div>
      {walls ? (
        <div className="grid gap-2">
          <p className="text-[13px] font-medium">На стенах</p>
          {obstacles.map((item, index) => (
            <div
              key={index}
              className="grid gap-2 rounded-xl border border-[color:var(--line)] p-2.5"
            >
              <div className="flex gap-2">
                <select
                  aria-label="Что на стене"
                  value={item.kind}
                  onChange={(event) => {
                    const kind = event.target.value as SiteObstacleKind;
                    setObstacle(index, {
                      ...obstacleDefaults(kind, item.wall),
                      from: item.from,
                    });
                  }}
                  className={cn(inputClass, "flex-1")}
                >
                  {OBSTACLE_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {SITE_OBSTACLES[kind].label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-label="Убрать"
                  onClick={() =>
                    set({
                      obstacles: obstacles.filter((_, at) => at !== index),
                    })
                  }
                  className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-[color:var(--line)] text-[var(--muted)] hover:text-red-700"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
              {walls.length > 1 ? (
                <select
                  aria-label="Стена"
                  value={item.wall}
                  onChange={(event) =>
                    setObstacle(index, { wall: Number(event.target.value) })
                  }
                  className={inputClass}
                >
                  {walls.map((label, wall) => (
                    <option key={wall} value={wall}>
                      {label}
                    </option>
                  ))}
                </select>
              ) : null}
              <div className="grid grid-cols-2 gap-2">
                <Field
                  label={item.wall === 0 ? "От левого края, мм" : "От угла, мм"}
                  value={item.from}
                  onChange={(from) => setObstacle(index, { from })}
                />
                <Field
                  label="Ширина, мм"
                  value={item.width}
                  onChange={(width) => setObstacle(index, { width })}
                />
                <Field
                  label="Низ от пола, мм"
                  value={item.bottom}
                  onChange={(bottom) => setObstacle(index, { bottom })}
                />
                <Field
                  label="Высота, мм"
                  value={item.height}
                  onChange={(height) => setObstacle(index, { height })}
                />
                {item.kind !== "socket" && item.kind !== "window" ? (
                  <Field
                    label="Выступ от стены, мм"
                    value={item.depth}
                    onChange={(depth) => setObstacle(index, { depth })}
                  />
                ) : null}
              </div>
            </div>
          ))}
          {obstacles.length < 20 ? (
            <button
              type="button"
              onClick={() =>
                set({ obstacles: [...obstacles, obstacleDefaults("pipe")] })
              }
              className={secondaryButton}
            >
              <Plus className="size-4" />
              Трубы, розетка, окно…
            </button>
          ) : null}
        </div>
      ) : null}
    </More>
  );
}

// Подсказки замера: красным — не встанет, жёлтым — проверить.
export function SiteNotes({ notes }: { notes: SiteNote[] }) {
  if (notes.length === 0) return null;
  return (
    <ul className="grid gap-1.5">
      {notes.map((note) => (
        <li
          key={note.text}
          className={cn(
            "rounded-xl border p-2.5 text-[13px] leading-5",
            note.level === "error"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-amber-200 bg-amber-50 text-amber-900",
          )}
        >
          {note.text}
        </li>
      ))}
    </ul>
  );
}

// «Уточните на замере»: вопросы, на которые конструктор не знает ответа.
export function SiteQuestions({ questions }: { questions: string[] }) {
  if (questions.length === 0) return null;
  return (
    <More title={`Уточните на замере · ${questions.length}`}>
      <ol className="grid list-decimal gap-1 pl-5 text-[13px] leading-5">
        {questions.map((question) => (
          <li key={question}>{question}</li>
        ))}
      </ol>
    </More>
  );
}
