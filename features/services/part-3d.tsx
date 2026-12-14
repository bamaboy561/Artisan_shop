"use client";

// Деталь с присадкой в 3D: плита в цвете декора, кромка, отверстия в
// пласти и в торцах, пазы и прорези. Крутится пальцем или мышью; «Насквозь»
// делает плиту прозрачной, и видно, на какую глубину идёт каждое отверстие.
//
// Координаты как у присадки: x — вдоль длины, y — вдоль ширины, начало в
// левом нижнем углу, вид на пласть A. В сцене пласть A смотрит на зрителя
// (+z), пласть B — назад, 1 мм = 0,001.

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import { cn } from "@/lib/utils";
import type { PartHole, PartSide } from "./drilling-hardware";
import {
  grooveRect,
  roundedContour,
  slotRect,
  validGrooves,
  validSlots,
  type PartMilling,
} from "./part-milling";

const MM = 0.001;
const BACKGROUND = 0xf3f0ea;
// Срез ДСП без кромки — светлая стружка.
const RAW_EDGE = 0xd8c3a0;
const HOLE_DARK = 0x2a231d;
const FACE_HOLE = 0xc4532b;
const BACK_HOLE = 0x7a4fb3;
const EDGE_HOLE = 0x2f6fb0;
const PICKED = 0xf0a020;

export type Part3DProps = {
  length: number;
  width: number;
  thickness: number;
  holes: PartHole[];
  milling?: PartMilling;
  edgedSides?: PartSide[];
  /** Цвет декора, его тёмный оттенок и сила рисунка (0 — гладкий). */
  decor: { base: string; edge: string; grain: number };
  className?: string;
};

type HoleInfo = { text: string };

function holeText(hole: PartHole, thickness: number) {
  const size = `Ø${String(hole.diameter).replace(".", ",")}`;
  if (hole.kind === "edge") {
    return `${size} × ${String(hole.depth).replace(".", ",")} мм в торец`;
  }
  const through = hole.depth >= thickness - 0.05;
  return through
    ? `${size} насквозь`
    : `${size} × ${String(hole.depth).replace(".", ",")} мм в пласть ${hole.back ? "B" : "A"}`;
}

