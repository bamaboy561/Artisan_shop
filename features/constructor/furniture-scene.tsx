"use client";

// Реалистичный 3D-макет для конструктора мебели на three.js: декор с фото
// из каталога, мягкий свет и тени на полу, ручки на дверях. Детали
// приходят тем же списком брусков, что и в BazisViewer (мм, матрица 3×4).

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { Box, Maximize2, Minimize2, MoveHorizontal, Ruler } from "lucide-react";

import type { BazisViewerBox } from "@/components/bazis/bazis-viewer";
import {
  isSwatch,
  paintDecor,
  SWATCH_SAMPLE,
  type DecorPattern,
} from "@/features/constructor/decor-texture";
import { inspectionLayer, type InspectionBox } from "./inspection";
import { surface, SWATCH_MM } from "./surface";
import { clone as cloneScene } from "three/examples/jsm/utils/SkeletonUtils.js";
import { contourGeometry, fitDistance } from "./panel-view";
import { cn } from "@/lib/utils";

export type SceneTone = {
  name?: string;
  color: number[];
  // Фото декора по порядку: на деталь идёт первое, похожее на образец
  // плиты. Фото интерьера пропускаются.
  imageUrls?: string[];
  // Рисунок декора, пока образца нет или его нет совсем.
  pattern?: DecorPattern;
  // Металл (ручки) или плита.
  metal?: boolean;
  // Светится сам (LED-лента в профиле).
  glow?: boolean;
};

const DEFAULT_VIEW: [number, number, number] = [0.55, 0.32, 1];

export type HandlePlacement = "top" | "middle" | "bottom";

// Что под точкой экрана: деталь (номер в boxes) и точка в мм — на детали
// или на полу.
export type ScenePick = {
  index: number | null;
  point: [number, number, number] | null;
};

// Снимок макета для печатной инструкции; что под точкой экрана.
export type FurnitureSceneApi = {
  // labels: false — без подписей деталей (картинка для клиента).
  snapshot: (options?: { labels?: boolean }) => string | null;
  pickAt?: (clientX: number, clientY: number) => ScenePick | null;
};

const HIGHLIGHT = 0xf0a070;

const MM = 0.001;
const BACKGROUND = 0xf3f0ea;
// Стена подстраивается под мебель: за светлой — темнее, за тёмной —
// светлее, чтобы изделие не сливалось с фоном.
const WALL_LIGHT = 0xefebe4;
const WALL_DEEP = 0xbfb6a8;
const DIM_COLOR = 0x2b241d;

// Мягкое пятно тени под изделием: «прижимает» мебель к полу, когда
// тень от света уходит за неё.
function contactTexture() {
  const canvas = document.createElement("canvas");
  const size = 256;
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  if (!context) return texture;
  const image = context.createImageData(size, size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      // Прямоугольник со скруглённым спадом к краям.
      const dx = Math.max(0, Math.abs(x / (size - 1) - 0.5) * 2 - 0.55) / 0.45;
      const dy = Math.max(0, Math.abs(y / (size - 1) - 0.5) * 2 - 0.55) / 0.45;
      const fall = Math.max(0, 1 - Math.hypot(dx, dy));
      image.data[(y * size + x) * 4 + 3] = Math.round(
        fall * fall * (3 - 2 * fall) * 120,
      );
    }
  }
  context.putImageData(image, 0, 0);
  return texture;
}

// Размерная линия с засечками на концах.
function dimensionLine(
  from: THREE.Vector3,
  to: THREE.Vector3,
  tick: THREE.Vector3,
) {
  const points = [
    from,
    to,
    from.clone().add(tick),
    from.clone().sub(tick),
    to.clone().add(tick),
    to.clone().sub(tick),
  ];
  return new THREE.BufferGeometry().setFromPoints(points);
}

// Паркет рисуется на холсте: доски 180 мм, светлый дуб, швы и волокна.
// Своя картинка не нужна, и пол всегда в масштабе.
function parquetTexture() {
  const canvas = document.createElement("canvas");
  const size = 1024;
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  if (!context) return texture;
  // Холст — 1,44 × 1,44 м: 8 досок по 180 мм, доска 1,44 м с двумя
  // торцевыми стыками вразбежку.
  const boards = 8;
  const width = size / boards;
  let seed = 7;
  const random = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  for (let board = 0; board < boards; board += 1) {
    const joint = random() * size;
    for (const [from, to] of [
      [0, joint],
      [joint, size],
    ]) {
      const tone = 196 + random() * 22;
      context.fillStyle = `rgb(${tone}, ${tone - 22}, ${tone - 52})`;
      context.fillRect(board * width, from, width, to - from);
      // Волокна: тонкие полосы вдоль доски.
      for (let line = 0; line < 26; line += 1) {
        const x = board * width + random() * width;
        context.strokeStyle = `rgba(110, 78, 44, ${0.04 + random() * 0.07})`;
        context.lineWidth = 0.6 + random() * 1.6;
        context.beginPath();
        context.moveTo(x, from);
        context.bezierCurveTo(
          x + random() * 6 - 3,
          from + (to - from) / 3,
          x + random() * 6 - 3,
          from + ((to - from) * 2) / 3,
          x + random() * 4 - 2,
          to,
        );
        context.stroke();
      }
      context.fillStyle = "rgba(90, 62, 36, 0.35)";
      context.fillRect(board * width, from, width, 1.5);
    }
    context.fillStyle = "rgba(90, 62, 36, 0.45)";
    context.fillRect(board * width, 0, 1.5, size);
  }
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(24 / 1.44, 24 / 1.44);
  return texture;
}
const HANDLE_LENGTH = 160;
const HANDLE_FROM_EDGE = 45;
const HANDLE_FROM_END = 90;

// Фото с другого сайта WebGL не возьмёт без CORS, поэтому идём через
// оптимизатор картинок Next на своём домене. Качество только 75: Next 16
// без images.qualities отвечает 400 на любое другое, и фото не грузится.
function textureUrl(url: string) {
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  return `/_next/image?url=${encodeURIComponent(url)}&w=640&q=75`;
}

// Проверенные фото: образец декора или нет (интерьер, комната). Общий
// кэш на всю страницу — смена декора туда-обратно не грузит фото заново.
const swatchCache = new Map<string, Promise<THREE.Texture | null>>();

function loadSwatch(url: string) {
  let pending = swatchCache.get(url);
  if (!pending) {
    pending = new Promise<THREE.Texture | null>((resolve) => {
      new THREE.TextureLoader().load(
        url,
        (texture) => {
          const image = texture.image as HTMLImageElement | undefined;
          const width = image?.naturalWidth || image?.width || 0;
          const height = image?.naturalHeight || image?.height || 0;
          const canvas = document.createElement("canvas");
          canvas.width = SWATCH_SAMPLE;
          canvas.height = SWATCH_SAMPLE;
          const context = canvas.getContext("2d", { willReadFrequently: true });
          if (!image || !context || !width || !height) {
            resolve(null);
            return;
          }
          // Середина фото без краёв: рамки и подписи не мешают.
          context.drawImage(
            image,
            width * 0.1,
            height * 0.1,
            width * 0.8,
            height * 0.8,
            0,
            0,
            SWATCH_SAMPLE,
            SWATCH_SAMPLE,
          );
          let swatch = false;
          try {
            const pixels = context.getImageData(
              0,
              0,
              SWATCH_SAMPLE,
              SWATCH_SAMPLE,
            ).data;
            swatch = isSwatch(pixels, SWATCH_SAMPLE);
          } catch {
            swatch = false;
          }
          if (!swatch) {
            texture.dispose();
            resolve(null);
            return;
          }
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = 8;
          resolve(texture);
        },
        undefined,
        () => resolve(null),
      );
    });
    swatchCache.set(url, pending);
  }
  return pending;
}

