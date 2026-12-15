"use client";

import { Download, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import { WebGLPathTracer } from "three-gpu-pathtracer";

import type { BazisViewProject } from "@/features/bazis/project-view";

import { buildRenderScene, loadDecorPhoto } from "./render-scene";

// Фото изделия «как в Corona»: трассировка лучей прямо в браузере. Первые
// кадры — быстрый предпросмотр, дальше картинка с каждым проходом чище:
// мягкие тени, свет отражается от стен и пола, блики на ламинате.
// Повернули камеру — счёт начинается заново.

const TARGET_SAMPLES = 400;

type Props = {
  project: BazisViewProject;
  hidden?: number[];
  title: string;
  colors?: number[][];
  onClose: () => void;
};

export function PhotoRender({
  project,
  hidden,
  title,
  onClose,
  colors,
}: Props) {
  const holderRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onCloseRef = useRef(onClose);
  const [samples, setSamples] = useState(0);
  const [status, setStatus] = useState<"loading" | "live" | "quick" | "failed">(
    "loading",
  );

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const holder = holderRef.current;
    const canvas = canvasRef.current;
    if (!holder || !canvas) return;

    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        preserveDrawingBuffer: true,
      });
    } catch {
      // Без WebGL сообщаем в следующем кадре, а не прямо в эффекте.
      const frame = requestAnimationFrame(() => setStatus("failed"));
      return () => cancelAnimationFrame(frame);
    }

    RectAreaLightUniformsLib.init();
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.9;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;
    // На телефоне считаем в меньшем разрешении: иначе слишком долго.
    const phone = window.matchMedia("(max-width: 700px)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, phone ? 1.25 : 2));

    const { width, height } = holder.getBoundingClientRect();
    renderer.setSize(width, height, false);

    let frame = 0;
    let stopped = false;
    let lastShown = -1;
    const cleanups: Array<() => void> = [];

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);

    // Фото декоров из каталога. Не загрузилось — остаётся текстура по
    // названию декора.
    const photos = new Map<number, THREE.Texture>();
    const loadPhotos = Promise.all(
      (project.materialImages ?? []).map(async (url, index) => {
        if (!url) return;
        try {
          const texture = await loadDecorPhoto(url);
          if (stopped) texture.dispose();
          else photos.set(index, texture);
        } catch {
          // Пропускаем: рисуем без фото.
        }
      }),
    );

    const start = () => {
      const built = buildRenderScene(
        project.panels,
        project.materials,
        width / Math.max(height, 1),
        new Set(hidden),
        photos,
        colors,
      );
      cleanups.push(() => built.dispose());

      const { scene, camera, target } = built;
      const gl = renderer.getContext();
      const info = colors && gl.getExtension("WEBGL_debug_renderer_info");
      const software =
        info &&
        /swiftshader|llvmpipe|software|microsoft basic render/i.test(
          String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)),
        );
      const quick =
        colors && (software || !gl.getExtension("EXT_color_buffer_float"));
      const tracer = quick ? null : new WebGLPathTracer(renderer);
      if (tracer) {
        cleanups.push(() => tracer.dispose());
        tracer.bounces = 6;
        tracer.filterGlossyFactor = 0.5;
        tracer.minSamples = 2;
        tracer.renderDelay = 0;
        tracer.fadeDuration = 400;
        tracer.dynamicLowRes = true;
        tracer.lowResScale = 0.4;
        tracer.tiles.set(phone ? 3 : 2, phone ? 3 : 2);
      } else {
        renderer.shadowMap.type = THREE.PCFShadowMap;
        scene.traverse((item) => {
          if (item instanceof THREE.DirectionalLight) {
            item.shadow.mapSize.set(2048, 2048);
            item.shadow.normalBias = 0.004;
            item.shadow.bias = -0.00012;
            item.shadow.radius = 2;
          }
        });
      }

      const controls = new OrbitControls(camera, canvas);
      cleanups.push(() => controls.dispose());
      controls.target.copy(target);
      controls.enableDamping = true;
      controls.maxPolarAngle = Math.PI / 2 - 0.05;
      controls.minDistance = 0.6;
      controls.maxDistance = camera.position.distanceTo(target) * 2.5;
      controls.update();
      let dirty = true;
      const changed = () => {
        dirty = true;
        tracer?.updateCamera();
      };
      controls.addEventListener("change", changed);

      const observer = new ResizeObserver(() => {
        const box = holder.getBoundingClientRect();
        renderer.setSize(box.width, box.height, false);
        camera.aspect = box.width / Math.max(box.height, 1);
        camera.updateProjectionMatrix();
        changed();
      });
      observer.observe(holder);
      cleanups.push(() => observer.disconnect());

      // Кухня — это сотня-другая брусков: дерево ускорения строится за доли
      // секунды и без отдельного потока.
      tracer?.setScene(scene, camera);
      setStatus(tracer ? "live" : "quick");
      const loop = () => {
        if (stopped) return;
        controls.update();
        try {
          if (tracer) {
            if (tracer.samples < TARGET_SAMPLES) tracer.renderSample();
          } else if (dirty) {
            renderer.render(scene, camera);
            dirty = false;
          }
        } catch {
          setStatus("failed");
          return;
        }
        const shown = tracer ? Math.floor(tracer.samples) : TARGET_SAMPLES;
        if (shown !== lastShown) {
          lastShown = shown;
          setSamples(shown);
        }
        frame = requestAnimationFrame(loop);
      };
      loop();
    };

    loadPhotos
      .then(() => new Promise((resolve) => requestAnimationFrame(resolve)))
      .then(() => {
        if (!stopped) start();
      })
      .catch((error) => {
        console.error("PhotoRender", error);
        if (!stopped) setStatus("failed");
      });

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
      cleanups.reverse().forEach((cleanup) => cleanup());
      photos.forEach((texture) => texture.dispose());
      renderer.dispose();
    };
  }, [project, hidden, colors]);

  const save = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = `${(colors ? title.replace(/\.b3d$/i, "") : title) || "izdelie"}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  };

  const quality = Math.min(100, Math.floor((samples / TARGET_SAMPLES) * 100));

  return (
    <div className="theme-walnut fixed inset-0 z-[100] flex flex-col bg-[#0f0d0b] text-[var(--foreground)]">
      <div className="flex items-center gap-3 px-4 py-3 sm:px-6">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold">Фото изделия</p>
          <p className="text-[12.5px] text-[var(--muted)] tabular-nums">
            {status === "loading"
              ? "Готовим сцену…"
              : status === "quick"
                ? "Быстрый рендер без трассировки лучей"
                : status === "failed"
                  ? "Этот браузер не умеет считать свет. Откройте на компьютере."
                  : quality < 100
                    ? `Свет считается: ${quality}% · крутите пальцем, чтобы выбрать вид`
                    : "Готово. Можно сохранить фото"}
          </p>
        </div>
        <button
          type="button"
          aria-label="Сохранить фото"
          onClick={save}
          disabled={
            status !== "quick" &&
            (status !== "live" || (!!colors && samples < 1))
          }
          className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--accent)] px-4 text-[13.5px] font-bold text-[var(--accent-ink)] disabled:opacity-40"
        >
          <Download className="size-4" />
          <span className="hidden sm:inline">Сохранить фото</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть"
          className="inline-flex size-10 items-center justify-center rounded-full border border-[color:var(--line-strong)]"
        >
          <X className="size-5" />
        </button>
      </div>
      <div
        ref={holderRef}
        className="relative mx-2 mb-2 flex-1 overflow-hidden rounded-2xl sm:mx-4 sm:mb-4"
      >
        <canvas ref={canvasRef} className="block size-full touch-none" />
        {status === "live" && quality < 100 ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-black/20">
            <div
              className="h-full bg-[var(--accent)] transition-[width]"
              style={{ width: `${quality}%` }}
            />
          </div>
        ) : null}
        {status === "loading" ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <Loader2 className="size-7 animate-spin text-[var(--accent)]" />
          </div>
        ) : null}
      </div>
    </div>
  );
}