// Рисунок дерева вдоль длины детали: тонкие волокна чуть темнее и светлее
// основы. Гладкие декоры (белый, серый) — без рисунка.
function grainTexture(base: string, grain: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillStyle = base;
  context.fillRect(0, 0, canvas.width, canvas.height);
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const strength = Math.min(1, grain);
  // Широкие мягкие полосы — годовые кольца, поверх тонкие волокна.
  for (let band = 0; band < 9; band += 1) {
    const y = random() * canvas.height;
    const height = 10 + random() * 26;
    const gradient = context.createLinearGradient(0, y - height, 0, y + height);
    const alpha = (0.05 + random() * 0.06) * strength;
    gradient.addColorStop(0, "rgba(90,55,25,0)");
    gradient.addColorStop(0.5, `rgba(90,55,25,${alpha})`);
    gradient.addColorStop(1, "rgba(90,55,25,0)");
    context.fillStyle = gradient;
    context.fillRect(0, y - height, canvas.width, height * 2);
  }
  for (let line = 0; line < 70; line += 1) {
    const y = random() * canvas.height;
    const dark = random() > 0.3;
    context.strokeStyle = dark
      ? `rgba(70,40,15,${0.03 + random() * 0.08 * strength})`
      : `rgba(255,245,225,${0.03 + random() * 0.05 * strength})`;
    context.lineWidth = 0.5 + random() * 1.6;
    context.beginPath();
    context.moveTo(0, y);
    const waves = 3 + Math.floor(random() * 4);
    for (let step = 1; step <= waves; step += 1) {
      const x = (canvas.width * step) / waves;
      context.quadraticCurveTo(
        x - canvas.width / waves / 2,
        y + (random() - 0.5) * 10,
        x,
        y + (random() - 0.5) * 6,
      );
    }
    context.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function outlineShape(
  length: number,
  width: number,
  milling: PartMilling | undefined,
) {
  const shape = new THREE.Shape();
  const elements = roundedContour(length, width, milling);
  if (elements.length === 0) {
    shape.moveTo(0, 0);
    shape.lineTo(length, 0);
    shape.lineTo(length, width);
    shape.lineTo(0, width);
    shape.closePath();
    return shape;
  }
  const first = elements[0];
  if (first.type === 3) return shape;
  shape.moveTo(first.x1, first.y1);
  for (const element of elements) {
    if (element.type === 1) {
      shape.lineTo(element.x2, element.y2);
    } else if (element.type === 2) {
      const radius = Math.hypot(
        element.x1 - element.cx,
        element.y1 - element.cy,
      );
      const start = Math.atan2(
        element.y1 - element.cy,
        element.x1 - element.cx,
      );
      const end = Math.atan2(element.y2 - element.cy, element.x2 - element.cx);
      shape.absarc(
        element.cx,
        element.cy,
        radius,
        start,
        end,
        element.flag !== 1,
      );
    }
  }
  shape.closePath();
  return shape;
}

function slotPath(x: number, y: number, w: number, h: number) {
  // Прорезь со скруглёнными концами, обход по часовой — это дырка.
  const path = new THREE.Path();
  const r = Math.min(w, h) / 2;
  if (w >= h) {
    path.moveTo(x + r, y);
    path.absarc(x + r, y + r, r, -Math.PI / 2, Math.PI / 2, true);
    path.lineTo(x + w - r, y + h);
    path.absarc(x + w - r, y + r, r, Math.PI / 2, -Math.PI / 2, true);
  } else {
    path.moveTo(x, y + r);
    path.absarc(x + r, y + r, r, Math.PI, 0, false);
    path.lineTo(x + w, y + h - r);
    path.absarc(x + r, y + h - r, r, 0, Math.PI, false);
  }
  path.closePath();
  return path;
}

export function Part3D({
  length,
  width,
  thickness,
  holes,
  milling,
  edgedSides,
  decor,
  className,
}: Part3DProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [xray, setXray] = useState(false);
  const [picked, setPicked] = useState<HoleInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const stateRef = useRef<{
    setXray: (on: boolean) => void;
  } | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !(length > 0 && width > 0)) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFailed(true);
      return;
    }
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2),
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.touchAction = "none";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BACKGROUND);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = environment;
    scene.environmentIntensity = 0.6;
    pmrem.dispose();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd8cfc2, 0.5));
    const t = thickness > 0 ? thickness : 16;
    const size = Math.max(length, width) * MM;
    // Свет слева сверху: тень ложится вправо-вниз, торцы видны.
    const sun = new THREE.DirectionalLight(0xfff6ea, 1.9);
    sun.position.set(-0.6 * size, 1.6 * size, 0.9 * size);
    sun.castShadow = true;
    sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    const reach = size * 1.2;
    sun.shadow.camera.left = -reach;
    sun.shadow.camera.right = reach;
    sun.shadow.camera.top = reach;
    sun.shadow.camera.bottom = -reach;
    sun.shadow.camera.near = size * 0.1;
    sun.shadow.camera.far = size * 5;
    sun.shadow.radius = 5;
    sun.shadow.bias = -0.0005;
    scene.add(sun);
    // Стол под деталью: только тень.
    const table = new THREE.Mesh(
      new THREE.PlaneGeometry(size * 6, size * 6),
      new THREE.ShadowMaterial({ opacity: 0.16 }),
    );
    table.rotation.x = -Math.PI / 2;
    table.position.y = (-t / 2) * MM - 0.0005;
    table.receiveShadow = true;
    scene.add(table);

    // Деталь лежит на столе пластью A вверх: длина — вправо, ширина — от
    // зрителя (низ чертежа ближе), толщина — вверх.
    const holder = new THREE.Group();
    holder.rotation.x = -Math.PI / 2;
    scene.add(holder);
    const part = new THREE.Group();
    part.position.set((-length / 2) * MM, (-width / 2) * MM, (-t / 2) * MM);
    part.scale.setScalar(MM);
    holder.add(part);
    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(item: T) => {
      disposables.push(item);
      return item;
    };

    // Плита: контур с вырезами и прорезями насквозь.
    const shape = outlineShape(length, width, milling);
    const slots = validSlots(milling, length, width);
    for (const slot of slots) {
      if (slot.depth > 0 && slot.depth < t - 0.05) continue;
      const rect = slotRect(slot);
      shape.holes.push(slotPath(rect.x, rect.y, rect.w, rect.h));
    }
    const boardGeometry = track(
      new THREE.ExtrudeGeometry(shape, {
        depth: t,
        bevelEnabled: false,
        curveSegments: 24,
      }),
    );
    const grain =
      decor.grain >= 0.5 ? grainTexture(decor.base, decor.grain) : null;
    if (grain) {
      track(grain);
      // Текстура в мм: один повтор на 1200 мм длины.
      grain.repeat.set(1 / 1400, 1 / 520);
    }
    const faceMaterial = track(
      new THREE.MeshStandardMaterial({
        color: grain ? 0xffffff : new THREE.Color(decor.base),
        map: grain,
        roughness: 0.62,
        metalness: 0,
        transparent: true,
        opacity: 1,
      }),
    );
    const sideMaterial = track(
      new THREE.MeshStandardMaterial({
        color: RAW_EDGE,
        roughness: 0.9,
        transparent: true,
        opacity: 1,
      }),
    );
    const board = new THREE.Mesh(boardGeometry, [faceMaterial, sideMaterial]);
    board.castShadow = true;
    part.add(board);
    const outline = new THREE.LineSegments(
      track(new THREE.EdgesGeometry(boardGeometry, 30)),
      track(
        new THREE.LineBasicMaterial({
          color: 0x3b332a,
          transparent: true,
          opacity: 0.35,
        }),
      ),
    );
    part.add(outline);

    // Кромка: полоса цвета декора по краю с кромкой (без неё торец — срез
    // ДСП).
    const bandMaterial = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(decor.base).multiplyScalar(0.92),
        roughness: 0.45,
        transparent: true,
        opacity: 1,
      }),
    );
    const band = 0.8;
    for (const side of edgedSides ?? []) {
      const along = side === "top" || side === "bottom";
      const geometry = track(
        new THREE.BoxGeometry(
          along ? length : band,
          along ? band : width,
          t + 0.02,
        ),
      );
      const mesh = new THREE.Mesh(geometry, bandMaterial);
      mesh.position.set(
        side === "left"
          ? -band / 2 + 0.3
          : side === "right"
            ? length + band / 2 - 0.3
            : length / 2,
        side === "bottom"
          ? -band / 2 + 0.3
          : side === "top"
            ? width + band / 2 - 0.3
            : width / 2,
        t / 2,
      );
      part.add(mesh);
    }

    // Пазы и неглубокие прорези: тёмная полоса на пласти A и коробка
    // глубины, которая видна «насквозь».
    const grooveMaterial = track(
      new THREE.MeshBasicMaterial({
        color: 0x4a3f35,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    const depthMaterial = (color: number) =>
      track(
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.5,
          transparent: true,
          opacity: 0.9,
        }),
      );
    const xrayOnly: THREE.Object3D[] = [];
    const solidOnly: THREE.Object3D[] = [];
    const millRects = [
      ...validGrooves(milling).map((groove) => {
        const rect = grooveRect(groove, length, width);
        return { ...rect, depth: Math.min(groove.depth, t - 2) };
      }),
      ...slots
        .filter((slot) => slot.depth > 0 && slot.depth < t - 0.05)
        .map((slot) => ({ ...slotRect(slot), depth: slot.depth })),
    ];
    for (const rect of millRects) {
      const top = new THREE.Mesh(
        track(new THREE.PlaneGeometry(rect.w, rect.h)),
        grooveMaterial,
      );
      top.position.set(rect.x + rect.w / 2, rect.y + rect.h / 2, t + 0.02);
      part.add(top);
      solidOnly.push(top);
      const box = new THREE.Mesh(
        track(new THREE.BoxGeometry(rect.w, rect.h, rect.depth)),
        depthMaterial(HOLE_DARK),
      );
      box.position.set(
        rect.x + rect.w / 2,
        rect.y + rect.h / 2,
        t - rect.depth / 2,
      );
      part.add(box);
      xrayOnly.push(box);
    }

    // Отверстия: тёмный кружок на поверхности; «насквозь» — цветной
    // цилиндр на всю глубину.
    const pickable: THREE.Mesh[] = [];
    const darkMaterial = track(
      new THREE.MeshBasicMaterial({
        color: HOLE_DARK,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    const rimMaterial = (color: number) =>
      track(
        new THREE.MeshBasicMaterial({
          color,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
      );
    const faceRim = rimMaterial(FACE_HOLE);
    const backRim = rimMaterial(BACK_HOLE);
    const edgeRim = rimMaterial(EDGE_HOLE);
    const faceDepth = depthMaterial(FACE_HOLE);
    const backDepth = depthMaterial(BACK_HOLE);
    const edgeDepth = depthMaterial(EDGE_HOLE);
    const circle = (radius: number) =>
      track(new THREE.CircleGeometry(radius, radius > 6 ? 40 : 24));
    const ring = (radius: number) =>
      track(
        new THREE.RingGeometry(
          radius,
          radius + Math.max(0.8, radius * 0.12),
          40,
        ),
      );

    for (const hole of holes) {
      const r = hole.diameter / 2;
      const info: HoleInfo = { text: holeText(hole, t) };
      const group = new THREE.Group();
      if (hole.kind === "face") {
        const through = hole.depth >= t - 0.05;
        const fromBack = Boolean(hole.back);
        const depth = Math.min(hole.depth, t);
        // Кружки на той пласти, откуда сверлят (и на обеих, если насквозь).
        const faces = through ? [true, false] : [!fromBack];
        for (const front of faces) {
          const z = front ? t + 0.02 : -0.02;
          const disc = new THREE.Mesh(circle(r), darkMaterial);
          disc.position.set(hole.x, hole.y, z);
          if (!front) disc.rotation.y = Math.PI;
          const rim = new THREE.Mesh(ring(r), fromBack ? backRim : faceRim);
          rim.position.copy(disc.position);
          rim.rotation.copy(disc.rotation);
          group.add(disc, rim);
          pickable.push(disc);
          disc.userData.info = info;
          solidOnly.push(disc);
        }
        const cylinder = new THREE.Mesh(
          track(new THREE.CylinderGeometry(r, r, depth, 28)),
          fromBack ? backDepth : faceDepth,
        );
        cylinder.rotation.x = Math.PI / 2;
        cylinder.position.set(
          hole.x,
          hole.y,
          fromBack ? depth / 2 : t - depth / 2,
        );
        cylinder.userData.info = info;
        pickable.push(cylinder);
        xrayOnly.push(cylinder);
        group.add(cylinder);
      } else {
        // z отверстия — от пласти A, а в сцене пласть A на высоте t.
        const z = t - (hole.z ?? t / 2);
        const along = hole.side === "top" || hole.side === "bottom";
        const x = along ? hole.position : hole.side === "left" ? 0 : length;
        const y = along ? (hole.side === "bottom" ? 0 : width) : hole.position;
        // Направление внутрь детали.
        const inward = {
          top: [0, -1],
          bottom: [0, 1],
          left: [1, 0],
          right: [-1, 0],
        }[hole.side];
        const disc = new THREE.Mesh(circle(r), darkMaterial);
        const rim = new THREE.Mesh(ring(r), edgeRim);
        const offset = 0.03;
        disc.position.set(x - inward[0] * offset, y - inward[1] * offset, z);
        // Кружок смотрит наружу от торца.
        disc.lookAt(
          new THREE.Vector3(x - inward[0] * 10, y - inward[1] * 10, z),
        );
        rim.position.copy(disc.position);
        rim.quaternion.copy(disc.quaternion);
        disc.userData.info = info;
        pickable.push(disc);
        solidOnly.push(disc);
        const cylinder = new THREE.Mesh(
          track(new THREE.CylinderGeometry(r, r, hole.depth, 28)),
          edgeDepth,
        );
        // Цилиндр по умолчанию вдоль y.
        if (!along) cylinder.rotation.z = Math.PI / 2;
        cylinder.position.set(
          x + (inward[0] * hole.depth) / 2,
          y + (inward[1] * hole.depth) / 2,
          z,
        );
        cylinder.userData.info = info;
        pickable.push(cylinder);
        xrayOnly.push(cylinder);
        group.add(disc, rim, cylinder);
      }
      part.add(group);
    }

    const applyXray = (on: boolean) => {
      for (const material of [faceMaterial, sideMaterial, bandMaterial]) {
        material.opacity = on ? 0.22 : 1;
        material.depthWrite = !on;
        material.needsUpdate = true;
      }
      for (const item of xrayOnly) item.visible = on;
      for (const item of solidOnly) item.visible = !on;
    };
    applyXray(false);

    // Камера: деталь целиком, взгляд спереди-сверху-справа, чтобы были
    // видны пласть A и два торца.
    const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 50);
    const radius = (Math.hypot(length, width, t) / 2) * MM * 0.92;
    const fit = () => {
      const rect = host.getBoundingClientRect();
      const aspect = rect.width / Math.max(1, rect.height);
      camera.aspect = aspect;
      const vertical = (camera.fov * Math.PI) / 180;
      const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * aspect);
      const distance =
        (radius / Math.sin(Math.min(vertical, horizontal) / 2)) * 1.05;
      return distance;
    };
    const direction = new THREE.Vector3(0.45, 0.7, 0.85).normalize();
    const placeCamera = () => {
      camera.position.copy(direction.clone().multiplyScalar(fit()));
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
    };

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.1;
    controls.minDistance = radius * 0.15;
    camera.near = radius * 0.02;
    controls.maxDistance = radius * 8;
    controls.enablePan = false;

    const resize = () => {
      const rect = host.getBoundingClientRect();
      renderer.setSize(rect.width, rect.height, false);
      camera.aspect = rect.width / Math.max(1, rect.height);
      camera.updateProjectionMatrix();
    };
    resize();
    placeCamera();
    const observer = new ResizeObserver(() => {
      resize();
    });
    observer.observe(host);

    // Нажатие на отверстие — его размер под макетом.
    const raycaster = new THREE.Raycaster();
    let down: { x: number; y: number } | null = null;
    let highlighted: THREE.Mesh | null = null;
    let highlightedMaterial: THREE.Material | THREE.Material[] | null = null;
    const pickMaterial = track(new THREE.MeshBasicMaterial({ color: PICKED }));
    const onDown = (event: PointerEvent) => {
      down = { x: event.clientX, y: event.clientY };
    };
    const onUp = (event: PointerEvent) => {
      if (!down) return;
      const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
      down = null;
      if (moved > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      raycaster.setFromCamera(
        new THREE.Vector2(
          ((event.clientX - rect.left) / rect.width) * 2 - 1,
          -((event.clientY - rect.top) / rect.height) * 2 + 1,
        ),
        camera,
      );
      const hit = raycaster
        .intersectObjects(
          pickable.filter((mesh) => mesh.visible),
          false,
        )
        .at(0);
      if (highlighted && highlightedMaterial) {
        highlighted.material = highlightedMaterial;
      }
      highlighted = null;
      if (!hit) {
        setPicked(null);
        return;
      }
      const mesh = hit.object as THREE.Mesh;
      highlighted = mesh;
      highlightedMaterial = mesh.material;
      mesh.material = pickMaterial;
      setPicked(mesh.userData.info as HoleInfo);
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);

    let frame = 0;
    const loop = () => {
      controls.update();
      renderer.render(scene, camera);
      frame = requestAnimationFrame(loop);
    };
    loop();

    stateRef.current = { setXray: applyXray };

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      controls.dispose();
      for (const item of disposables) item.dispose();
      environment.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      stateRef.current = null;
    };
  }, [length, width, thickness, holes, milling, edgedSides, decor]);

  useEffect(() => {
    stateRef.current?.setXray(xray);
  }, [xray]);

  if (failed) {
    return (
      <div
        className={cn(
          "flex items-center justify-center rounded-xl bg-[var(--surface)] p-4 text-center text-[13px] text-[var(--muted)]",
          className,
        )}
      >
        Этот браузер не показывает 3D. Чертёж рядом — в нём всё то же самое.
      </div>
    );
  }

  return (
    <div className={cn("relative grid", className)}>
      <div
        ref={hostRef}
        className="min-h-0 overflow-hidden rounded-xl"
        role="img"
        aria-label={`Деталь ${length} × ${width} × ${thickness} мм с присадкой в 3D`}
      />
      <div className="pointer-events-none absolute inset-x-2 top-2 flex items-start justify-between gap-2">
        <span className="rounded-full bg-white/85 px-2.5 py-1 text-[11px] leading-4 text-[#4a4339] shadow-sm backdrop-blur">
          <span className="sm:hidden">Крутите пальцем, двумя — ближе</span>
          <span className="hidden sm:inline">
            Крутите мышью, колесо — ближе · сверху пласть A
          </span>
        </span>
        <button
          type="button"
          onClick={() => setXray((current) => !current)}
          aria-pressed={xray}
          className={cn(
            "pointer-events-auto rounded-full px-3 py-1 text-[12px] font-semibold shadow-sm backdrop-blur transition",
            xray
              ? "bg-[var(--accent)] text-white"
              : "bg-white/90 text-[#2a231d] hover:bg-white",
          )}
        >
          {xray ? "Обычный вид" : "Насквозь"}
        </button>
      </div>
      <div className="pointer-events-none absolute inset-x-2 bottom-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-xl bg-white/85 px-2.5 py-1 text-[11px] leading-4 text-[#4a4339] shadow-sm backdrop-blur">
        {picked ? (
          <span className="font-semibold text-[#2a231d]">{picked.text}</span>
        ) : (
          <>
            <Legend color={FACE_HOLE} label="в пласть A" />
            <Legend color={BACK_HOLE} label="с обратной (B)" />
            <Legend color={EDGE_HOLE} label="в торец" />
            <span className="hidden sm:inline">
              нажмите на отверстие — покажу размер
            </span>
          </>
        )}
      </div>
    </div>
  );
}

function Legend({ color, label }: { color: number; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span
        aria-hidden
        className="inline-block size-2.5 rounded-full"
        style={{ background: `#${color.toString(16).padStart(6, "0")}` }}
      />
      {label}
    </span>
  );
}

export default Part3D;