// Первое фото-образец из списка, по порядку.
export async function findSwatch(urls: string[]) {
  for (const url of urls) {
    const texture = await loadSwatch(textureUrl(url));
    if (texture) return texture;
  }
  return null;
}

// Рисованный декор (дерево, мрамор, камень…) в цвете декора.
const patternCache = new Map<string, THREE.Texture>();

function patternTexture(pattern: DecorPattern, color: number[]) {
  const key = `${pattern}|${color.join(",")}`;
  const cached = patternCache.get(key);
  if (cached) return cached;
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  if (context) {
    const image = context.createImageData(size, size);
    paintDecor(image.data, size, pattern, color, 3);
    context.putImageData(image, 0, 0);
  }
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.userData.seamless = true;
  patternCache.set(key, texture);
  return texture;
}

function rgb(color: number[]) {
  return new THREE.Color(
    `rgb(${Math.round(color[0])}, ${Math.round(color[1])}, ${Math.round(color[2])})`,
  );
}

function boxMatrix(box: BazisViewerBox) {
  const m = box.matrix;
  const placement = new THREE.Matrix4().set(
    m[0],
    m[1],
    m[2],
    m[3] * MM,
    m[4],
    m[5],
    m[6],
    m[7] * MM,
    m[8],
    m[9],
    m[10],
    m[11] * MM,
    0,
    0,
    0,
    1,
  );
  const center = new THREE.Matrix4().makeTranslation(
    (box.x + box.sizeX / 2) * MM,
    (box.y + box.sizeY / 2) * MM,
    (box.thickness / 2) * MM,
  );
  return placement.multiply(center);
}

function handleMatrix(box: BazisViewerBox, placement: HandlePlacement) {
  // Ручка у края, противоположного петлям. Петли на x = 0 детали.
  const hingeAtStart = box.x >= 0;
  const x = hingeAtStart
    ? box.x + box.sizeX - HANDLE_FROM_EDGE
    : box.x + HANDLE_FROM_EDGE;
  const y =
    box.y +
    (placement === "top"
      ? box.sizeY - HANDLE_FROM_END - HANDLE_LENGTH / 2
      : placement === "bottom"
        ? HANDLE_FROM_END + HANDLE_LENGTH / 2
        : Math.min(box.sizeY / 2, 1000));
  // Фасад ящика (шире, чем выше): ручка лёжа по центру.
  const drawerFront = box.sizeX > box.sizeY * 1.2;
  const m = box.matrix;
  const placementMatrix = new THREE.Matrix4().set(
    m[0],
    m[1],
    m[2],
    m[3] * MM,
    m[4],
    m[5],
    m[6],
    m[7] * MM,
    m[8],
    m[9],
    m[10],
    m[11] * MM,
    0,
    0,
    0,
    1,
  );
  if (drawerFront) {
    return placementMatrix
      .multiply(
        new THREE.Matrix4().makeTranslation(
          (box.x + box.sizeX / 2) * MM,
          (box.y + box.sizeY / 2) * MM,
          box.thickness * MM,
        ),
      )
      .multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
  }
  return placementMatrix.multiply(
    new THREE.Matrix4().makeTranslation(x * MM, y * MM, box.thickness * MM),
  );
}

// Фото декора — примерно такой кусок плиты, мм. Текстура ложится в
// настоящем масштабе: на дверь её больше, на фасад ящика меньше.
const DECOR_PHOTO_MM = SWATCH_MM;

const lighting = {
  daylight: { title: "Дневной свет", sun: 0xfff6ea, power: 2.1, ambient: 0.55, exposure: 0.95 },
  studio: { title: "Фотостудия", sun: 0xffffff, power: 1.6, ambient: 0.88, exposure: 1 },
  evening: { title: "Вечер", sun: 0xffbc7c, power: 1.8, ambient: 0.32, exposure: 0.86 },
};
// Скругление кромки, мм: на рёбрах появляется блик, как у настоящей
// кромки, и детали не выглядят чертежом.
const EDGE_RADIUS = 1.5;

// Развёртка в миллиметрах для каждой грани: у боковины 600×2000 фото
// ложится на широкую грань в настоящем масштабе, а не тянется по
// толщине. Волокна (ось v фото) идут вдоль длинной стороны грани.
function sheetUvs(geometry: THREE.BufferGeometry, lengthAlongX?: boolean) {
  geometry.computeBoundingBox();
  const size = new THREE.Vector3();
  geometry.boundingBox?.getSize(size);
  const extent = [size.x, size.y, size.z];
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i += 1) {
    const n = [
      Math.abs(normal.getX(i)),
      Math.abs(normal.getY(i)),
      Math.abs(normal.getZ(i)),
    ];
    const facing = n[0] >= n[1] && n[0] >= n[2] ? 0 : n[1] >= n[2] ? 1 : 2;
    const [a, b] = [0, 1, 2].filter((axis) => axis !== facing);
    const firstIsLong = facing === 2 && lengthAlongX !== undefined
      ? lengthAlongX
      : extent[a] > extent[b];
    const [across, along] = firstIsLong ? [b, a] : [a, b];
    const point = [position.getX(i), position.getY(i), position.getZ(i)];
    uv[i * 2] = point[across] / MM / DECOR_PHOTO_MM;
    uv[i * 2 + 1] = point[along] / MM / DECOR_PHOTO_MM;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

function applyTexture(
  material: THREE.MeshStandardMaterial,
  base: THREE.Texture,
) {
  const texture = base.clone();
  texture.needsUpdate = true;
  // Рисованный декор бесшовный, фото — отражаем на стыках.
  const wrap = base.userData.seamless
    ? THREE.RepeatWrapping
    : THREE.MirroredRepeatWrapping;
  texture.wrapS = wrap;
  texture.wrapT = wrap;
  // Масштаб и направление задаёт развёртка (sheetUvs); здесь только
  // свой кусок фото у каждой детали, чтобы соседние двери не были одинаковые.
  const [sizeX, sizeY, sizeZ] = (material.userData.size as
    | number[]
    | undefined) ?? [0, 0, 0];
  const seed = (sizeX * 7 + sizeY * 13 + sizeZ * 5) % 97;
  texture.offset.set((seed / 97) * 0.5, ((seed * 3) % 97) / 194);
  material.map = texture;
  material.color.set(material.userData.contact ? 0xe00000 : 0xffffff);
  material.needsUpdate = true;
}

function makeHandle(material: THREE.Material) {
  const group = new THREE.Group();
  const bar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.006, 0.006, HANDLE_LENGTH * MM, 16),
    material,
  );
  bar.position.z = 0.03;
  bar.castShadow = true;
  group.add(bar);
  for (const sign of [-1, 1]) {
    const leg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.004, 0.03, 12),
      material,
    );
    leg.rotation.x = Math.PI / 2;
    leg.position.set(0, (sign * (HANDLE_LENGTH - 32) * MM) / 2, 0.015);
    leg.castShadow = true;
    group.add(leg);
  }
  group.matrixAutoUpdate = false;
  return group;
}

type Selected = { index: number; name: string; key?: string } | null;

