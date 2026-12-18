import { loadSwatches } from "./room-light";
import { createEngine } from "./room-pbr";
import { walking } from "./room-walk";
import { useEffect, useState, useRef, useMemo } from "react";
import { type Room } from "./room-layout";
import { calculate } from "./room-cabinet";
import { overview, world, render, type Camera } from "./room-world";
export function Scene({
  room,
  id,
  select,
}: {
  room: Room;
  id: string;
  select: (id: string) => void;
}) {
  const [evening, light] = useState(false),
    [position, set] = useState(() => overview(room)),
    [opened, open] = useState<Record<string, number>>({}),
    [cut, toggle] = useState(true);
  const ref = useRef<HTMLCanvasElement>(null),
    pick = useRef<(x: number, y: number) => string | undefined>(
      () => undefined,
    );
  const drag = useRef<{ x: number; y: number; cam: Camera } | null>(null);
  const solids = useMemo(() => world(room, opened), [room, opened]);
  const i = room.items.find((v) => v.id === id);
  const path = useMemo(() => walking(room, solids), [room, solids]);
  const blocked = !position.radius && !path.clear(position.x, position.z);
  const cam = blocked ? overview(room) : position;
  const walk = !cam.radius;
  const move = useMemo(
    () => (v: Camera, x: number, z: number) =>
      path.step(
        blocked ? overview(room) : v,
        x * Math.cos(v.yaw) - z * Math.sin(v.yaw),
        -x * Math.sin(v.yaw) - z * Math.cos(v.yaw),
      ),
    [blocked, room, path],
  );
  const entry = useMemo(() => path.start(overview(room)), [room, path]);
  const badge = useRef<HTMLSpanElement>(null);
  const modal = useRef<HTMLDialogElement>(null),
    output = useRef<HTMLCanvasElement>(null),
    stopPhoto = useRef<(() => void) | null>(null);
  const [message, progress] = useState(""),
    [resolution, quality] = useState(480);
  function startPhoto() {
    const out = output.current!,
      e = engine.current;
    modal.current?.showModal();
    if (!e) {
      progress("Для фоторендера нужен WebGL 2");
      return;
    }
    stopPhoto.current?.();
    progress("Подготовка сцены…");
    out.width = resolution;
    out.height = Math.round(
      (resolution * ref.current!.height) / ref.current!.width,
    );
    out.getContext("2d")?.drawImage(ref.current!, 0, 0, out.width, out.height);
    try {
      stopPhoto.current = e.photo(out, progress, resolution);
    } catch {
      progress("Трассировка недоступна. Показан быстрый вид.");
    }
  }
  const engine = useRef<ReturnType<typeof createEngine> | null>(null);
  useEffect(
    () => () => {
      stopPhoto.current?.();
      engine.current?.dispose();
      engine.current = null;
    },
    [],
  );
  useEffect(() => {
    const canvas = ref.current!;
    let alive = true;
    const draw = () => {
      if (!canvas.clientWidth) return;
      if (canvas.dataset.engine !== "CPU") {
        try {
          engine.current ??= createEngine(canvas);
          pick.current = engine.current.draw(
            room,
            solids,
            cam,
            id,
            cut,
            evening,
          );
          canvas.dataset.engine = "PBR";
          canvas.title = "WebGL · PBR";
          if (badge.current) badge.current.innerText = "WebGL · PBR";
          return;
        } catch (e) {
          console.warn(e);
          engine.current?.dispose();
          engine.current = null;
          canvas.dataset.engine = "CPU";
          canvas.title = "Без WebGL · упрощённый вид";
        }
      }
      if (badge.current) badge.current.innerText = "Без WebGL · упрощённый вид";
      pick.current = render(canvas, room, solids, cam, id, cut, evening);
    };
    let lastW = canvas.clientWidth,
      lastH = canvas.clientHeight;
    const observer = new ResizeObserver(() => {
      if (canvas.clientWidth !== lastW || canvas.clientHeight !== lastH) {
        lastW = canvas.clientWidth;
        lastH = canvas.clientHeight;
        draw();
      }
    });
    observer.observe(canvas);
    draw();
    if (canvas.dataset.engine === "CPU")
      void loadSwatches().then(() => {
        if (alive) draw();
      });
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [room, solids, cam, id, cut, evening]);
  useEffect(() => {
    const el = ref.current!;
    function wheel(e: WheelEvent) {
      e.preventDefault();
      set((v) =>
        v.radius
          ? {
              ...v,
              radius: Math.max(
                400,
                Math.min(100000, v.radius * Math.exp(e.deltaY * 0.001)),
              ),
            }
          : move(v, 0, -e.deltaY * 2),
      );
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [move]);
  const go = (x: number, z: number) => set((v) => move(v, x * 220, z * 220));
  function focus() {
    if (!i) return;
    const y = calculate(i).spec.height / 2 + (i.name === "Навесной" ? 1450 : 0);
    set({
      x: i.x,
      z: i.y,
      y,
      yaw: (-i.angle * Math.PI) / 180,
      pitch: 0.13,
      radius:
        Math.max(
          1900,
          i.width * 1.45,
          y * 3 * (i.name === "Навесной" ? 0.4 : 1),
        ) +
        i.depth / 2,
    });
  }
  return (
    <div
      className="whole"
      tabIndex={0}
      onKeyDown={(e) => {
        const keys: Record<string, number[]> = {
          KeyW: [0, 1],
          ArrowUp: [0, 1],
          KeyS: [0, -1],
          ArrowDown: [0, -1],
          KeyA: [-1, 0],
          ArrowLeft: [-1, 0],
          KeyD: [1, 0],
          ArrowRight: [1, 0],
        };
        const p = keys[e.code];
        if (p) {
          e.preventDefault();
          go(p[0], p[1]);
        }
      }}
    >
      {blocked && <small>Место камеры занято. Выберите прогулку заново.</small>}
      <div className="tools3">
        <button className="primary" onClick={startPhoto}>
          Фоторендер
        </button>
        <dialog
          className="photoModal"
          ref={modal}
          onClose={() => stopPhoto.current?.()}
        >
          <div className="tools3">
            <strong>Трассировка лучей</strong> {message}
            <button onClick={() => modal.current?.close()}>Закрыть ×</button>
          </div>
          <canvas ref={output} />
          <div className="tools3">
            <select
              aria-label="Ширина рендера"
              value={resolution}
              onChange={(e) => quality(+e.target.value)}
            >
              {[480, 960, 1920].map((n) => (
                <option key={n} value={n}>
                  {n} px
                </option>
              ))}
            </select>
            <button onClick={startPhoto}>Перезапустить</button>
            <button
              onClick={() => {
                stopPhoto.current?.();
                progress("Остановлено");
              }}
            >
              Стоп
            </button>
            <button
              onClick={() => {
                const a = document.createElement("a");
                a.href = output.current!.toDataURL();
                a.download = "Artisan.png";
                a.click();
              }}
            >
              Скачать PNG
            </button>
          </div>
        </dialog>
        <button title="Переключить освещение" onClick={() => light(!evening)}>
          {evening ? "Вечер" : "День"}
        </button>
        <button onClick={() => set(overview(room))}>Вся комната</button>
        <button
          aria-pressed={walk}
          disabled={!!entry.radius}
          title={
            entry.radius ? "Недостаточно места для прогулки" : "Войти в комнату"
          }
          onClick={() => set(entry)}
        >
          Прогулка
        </button>
        {i && <button onClick={focus}>К шкафу</button>}
        {!walk && (
          <button onClick={() => toggle(!cut)}>
            {cut ? "Все стены" : "Срез стен"}
          </button>
        )}
      </div>
      <canvas
        ref={ref}
        aria-label="Комната в 3D"
        onPointerDown={(e) => {
          e.currentTarget.parentElement?.focus({ preventScroll: true });
          if (e.isTrusted) e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, cam };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) {
            e.currentTarget.style.cursor = pick.current(
              e.clientX - e.currentTarget.getBoundingClientRect().left,
              e.clientY - e.currentTarget.getBoundingClientRect().top,
            )
              ? "pointer"
              : "grab";
            return;
          }
          const dx = e.clientX - d.x,
            dy = e.clientY - d.y;
          if (Math.hypot(dx, dy) > 3)
            set({
              ...cam,
              yaw: d.cam.yaw - dx * 0.007,
              pitch: Math.max(
                walk ? -1 : 0.02,
                Math.min(1.52, d.cam.pitch + dy * (walk ? -0.006 : 0.006)),
              ),
            });
        }}
        onPointerCancel={() => (drag.current = null)}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) {
            const key = pick.current(
              e.clientX - e.currentTarget.getBoundingClientRect().left,
              e.clientY - e.currentTarget.getBoundingClientRect().top,
            );
            if (key) select(key);
          }
        }}
      />
      <div className="tools3">
        {[
          [-1, 0, "←"],
          [0, 1, "↑"],
          [0, -1, "↓"],
          [1, 0, "→"],
        ].map(([x, z, t]) => (
          <button key={t} onClick={() => go(+x, +z)}>
            {t}
          </button>
        ))}
        {i && (
          <button
            onClick={() => open({ ...opened, [id]: opened[id] ? 0 : 0.9 })}
          >
            {opened[id] ? "Закрыть" : "Открыть"} · {i.name}
          </button>
        )}
      </div>
      <div className="legend">
        <span ref={badge} /> · Щелчок — выбор шкафа · Мышь — обзор · Колесо —{" "}
        {walk ? "шаг" : "масштаб"} · WASD — движение
      </div>
    </div>
  );
}