export function FurnitureScene({
  original,
  inspection = false,
  presentation = false,
  framingKey,
  focus,
  onUnavailable,
  onPlan,
  boxes,
  tones,
  handleTone,
  handlePlacement,
  className,
  highlight,
  contacts,
  onResetMotion,
  labels = false,
  apiRef,
  hint = "Крутите пальцем или мышью · нажмите на деталь",
  onBoxClick,
  onScenePick,
  onHandleDrag,
  dimensionTool,
  overlay,
  viewDirection,
  backWall = true,
  showDimensions,
}: {
  original?: THREE.Object3D;
  inspection?: boolean;
  presentation?: boolean;
  framingKey?: string;
  focus?: number | null;
  onUnavailable?: () => void;
  onPlan?: () => void;
  // Стена за мебелью (у кухни свои стены в модели).
  backWall?: boolean;
  // Габаритные размеры на макете: undefined — у изделия их нет (кухня),
  // null — сейчас не показывать (двери открыты). Числа — размеры, которые
  // ввёл клиент: замер макета в пределах 3 мм подписывается ими.
  // Пустой массив включает замер без заданных клиентом размеров.
  showDimensions?: number[] | null;
  // Нажатие в макете: деталь и точка (в мм) на детали или на полу.
  onScenePick?: (pick: ScenePick) => void;
  // Полку или перегородку (box.handle) тянут пальцем: номер детали и
  // сдвиг вдоль её оси от начала жеста, мм. На "start" верните true,
  // чтобы взять деталь; иначе жест крутит макет как обычно.
  onHandleDrag?: (
    index: number,
    deltaMm: number,
    phase: "start" | "move" | "end",
  ) => boolean | void;
  // Своя панель внизу макета (вместо подсказки и карточки детали).
  dimensionTool?: ReactNode;
  overlay?: ReactNode;
  // Откуда смотрит камера при первом показе (и когда направление
  // меняется): x — вправо, y — вверх, z — к зрителю.
  viewDirection?: [number, number, number];
  // Нажатие на деталь: номер детали в boxes (например, сдвинуть дверь).
  onBoxClick?: (index: number) => void;
  // Детали текущего шага сборки подсвечиваются.
  highlight?: boolean[];
  contacts?: import("./front-stop").Contact[];
  onResetMotion?: () => void;
  // Подписи деталей поверх макета.
  labels?: boolean;
  apiRef?: { current: FurnitureSceneApi | null };
  hint?: string;
  boxes: InspectionBox[];
  tones: SceneTone[];
  // Номер материала дверей: на них ставим ручки. null — без ручек.
  handleTone: number | null;
  // Где ручка на фасаде: одно место для всех или по фасаду (кухня:
  // у тумб сверху, у навесных снизу).
  handlePlacement: HandlePlacement | ((box: BazisViewerBox) => HandlePlacement);
  className?: string;
}) {
  const [aspect, setAspect] = useState(0);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const onBoxClickRef = useRef(onBoxClick);
  const onScenePickRef = useRef(onScenePick);
  const onHandleDragRef = useRef(onHandleDrag);
  useEffect(() => {
    onBoxClickRef.current = onBoxClick;
    onScenePickRef.current = onScenePick;
    onHandleDragRef.current = onHandleDrag;
  }, [onBoxClick, onScenePick, onHandleDrag]);
  const labelsRef = useRef<HTMLDivElement | null>(null);
  // Габаритные размеры: страница включает их, когда изделие собрано и
  // двери закрыты (открытая дверь «расширила» бы шкаф).
  const [dimsOn, setDimsOn] = useState(!presentation);
  // Строкой, чтобы макет не пересобирался от нового массива с теми же
  // числами.
  const dimensionsKey = dimsOn && showDimensions
    ? showDimensions.join("|") || (presentation ? "auto" : "")
    : "";
  const dimensions = useMemo(
    () => (dimensionsKey === "auto" ? [] : dimensionsKey ? dimensionsKey.split("|").map(Number) : null),
    [dimensionsKey],
  );
  const dimsRef = useRef<HTMLDivElement | null>(null);
  const backWallRef = useRef(backWall);
  useEffect(() => {
    backWallRef.current = backWall;
  }, [backWall]);
  const stateRef = useRef<{
    controlled: boolean;
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    furniture: THREE.Group;
    floor: THREE.Mesh;
    wall: THREE.Mesh;
    sun: THREE.DirectionalLight;
    contact: THREE.Mesh;
    dims: THREE.LineSegments;
    dimAnchors: Array<{ at: THREE.Vector3; text: string; name: string }>;
    edgeMaterial: THREE.LineBasicMaterial;
    materials: Map<string, THREE.MeshStandardMaterial>;
    textures: Map<string, THREE.Texture | null>;
    handleMaterial: THREE.MeshStandardMaterial;
    meshes: THREE.Mesh[];
    signature: string;
    fitted: string;
    render: () => void;
    pickAt: (clientX: number, clientY: number) => ScenePick;
    labelPoints: () => Array<{
      x: number;
      y: number;
      visible: boolean;
      text: string;
    }>;
  } | null>(null);
  const [pick, setSelected] = useState<Selected>(null);
  const picked = pick && (pick.key
    ? boxes.find((box) => box.motionKey === pick.key && box.info?.name === pick.name)
    : boxes[pick.index]);
  const selected = picked && picked.info?.name === pick?.name ? picked.info : undefined;
  const layer = useRef<ReturnType<typeof inspectionLayer> | null>(null);
  const [seeThrough, setSeeThrough] = useState(false);
  const [opacity, setOpacity] = useState(18);
  const [drilling, setDrilling] = useState(false);
  const [hardware, setHardware] = useState(true);
  const alpha = inspection && seeThrough ? opacity / 100 : 1;
  const holeCount = boxes.reduce((sum, box) => sum + (box.info?.drillHoles?.length ?? 0), 0);
  const fittings = [...new Set(boxes.flatMap((box) =>
    box.importedHinge ? box.importedHinge.names : box.hinge ? [box.hinge.name] : box.runner ? [box.runner.name] : [],
  ))];
  const hasOverlay = Boolean(overlay);
  const [expanded, setExpanded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [light, setLight] = useState<keyof typeof lighting>(presentation ? "studio" : "daylight");
  useEffect(() => {
    if (failed) onUnavailable?.();
  }, [failed, onUnavailable]);
  // Подписи выключены — не ищем, какие детали видны, на каждом кадре.
  const labelsOnRef = useRef(labels);
  useEffect(() => {
    labelsOnRef.current = labels;
    stateRef.current?.render();
  }, [labels]);

  // Сцена создаётся один раз.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFailed(true);
      return;
    }
    // На телефоне меньше пикселей и тень попроще: макет крутится плавно
    // и не греет телефон.
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    renderer.setPixelRatio(
      Math.min(Math.max(window.devicePixelRatio || 1, presentation && !small ? 1.5 : 0), small ? 1.5 : 2),
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.touchAction = "none";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BACKGROUND);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const environment = pmrem.fromScene(room, 0.04);
    scene.environment = environment.texture;
    room.dispose();
    scene.environmentIntensity = 0.55;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(presentation ? 23 : 35, 1, 0.05, 50);
    camera.position.set(1.8, 1.4, 3.2);

    const hemi = new THREE.HemisphereLight(0xffffff, 0xd8cfc2, 0.4);
    scene.add(hemi);
    // Свет спереди слева: тень ложится на стену и пол справа от мебели и
    // видна с обычного ракурса.
    const sun = new THREE.DirectionalLight(0xfff6ea, 2.1);
    sun.position.set(-2.4, 4.2, 3.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    sun.shadow.camera.left = -3;
    sun.shadow.camera.right = 3;
    sun.shadow.camera.top = 3;
    sun.shadow.camera.bottom = -3;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 12;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.01;
    sun.shadow.radius = 6;
    scene.add(sun);
    scene.add(sun.target);

    // Комната: светлый паркет и стена за мебелью, дальше всё тает в фон.
    scene.fog = new THREE.Fog(BACKGROUND, 7, 16);
    const floorTexture = parquetTexture();
    floorTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(presentation ? 64 : 24, presentation ? 64 : 24),
      new THREE.MeshStandardMaterial({
        map: floorTexture,
        roughness: 0.78,
        metalness: 0,
      }),
    );
    floor.userData.parquet = floorTexture;
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 8),
      new THREE.MeshStandardMaterial({ color: WALL_LIGHT, roughness: 0.95 }),
    );
    wall.receiveShadow = true;
    wall.visible = false;
    scene.add(wall);
    // Плинтус вдоль стены: без него стена и пол сливаются в одно пятно.
    const baseboard = new THREE.Mesh(
      new THREE.BoxGeometry(24, 0.07, 0.012),
      new THREE.MeshStandardMaterial({ color: 0xf7f5f1, roughness: 0.6 }),
    );
    baseboard.position.set(0, -4 + 0.035, 0.006);
    baseboard.receiveShadow = true;
    wall.add(baseboard);
    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: contactTexture(),
        color: 0x1c140c,
        transparent: true,
        depthWrite: false,
      }),
    );
    contact.rotation.x = -Math.PI / 2;
    contact.visible = false;
    scene.add(contact);
    const fill = new THREE.DirectionalLight(0xf4f1ff, 0.4);
    fill.position.set(3, 2, 2.5);
    scene.add(fill);
    // Габаритные размеры: линии в сцене, цифры — поверх.
    const dims = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: DIM_COLOR }),
    );
    dims.visible = false;
    dims.frustumCulled = false;
    scene.add(dims);

    const furniture = new THREE.Group();
    scene.add(furniture);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.minDistance = 0.3;
    controls.maxDistance = 12;

    // Подпись стоит в середине детали; у дверей — на лицевой стороне.
    const labelPoints = () => {
      const state = stateRef.current;
      if (!state) return [];
      const rect = renderer.domElement.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      return state.meshes.map((mesh) => {
        const center = new THREE.Vector3().setFromMatrixPosition(
          mesh.matrixWorld,
        );
        // Подпись видна, только если деталь не закрыта другими: луч из
        // камеры к её середине первой встречает её саму.
        const direction = center.clone().sub(camera.position).normalize();
        ray.set(camera.position, direction);
        const first = ray.intersectObjects(state.meshes, false)[0];
        const point = center.clone().project(camera);
        return {
          x: ((point.x + 1) / 2) * rect.width,
          y: ((1 - point.y) / 2) * rect.height,
          visible: point.z < 1 && first?.object === mesh,
          text: String(mesh.userData.label ?? ""),
        };
      });
    };
    const placeLabels = () => {
      const layer = labelsRef.current;
      if (!layer || !labelsOnRef.current) return;
      const points = labelPoints();
      Array.from(layer.children).forEach((child, index) => {
        const element = child as HTMLElement;
        const point = points[index];
        if (!point || !point.visible) {
          element.style.display = "none";
          return;
        }
        element.style.display = "";
        element.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -50%)`;
      });
    };

    // Цифры размеров стоят у середины своих линий.
    const placeDims = () => {
      const layer = dimsRef.current;
      const state = stateRef.current;
      if (!layer || !state) return;
      const rect = renderer.domElement.getBoundingClientRect();
      Array.from(layer.children).forEach((child, index) => {
        const element = child as HTMLElement;
        const anchor = state.dimAnchors[index];
        if (!anchor || !dims.visible) {
          element.style.display = "none";
          return;
        }
        const point = anchor.at.clone().project(camera);
        element.style.display = point.z < 1 ? "" : "none";
        // На широком макете размер подписан словом, на телефоне — число.
        element.textContent =
          rect.width >= 560
            ? `${anchor.name} ${anchor.text} мм`
            : `${anchor.text} мм`;
        element.style.transform = `translate(${((point.x + 1) / 2) * rect.width}px, ${((1 - point.y) / 2) * rect.height}px) translate(-50%, -50%)`;
      });
    };

    let frame = 0;
    const render = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const moving = controls.update();
        renderer.render(scene, camera);
        placeLabels();
        placeDims();
        if (moving) render();
      });
    };
    controls.addEventListener("change", render);

    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      if (presentation) setAspect(camera.aspect);
      camera.updateProjectionMatrix();
      render();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    // Нажатие на деталь показывает её название и размер.
    const raycaster = new THREE.Raycaster();
    const toMm = (point: THREE.Vector3): [number, number, number] => [
      point.x / MM,
      point.y / MM,
      point.z / MM,
    ];
    const castAt = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const pointer = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, camera);
      return raycaster.intersectObjects(
        stateRef.current?.meshes ?? [],
        false,
      )[0];
    };
    const pickAt = (clientX: number, clientY: number): ScenePick => {
      const hit = castAt(clientX, clientY);
      if (hit) {
        return {
          index: (hit.object.userData.index as number | undefined) ?? null,
          point: toMm(hit.point),
        };
      }
      const ground = new THREE.Plane(
        new THREE.Vector3(0, 1, 0),
        -floor.position.y,
      );
      const point = raycaster.ray.intersectPlane(ground, new THREE.Vector3());
      return { index: null, point: point ? toMm(point) : null };
    };
    let down: { x: number; y: number } | null = null;
    // Перетаскивание полки или перегородки: плоскость экрана через точку
    // касания, сдвиг считаем вдоль оси детали.
    let drag: {
      index: number;
      pointer: number;
      start: THREE.Vector3;
      axis: THREE.Vector3;
      plane: THREE.Plane;
      frame: number;
      last: number;
    } | null = null;
    const onDown = (event: PointerEvent) => {
      down = { x: event.clientX, y: event.clientY };
      if (!onHandleDragRef.current) return;
      const hit = castAt(event.clientX, event.clientY);
      const handle = hit?.object.userData.handle as
        | InspectionBox["handle"]
        | undefined;
      if (!hit || !handle) return;
      const index = hit.object.userData.index as number;
      if (onHandleDragRef.current(index, 0, "start") !== true) return;
      const mesh = hit.object as THREE.Mesh;
      mesh.updateMatrixWorld();
      const axis = new THREE.Vector3(
        handle.axis === "x" ? 1 : 0,
        handle.axis === "y" ? 1 : 0,
        0,
      )
        .transformDirection(mesh.matrixWorld)
        .normalize();
      const normal = camera.getWorldDirection(new THREE.Vector3());
      drag = {
        index,
        pointer: event.pointerId,
        start: hit.point.clone(),
        axis,
        plane: new THREE.Plane().setFromNormalAndCoplanarPoint(
          normal,
          hit.point,
        ),
        frame: 0,
        last: 0,
      };
      controls.enabled = false;
      renderer.domElement.setPointerCapture(event.pointerId);
    };
    const dragDelta = (event: PointerEvent) => {
      if (!drag) return 0;
      const rect = renderer.domElement.getBoundingClientRect();
      raycaster.setFromCamera(
        new THREE.Vector2(
          ((event.clientX - rect.left) / rect.width) * 2 - 1,
          -((event.clientY - rect.top) / rect.height) * 2 + 1,
        ),
        camera,
      );
      const point = raycaster.ray.intersectPlane(
        drag.plane,
        new THREE.Vector3(),
      );
      if (!point) return drag.last;
      return Math.round(point.sub(drag.start).dot(drag.axis) / MM);
    };
    const onMove = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.pointer) return;
      drag.last = dragDelta(event);
      if (drag.frame) return;
      drag.frame = requestAnimationFrame(() => {
        if (!drag) return;
        drag.frame = 0;
        onHandleDragRef.current?.(drag.index, drag.last, "move");
      });
    };
    const endDrag = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.pointer) return false;
      const current = drag;
      drag = null;
      if (current.frame) cancelAnimationFrame(current.frame);
      controls.enabled = true;
      onHandleDragRef.current?.(current.index, dragDelta(event) || current.last, "end");
      return true;
    };
    const onCancel = (event: PointerEvent) => {
      if (drag && event.pointerId === drag.pointer) {
        const current = drag;
        drag = null;
        if (current.frame) cancelAnimationFrame(current.frame);
        controls.enabled = true;
        onHandleDragRef.current?.(current.index, current.last, "end");
      }
    };
    const onUp = (event: PointerEvent) => {
      const dragged = drag ? drag.last !== 0 : false;
      if (endDrag(event) && dragged) {
        down = null;
        return;
      }
      if (!down) return;
      const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
      down = null;
      if (moved > 6) return;
      const state = stateRef.current;
      if (!state) return;
      if (onScenePickRef.current) {
        onScenePickRef.current(pickAt(event.clientX, event.clientY));
        if (state.controlled) return;
      }
      const hit = castAt(event.clientX, event.clientY);
      const info = hit?.object.userData.info as BazisViewerBox["info"];
      for (const mesh of state.meshes) {
        const material = mesh.material as THREE.MeshStandardMaterial;
        material.emissive?.setHex(
          material.userData.contact ? 0xd50008 : (material.userData.glow as number | undefined) ?? 0,
        );
      }
      const index = hit?.object.userData.index as number | undefined;
      if (index !== undefined) onBoxClickRef.current?.(index);
      if (hit && info) {
        const material = (hit.object as THREE.Mesh)
          .material as THREE.MeshStandardMaterial;
        if (!material.userData.contact) material.emissive.setHex(0x1d3b52);
        setSelected({ index: index!, name: info.name, key: hit.object.userData.motionKey });
      } else {
        setSelected(null);
      }
      render();
    };
    const lost = () => setFailed(true);
    renderer.domElement.addEventListener("webglcontextlost", lost);
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);
    renderer.domElement.addEventListener("pointermove", onMove);
    renderer.domElement.addEventListener("pointercancel", onCancel);

    stateRef.current = {
      controlled: false,
      renderer,
      scene,
      camera,
      controls,
      furniture,
      floor,
      wall,
      sun,
      contact,
      dims,
      dimAnchors: [],
      edgeMaterial: new THREE.LineBasicMaterial({
        color: 0x241a10,
        transparent: true,
        opacity: 0.32,
      }),
      materials: new Map(),
      textures: new Map(),
      handleMaterial: new THREE.MeshStandardMaterial({
        color: 0xb9bcc0,
        metalness: 0.9,
        roughness: 0.28,
      }),
      meshes: [],
      signature: "",
      fitted: "",
      render,
      pickAt,
      labelPoints,
    };

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener("webglcontextlost", lost);
      environment.dispose();
      sun.shadow.dispose();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      renderer.domElement.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("pointercancel", onCancel);
      scene.traverse((object) => {
        if (
          object instanceof THREE.Mesh ||
          object instanceof THREE.LineSegments
        ) {
          object.geometry.dispose();
        }
      });
      floorTexture.dispose();
      stateRef.current?.materials.forEach((material) => {
        material.map?.dispose();
        material.dispose();
      });
      stateRef.current?.textures.forEach((texture) => texture?.dispose());
      renderer.dispose();
      host.removeChild(renderer.domElement);
      stateRef.current = null;
    };
  }, [presentation]);

  // Исходная модель существует только для показа. Копия не меняет импорт.
  const model = useMemo(() => {
    if (!original) return null;
    const copy = cloneScene(original);
    copy.traverse((node) => {
      if (node instanceof THREE.Light) node.visible = false;
      if (node instanceof THREE.Mesh) {
        node.castShadow = true;
        node.receiveShadow = true;
      }
    });
    return copy;
  }, [original]);

  useEffect(() => {
    const state = stateRef.current;
    if (!state || !model) return;
    state.scene.add(model);
    return () => {
      state.scene.remove(model);
    };
  }, [model]);

  useEffect(() => {
    const state = stateRef.current;
    if (!state) return;
    state.edgeMaterial.opacity = presentation ? 0.13 : 0.32;
    const preset = presentation && light === "studio"
      ? { sun: 0xfff9f2, power: 1.85, ambient: 0.44, exposure: 0.8 }
      : lighting[light];
    state.sun.color.setHex(preset.sun);
    state.sun.intensity = preset.power;
    state.scene.environmentIntensity = preset.ambient;
    state.renderer.toneMappingExposure = preset.exposure;
    const floor = state.floor.material as THREE.MeshStandardMaterial;
    const studio = light === "studio";
    floor.map = studio ? null : state.floor.userData.parquet;
    floor.color.setHex(studio ? (presentation ? 0xecebec : 0xf3f3f3) : 0xffffff);
    floor.needsUpdate = true;
    const background = studio ? (presentation ? 0xeceef1 : 0xf4f4f4) : light === "evening" ? 0x968479 : BACKGROUND;
    (state.scene.background as THREE.Color).setHex(background);
    state.scene.fog?.color.setHex(background);
    state.render();
  }, [light, presentation]);

  useEffect(() => {
    const state = stateRef.current;
    if (!inspection || !state) return;
    const next = inspectionLayer();
    layer.current = next;
    state.scene.add(next.root);
    return () => {
      layer.current = null;
      state.scene.remove(next.root);
      next.dispose();
    };
  }, [inspection]);

  // Детали: при тех же размерах только двигаем (открывание дверей),
  // иначе собираем заново.
  useEffect(() => {
    const state = stateRef.current;
    if (!state) return;
    state.controlled = focus !== undefined;
    layer.current?.update(boxes, hardware, drilling);
    const below = inspection && alpha < 1;
    state.floor.visible = !below;
    state.controls.maxPolarAngle = below ? Math.PI - 0.05 : Math.PI / 2 - 0.02;
    if (!below && state.camera.position.y < state.controls.target.y) state.controls.update();
    // Новый декор или размеры — собираем детали заново; открывание дверей
    // только двигает их.
    const signature =
      boxes
        .map((box) => `${box.sizeX}|${box.sizeY}|${box.thickness}|${box.tone}|${box.lengthAlongX}|${box.info?.position ?? ""}|${presentation && (box.outline || box.cutouts || box.grooves) ? JSON.stringify([box.x, box.y, box.outline, box.cutouts,box.grooves]) : ""}`)
        .join(";") +
      JSON.stringify(tones) +
      String(handleTone);

    const materialFor = (box: BazisViewerBox) => {
      const tone = tones[box.tone] ?? { color: [200, 200, 200] };
      // У каждой детали своя копия материала: выделенная деталь
      // подсвечивается одна.
      const decorKey = tone.pattern
        ? `${tone.pattern}|${(tone.imageUrls ?? []).join(" ")}`
        : "";
      const key = `${tone.name ?? ""}|${box.tone}|${decorKey}|${tone.color.join(",")}|${tone.metal ? 1 : 0}|${tone.glow ? 1 : 0}`;
      let material = state.materials.get(key);
      if (material) return material.clone();
      material = new THREE.MeshPhysicalMaterial({
        color: rgb(tone.color),
        ...surface(tone.name ?? "", tone.pattern, tone.metal),
      });
      if (tone.glow) {
        const glow = rgb(tone.color).getHex();
        material.emissive.setHex(glow);
        material.emissiveIntensity = 1.4;
        material.userData.glow = glow;
      }
      if (tone.pattern) {
        const textureKey = `${decorKey}|${tone.color.join(",")}`;
        material.userData.textureKey = textureKey;
        const found = state.textures.get(textureKey);
        // Пока ищем образец среди фото — рисованный декор; фото интерьера
        // на деталь не идёт никогда.
        applyTexture(
          material,
          found ?? patternTexture(tone.pattern, tone.color),
        );
        if (found === undefined && tone.imageUrls?.length) {
          state.textures.set(textureKey, null);
          void findSwatch(tone.imageUrls).then((texture) => {
            if (!texture) return;
            if (stateRef.current !== state) {
              texture.dispose();
              return;
            }
            state.textures.set(textureKey, texture);
            // Все детали этого декора, созданные пока фото грузилось.
            const waiting = [
              ...state.materials.values(),
              ...state.meshes.map(
                (mesh) => mesh.material as THREE.MeshStandardMaterial,
              ),
            ];
            for (const item of waiting) {
              if (item.userData.textureKey === textureKey) {
                item.map?.dispose();
                applyTexture(item, texture);
              }
            }
            state.render();
          });
        }
      }
      state.materials.set(key, material);
      return material.clone();
    };

    if (signature !== state.signature) {
      for (const child of [...state.furniture.children]) {
        state.furniture.remove(child);
        child.traverse((object) => {
          if (
            (object instanceof THREE.Mesh ||
              object instanceof THREE.LineSegments) &&
            object.geometry
          ) {
            object.geometry.dispose();
          }
        });
      }
      for (const mesh of state.meshes) {
        const material = mesh.material as THREE.MeshStandardMaterial;
        material.map?.dispose();
        material.dispose();
      }
      state.meshes = [];
      for (const box of boxes) {
        const smallest = Math.min(box.sizeX, box.sizeY, box.thickness);
        const radius = Math.min(EDGE_RADIUS, smallest * 0.3);
        const contour = presentation ? contourGeometry(box, MM) : null;
        const geometry = contour ?? (
          radius >= 0.3
            ? new RoundedBoxGeometry(
                box.sizeX * MM,
                box.sizeY * MM,
                box.thickness * MM,
                2,
                radius * MM,
              )
            : new THREE.BoxGeometry(
                box.sizeX * MM,
                box.sizeY * MM,
                box.thickness * MM,
              ));
        sheetUvs(geometry, box.lengthAlongX);
        const material = materialFor(box);
        material.userData.size = [box.sizeX, box.sizeY, box.thickness];
        if (material.map) applyTexture(material, material.map);
        const mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.userData.info = box.info;
        mesh.userData.handle = box.handle;
        mesh.userData.index = state.meshes.length;
        const kind = (box.info?.name ?? "").replace(/^[^:]*: /, "");
        mesh.userData.label = kind.charAt(0).toUpperCase() + kind.slice(1);
        // Тонкий контур по рёбрам: видно каждую дверь и полку, даже когда
        // плита белая. Светящийся профиль и мелочь не обводим.
        if (!tones[box.tone]?.glow && smallest >= 3) {
          const outline = new THREE.LineSegments(
            new THREE.EdgesGeometry(
              contour ?? new THREE.BoxGeometry(
                box.sizeX * MM,
                box.sizeY * MM,
                box.thickness * MM,
              ),
            ),
            state.edgeMaterial,
          );
          outline.raycast = () => {};
          mesh.add(outline);
        }
        state.furniture.add(mesh);
        state.meshes.push(mesh);

        if (handleTone !== null && box.tone === handleTone) {
          const handle = makeHandle(state.handleMaterial);
          handle.userData.box = state.meshes.length - 1;
          state.furniture.add(handle);
        }
      }
      state.signature = signature;
      const layer = labelsRef.current;
      if (layer) {
        layer.replaceChildren(
          ...state.meshes.map((mesh) => {
            const element = document.createElement("span");
            element.textContent = String(mesh.userData.label ?? "");
            element.className =
              "absolute top-0 left-0 whitespace-nowrap rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-medium text-[#2b241d] shadow-sm";
            return element;
          }),
        );
      }
    }

    // Положение деталей и ручек.
    let handleIndex = 0;
    const handles = state.furniture.children.filter(
      (child) => child instanceof THREE.Group,
    );
    const stopped = new Set(contacts?.flatMap(hit => hit.indices));
    boxes.forEach((box, index) => {
      const mesh = state.meshes[index];
      if (!mesh) return;
      mesh.userData.info = box.info;
      mesh.userData.handle = box.handle;
      mesh.userData.motionKey = box.motionKey;
      mesh.matrix.copy(boxMatrix(box));
      mesh.matrixWorldNeedsUpdate = true;
      const material = mesh.material as THREE.MeshStandardMaterial;
      // Детали шага окрашиваем в тёплый оттенок: на белой плите подсветка
      // свечением почти не видна.
      const marked = Boolean(highlight?.[index]);
      mesh.userData.highlight = marked;
      const contact = stopped.has(index);
      if (contact || material.userData.contact) {
        material.emissive.setHex(contact ? 0xd50008 : material.userData.glow ?? 0);
        material.userData.contact = contact;
      }
      const faded = !contact && focus != null && focus !== index;
      const opacity = faded ? Math.min(0.17, alpha) : alpha;
      if (material.transparent !== (opacity < 1)) {
        material.transparent = opacity < 1;
        material.needsUpdate = true;
      }
      material.opacity = opacity;
      material.depthWrite = opacity === 1;
      mesh.castShadow = opacity === 1;
      for (const line of mesh.children) line.visible = !faded;
      if (!mesh.userData.baseColor) {
        mesh.userData.baseColor = material.color.getHex();
      }
      if (material.map) mesh.userData.baseColor = 0xffffff;
      material.color.setHex(
        contact ? 0xe00000 : marked ? HIGHLIGHT : (mesh.userData.baseColor as number),
      );
      if (handleTone !== null && box.tone === handleTone) {
        const handle = handles[handleIndex];
        handleIndex += 1;
        if (handle) {
          handle.matrix.copy(
            handleMatrix(
              box,
              typeof handlePlacement === "function"
                ? handlePlacement(box)
                : handlePlacement,
            ),
          );
          handle.matrixWorldNeedsUpdate = true;
        }
      }
    });

    // Камера наводится на изделие, когда меняются его размеры.
    const bounds = new THREE.Box3();
    for (const mesh of state.meshes) {
      mesh.updateMatrixWorld(true);
      bounds.expandByObject(mesh);
    }
    if (model) bounds.setFromObject(model);
    if (!bounds.isEmpty()) {
      // Изделие стоит на полу: нижняя точка — пол.
      state.floor.position.y = bounds.min.y - 0.0005;
      // Стена за отдельным шкафом; у кухни свои стены в макете.
      state.wall.visible = backWallRef.current && light !== "studio";
      if (state.controlled) {
        state.floor.position.x = (bounds.min.x + bounds.max.x) / 2;
        state.floor.position.z = (bounds.min.z + bounds.max.z) / 2;
      }
      state.wall.position.set(
        (bounds.min.x + bounds.max.x) / 2,
        bounds.min.y + 4,
        bounds.min.z - 0.002,
      );
      const size = bounds.getSize(new THREE.Vector3());
      const middle = bounds.getCenter(new THREE.Vector3());
      // Свет и его тень идут за изделием: у длинной кухни тень не
      // обрезается.
      const reach = Math.max(size.length() * 0.75, 1.5);
      state.sun.target.position.copy(middle);
      state.sun.position
        .copy(middle)
        .add(new THREE.Vector3(-2.4, 4.2, 3.4).normalize().multiplyScalar(7));
      const shadow = state.sun.shadow.camera;
      shadow.left = -reach;
      shadow.right = reach;
      shadow.top = reach;
      shadow.bottom = -reach;
      shadow.near = 0.5;
      shadow.far = 7 + reach * 2;
      shadow.updateProjectionMatrix();
      state.contact.visible = !below;
      state.contact.position.set(middle.x, bounds.min.y + 0.0012, middle.z);
      state.contact.scale.set(size.x + 0.5, size.z + 0.5, 1);
      // Стена под мебель: считаем, насколько светлая плита.
      let luminance = 0;
      let area = 0;
      boxes.forEach((box) => {
        const tone = tones[box.tone];
        if (!tone || tone.metal || tone.glow) return;
        const weight = box.sizeX * box.sizeY;
        luminance +=
          ((tone.color[0] * 0.299 +
            tone.color[1] * 0.587 +
            tone.color[2] * 0.114) /
            255) *
          weight;
        area += weight;
      });
      const brightness = area > 0 ? luminance / area : 0.6;
      (state.wall.material as THREE.MeshStandardMaterial).color
        .setHex(WALL_LIGHT)
        .lerp(
          new THREE.Color(WALL_DEEP),
          Math.min(1, Math.max(0, (brightness - 0.45) / 0.4)),
        );
      // Габариты: ширина по полу спереди, высота слева, глубина справа.
      const showDims = dimensions !== null && !highlight?.some(Boolean);
      state.dims.visible = showDims;
      if (showDims) {
        const nominal = (value: number) => {
          const measured = Math.round(value / MM);
          const typed = dimensions.find(
            (item) => Math.abs(item - measured) <= 3,
          );
          return String(typed ?? measured);
        };
        const gap = Math.max(0.09, size.length() * 0.035);
        const tick = gap * 0.28;
        const y = bounds.min.y + 0.003;
        const front = bounds.max.z + gap;
        const left = bounds.min.x - gap;
        const right = bounds.max.x + gap;
        const lines = [
          {
            from: new THREE.Vector3(bounds.min.x, y, front),
            to: new THREE.Vector3(bounds.max.x, y, front),
            tick: new THREE.Vector3(0, 0, tick),
            text: nominal(size.x),
            name: "Ширина",
          },
          {
            from: new THREE.Vector3(left, bounds.min.y, bounds.max.z),
            to: new THREE.Vector3(left, bounds.max.y, bounds.max.z),
            tick: new THREE.Vector3(tick, 0, 0),
            text: nominal(size.y),
            name: "Высота",
          },
          {
            from: new THREE.Vector3(right, y, bounds.min.z),
            to: new THREE.Vector3(right, y, bounds.max.z),
            tick: new THREE.Vector3(tick, 0, 0),
            text: nominal(size.z),
            // Клиент вводит глубину корпуса, двери добавляют свою толщину:
            // подписываем, чтобы число не расходилось с введённым молча.
            name: !dimensions.length || dimensions.some(
              (item) => Math.abs(item - Math.round(size.z / MM)) <= 3,
            )
              ? "Глубина"
              : "Глубина с дверями",
          },
        ];
        const positions: number[] = [];
        for (const line of lines) {
          const geometry = dimensionLine(line.from, line.to, line.tick);
          positions.push(
            ...(geometry.getAttribute("position").array as Float32Array),
          );
          geometry.dispose();
        }
        state.dims.geometry.dispose();
        state.dims.geometry = new THREE.BufferGeometry();
        state.dims.geometry.setAttribute(
          "position",
          new THREE.Float32BufferAttribute(positions, 3),
        );
        state.dimAnchors = lines.map((line) => ({
          at: line.from.clone().lerp(line.to, 0.5),
          text: line.text,
          name: line.name,
        }));
      } else {
        state.dimAnchors = [];
      }
      const view = viewDirection ?? DEFAULT_VIEW;
      const viewKey = view.join(",");
      const fitKey = `${model ? "source" : "parts"}|${framingKey ?? [size.x.toFixed(2), size.y.toFixed(2)].join("|")}|${viewKey}`;
      const frame = presentation ? `${aspect}|${!!dimensions}|${fitKey}` : fitKey;
      const newView = !state.fitted.endsWith(`|${viewKey}`);
      if (frame !== state.fitted && !signature.includes("NaN")) {
        const center = bounds.getCenter(new THREE.Vector3());
        // Панель внизу закрывает низ макета: смотрим чуть ниже середины,
        // и изделие поднимается над панелью.
        if (hasOverlay) center.y -= size.y * 0.25;
        const radius = size.length() / 2;
        const halfFov = (state.camera.fov * Math.PI) / 360;
        const limit = state.controlled
          ? Math.atan(Math.tan(halfFov) * Math.min(1, state.camera.aspect))
          : halfFov;
        const direction = !newView
          ? state.camera.position.clone().sub(state.controls.target).normalize()
          : new THREE.Vector3(...view).normalize();
        const distance = presentation
          ? fitDistance(size, direction, state.camera, dimensions ? 1.4 : 1.21)
          : radius / Math.sin(limit) + 0.2;
        state.controls.maxDistance = Math.max(12, distance * 1.5);
        state.camera.far = Math.max(50, distance * 2 + radius);
        state.camera.updateProjectionMatrix();
        if (state.scene.fog instanceof THREE.Fog) {
          state.scene.fog.near = Math.max(7, distance + radius);
          state.scene.fog.far = state.scene.fog.near + (presentation ? 6 : 9);
        }

        state.controls.target.copy(center);
        state.camera.position.copy(
          center.clone().add(direction.multiplyScalar(distance)),
        );
        state.fitted = frame;
        state.controls.update();
      }
    }
    state.render();
  }, [
    boxes,
    tones,
    handleTone,
    handlePlacement,
    highlight,
    contacts,
    viewDirection,
    hasOverlay,
    dimensions,
    focus,
    inspection,
    hardware,
    drilling,
    alpha,
    framingKey,
    presentation,
    aspect,
    light,
    model,
  ]);

  useEffect(() => {
    if (!apiRef) return;
    apiRef.current = {
      // Точка вне макета — null.
      pickAt: (clientX, clientY) => {
        const state = stateRef.current;
        if (!state) return null;
        const rect = state.renderer.domElement.getBoundingClientRect();
        if (
          clientX < rect.left ||
          clientX > rect.right ||
          clientY < rect.top ||
          clientY > rect.bottom
        ) {
          return null;
        }
        return state.pickAt(clientX, clientY);
      },
      snapshot: (options) => {
        const state = stateRef.current;
        if (!state) return null;
        state.controls.update();
        // На картинках инструкции размерные линии не нужны.
        const dimsShown = state.dims.visible;
        state.dims.visible = false;
        state.renderer.render(state.scene, state.camera);
        state.dims.visible = dimsShown;
        const source = state.renderer.domElement;
        const canvas = document.createElement("canvas");
        canvas.width = source.width;
        canvas.height = source.height;
        const context = canvas.getContext("2d");
        if (!context) return source.toDataURL("image/jpeg", 0.86);
        context.drawImage(source, 0, 0);
        // Подписи деталей рисуем прямо на картинке шага.
        const scale = source.width / source.getBoundingClientRect().width;
        context.font = `600 ${Math.round(17 * scale)}px sans-serif`;
        context.textAlign = "center";
        context.textBaseline = "middle";
        const seen = new Set<string>();
        const points = options?.labels === false ? [] : state.labelPoints();
        for (const point of points) {
          if (!point.visible || !point.text) continue;
          // Одинаковые полки подписываем один раз.
          const key = `${point.text}|${Math.round(point.x / 40)}|${Math.round(point.y / 40)}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const x = point.x * scale;
          const y = point.y * scale;
          const width = context.measureText(point.text).width + 14 * scale;
          const height = 26 * scale;
          context.fillStyle = "rgba(255,255,255,0.92)";
          context.beginPath();
          context.roundRect(
            x - width / 2,
            y - height / 2,
            width,
            height,
            height / 2,
          );
          context.fill();
          context.fillStyle = "#2b241d";
          context.fillText(point.text, x, y);
        }
        return canvas.toDataURL("image/jpeg", 0.86);
      },
    };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef]);

  const closeUp = (kind: "hinge" | "runner") => {
    const state = stateRef.current;
    const point = layer.current?.targets.get(kind);
    if (!state || !point) return;
    setSeeThrough(true);
    state.controls.maxPolarAngle = Math.PI - 0.05;
    state.controls.target.copy(point);
    state.camera.position.copy(point).add(kind === "hinge"
      ? new THREE.Vector3(0.21, 0.065, 0.27)
      : new THREE.Vector3(-0.16, -0.34, 0.20));
    state.controls.update();
    state.render();
  };

  const view = (direction: "front" | "angle") => {
    const state = stateRef.current;
    if (!state) return;
    const vector =
      direction === "front"
        ? new THREE.Vector3(0, presentation ? 0 : 0.08, 1)
        : new THREE.Vector3(...(viewDirection ?? DEFAULT_VIEW));
    if (inspection && state.meshes.length) {
      const bounds = new THREE.Box3().setFromObject(state.furniture);
      state.controls.target.copy(bounds.getCenter(new THREE.Vector3()));
      const half = state.camera.fov * Math.PI / 360;
      const limit = Math.atan(Math.tan(half) * Math.min(1, state.camera.aspect));
      const radius = bounds.getSize(new THREE.Vector3()).length() / 2;
      state.camera.position.copy(state.controls.target);
      state.camera.position.z += presentation
        ? fitDistance(bounds.getSize(new THREE.Vector3()), vector, state.camera, dimensions ? 1.4 : 1.21)
        : radius / Math.sin(limit) + 0.2;
    }
    const distance = state.camera.position.distanceTo(state.controls.target);
    state.camera.position.copy(
      state.controls.target
        .clone()
        .add(vector.normalize().multiplyScalar(distance)),
    );
    state.controls.update();
    state.render();
  };

  return (
    <div
      className={cn(
        expanded
          ? "fixed inset-0 z-[85] bg-[#f3f0ea]"
          : "relative overflow-hidden",
        !expanded && className,
      )}
    >
      <div ref={hostRef} className="absolute inset-0" />
      <div
        ref={labelsRef}
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 overflow-hidden",
          !labels && "hidden",
        )}
      />
      <div
        ref={dimsRef}
        aria-hidden
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        {[0, 1, 2].map((item) => (
          <span
            key={item}
            style={{ display: "none" }}
            className="absolute top-0 left-0 rounded-full bg-[#2b241d] px-2 py-0.5 text-[12px] font-semibold whitespace-nowrap text-white tabular-nums shadow-sm"
          />
        ))}
      </div>
      {failed ? (
        <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-[var(--muted)]">
          Браузер не показывает 3D. Размеры и детали ниже посчитаны верно.
        </p>
      ) : null}
      <div className="absolute top-3 left-3 flex gap-2">
        <button
          type="button"
          onClick={() => view("angle")}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/90 px-3 text-[13px] font-medium shadow-sm"
        >
          <Box className="size-4" /> {presentation ? "Общий вид" : "3D"}
        </button>
        <button
          type="button"
          onClick={() => view("front")}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/90 px-3 text-[13px] font-medium shadow-sm"
        >
          <MoveHorizontal className="size-4" /> <span className="max-sm:sr-only">Спереди</span>
        </button>
        {onPlan && (
          <button
            type="button"
            aria-label="2D-план с размерами"
            onClick={onPlan}
            className="inline-flex h-9 items-center rounded-full bg-white/90 px-3 text-[13px] font-medium shadow-sm"
          >
            2D<span className="max-sm:hidden">-план</span>
          </button>
        )}
        {showDimensions !== undefined ? (
          <button
            type="button"
            aria-pressed={dimsOn}
            onClick={() => setDimsOn((current) => !current)}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium shadow-sm",
              dimsOn ? "bg-[#2b241d] text-white" : "bg-white/90",
            )}
          >
            <Ruler className="size-4" />
            <span className="max-sm:sr-only">Размеры</span>
          </button>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => setExpanded((current) => !current)}
        aria-label={expanded ? "Свернуть" : "На весь экран"}
        className="absolute top-3 right-3 flex size-9 items-center justify-center rounded-full bg-white/90 shadow-sm"
      >
        {expanded ? (
          <Minimize2 className="size-4" />
        ) : (
          <Maximize2 className="size-4" />
        )}
      </button>
      <select
        aria-label="Освещение модели"
        value={light}
        onChange={(event) => setLight(event.target.value as keyof typeof lighting)}
        className="absolute top-14 right-3 h-8 rounded-full bg-white/90 px-2 text-xs font-medium text-[#2b241d] shadow-sm"
      >
        {Object.entries(lighting).map(([key, preset]) => (
          <option key={key} value={key}>{preset.title}</option>
        ))}
      </select>
      {inspection && !failed && boxes.length > 0 ? (
        <details className="absolute top-14 left-3 z-10 max-h-[70%] max-w-[calc(100%-1.5rem)] overflow-auto rounded-2xl bg-white/95 text-xs text-[#2b241d] shadow-sm">
          <summary className="cursor-pointer px-3 py-2 font-semibold">Внутри</summary>
          <div className="grid w-52 gap-2 px-3 pb-3">
            <label className="flex gap-2">
              <input type="checkbox" checked={seeThrough} onChange={(e) => setSeeThrough(e.target.checked)} />
              Прозрачный корпус
            </label>
            {seeThrough && (
              <label className="grid gap-1">
                Плотность плит · {opacity}%
                <input type="range" min={5} max={80} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} />
              </label>
            )}
            <label className="flex gap-2">
              <input type="checkbox" disabled={!holeCount} checked={drilling && holeCount > 0}
                onChange={(e) => { setDrilling(e.target.checked); if (e.target.checked) setSeeThrough(true); }} />
              {holeCount ? `Присадка · ${holeCount}` : "Нет данных присадки"}
            </label>
            {drilling && holeCount > 0 && (
              <div className="flex flex-wrap gap-2">
                <span className="text-[#007abf]">● Пласть</span>
                <span className="text-[#b84d0b]">● Торец</span>
                <span className="text-[#a42eda]">● Ø30+</span>
              </div>
            )}
            {fittings.length > 0 && (
              <>
                <label className="flex gap-2">
                  <input type="checkbox" checked={hardware} onChange={(e) => setHardware(e.target.checked)} />
                  Фурнитура
                </label>
                <p className="leading-4 text-stone-600">{fittings.join(" · ")}. Показана схематично.</p>
                {hardware && boxes.some((b) => b.importedHinge || b.hinge && b.info?.drillHoles?.some((h) => h.diameter >= 30)) && (
                  <button type="button" className="rounded-xl border p-1.5" onClick={() => closeUp("hinge")}>Петля крупно</button>
                )}
                {hardware && boxes.some((b) => b.runner) && (
                  <button type="button" className="rounded-xl border p-1.5" onClick={() => closeUp("runner")}>Направляющая крупно</button>
                )}
                <button type="button" className="rounded-xl border p-1.5" onClick={() => view("angle")}>Общий вид</button>
              </>
            )}
          </div>
        </details>
      ) : null}
      {dimensionTool}
      {contacts?.length ? (
        <div className={cn("absolute left-3 z-10 w-80 max-w-[calc(100%-1.5rem)] rounded-xl border border-red-300 bg-white/95 px-3 py-2 text-xs leading-4 text-red-950 shadow-md", overlay ? "bottom-16" : "bottom-3")}>
          <div className="flex items-center justify-between gap-2">
            <span role="status" className="font-semibold text-red-700">Движение остановлено · {contacts.length}</span>
            <button type="button" className="rounded-lg bg-red-50 px-2 py-1 font-medium text-red-800 hover:bg-red-100" onClick={onResetMotion}>Закрыть всё</button>
          </div>
          <details>
            <summary className="cursor-pointer py-1 font-medium">Что мешает и как исправить</summary>
            <div className="max-h-32 divide-y divide-red-100 overflow-auto">
              {contacts.map((item, i) => (
                <div className="py-1.5" key={i}>
                  <p className="font-medium">{item.pair} · {item.at}% хода</p>
                  <p className="mt-1 text-stone-700">{item.advice}</p>
                </div>
              ))}
            </div>
          </details>
        </div>
      ) : null}
      {overlay ? (
        <div className="absolute right-0 bottom-0 left-0">{overlay}</div>
      ) : contacts?.length ? null : selected ? (
        <div className="pointer-events-none absolute right-3 bottom-3 left-3 rounded-xl bg-white/95 p-3 text-[13px] shadow-sm sm:right-auto sm:max-w-xs">
          <p className="font-semibold">{selected.name}</p>
          <p className="text-[var(--muted)]">{selected.length} × {selected.width} × {selected.thickness} мм</p>
          {selected.material ? (
            <p className="text-[var(--muted)]">{selected.material}</p>
          ) : null}
        </div>
      ) : (
        <p
          className={cn(
            "pointer-events-none absolute bottom-3 left-3 max-w-[90%] rounded-2xl bg-white/90 px-3 py-1 text-[12px] text-[#51483e]",
            // На телефоне подсказка закрывала бы цифру ширины.
            dimensions && "max-sm:hidden",
          )}
        >
          {hint}
        </p>
      )}
    </div>
  );
}
