import * as THREE from "three";

import {
  contourGeometry,
  fitDistance,
} from "@/features/constructor/panel-view";
import { surface, SWATCH_MM } from "@/features/constructor/surface";
import { guessDecorColor } from "@/features/bazis/decor-color";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { inspectionLayer } from "@/features/constructor/inspection";
import { previewMotions } from "@/features/bazis/preview-motion";
import {
  toViewerBoxes,
  type BazisViewPanel,
} from "@/features/bazis/project-view";

// Сцена для фото изделия «как в рендере»: детали из Базиса с материалами
// по названию декора, комната (пол, стена), свет из окна, солнце и мягкий
// заполняющий свет. Ту же сцену считает трассировщик лучей, поэтому всё
// здесь — обычные материалы three.js без своих шейдеров.

const MM = 0.001;
const FRONT = /фасад|двер|фронт/i;

type Look = {
  color: THREE.Color;
  wood: boolean;
  stone: boolean;
};

const WOOD =
  /дуб|орех|ясень|бук|кл[её]н|сосна|берез|вяз|ольх|венге|тик|акаци|сонома|вишн|груш|яблон|махагон|зебрано|oak|walnut|ash|wood|древес|шпон/;
const STONE = /бетон|цемент|камень|мрамор|гранит|сланец|stone|marble|лофт/;

function lookOf(name: string, thickness: number): Look {
  const text = name.toLowerCase();
  const rgb = guessDecorColor(name);
  const back = thickness <= 5 || /хдф|двп/.test(text);
  const wood = !back && WOOD.test(text);
  const stone = !back && !wood && STONE.test(text);
  const fallback = back
    ? [226, 222, 214]
    : wood
      ? [196, 160, 116]
      : [236, 234, 228];
  const color = new THREE.Color().setRGB(
    ...((rgb ?? fallback).map((value) => value / 255) as [
      number,
      number,
      number,
    ]),
    THREE.SRGBColorSpace,
  );

  return {
    color,
    wood,
    stone,
  };
}

function seeded(seed: number) {
  let value = seed;

  return () => {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
}

// Текстура дерева на 1 м: волокна вдоль оси U, оттенок от цвета декора.
// Рисуется на холсте, чтобы не тянуть картинки и не упираться в CORS.
function woodTexture(color: THREE.Color, seed: number) {
  const width = 1024;
  const height = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  const random = seeded(seed);
  const base = color.clone().convertLinearToSRGB();
  const [r, g, b] = [base.r * 255, base.g * 255, base.b * 255];

  context.fillStyle = `rgb(${r}, ${g}, ${b})`;
  context.fillRect(0, 0, width, height);

  // Широкие полосы оттенка: доски в плите шпона/ЛДСП.
  for (let band = 0; band < 7; band += 1) {
    const y = random() * height;
    const size = 40 + random() * 160;
    const shade = random() > 0.5 ? 255 : 0;
    context.fillStyle = `rgba(${shade}, ${shade}, ${shade}, ${0.025 + random() * 0.04})`;
    context.fillRect(0, y, width, size);
  }

  // Волокна: длинные тонкие волнистые линии вдоль U.
  for (let line = 0; line < 420; line += 1) {
    const y = random() * height;
    const dark = random() > 0.25;
    context.strokeStyle = dark
      ? `rgba(${r * 0.45}, ${g * 0.38}, ${b * 0.32}, ${0.05 + random() * 0.16})`
      : `rgba(255, 246, 228, ${0.04 + random() * 0.08})`;
    context.lineWidth = 0.4 + random() * (dark ? 2.2 : 1.2);
    context.beginPath();
    context.moveTo(0, y);
    const waves = 3 + Math.floor(random() * 4);
    const amplitude = 2 + random() * 10;

    for (let step = 1; step <= waves; step += 1) {
      const x = (width * step) / waves;
      context.quadraticCurveTo(
        x - width / waves / 2,
        y + (random() - 0.5) * amplitude * 2,
        x,
        y + (random() - 0.5) * amplitude,
      );
    }

    context.stroke();
  }

  // Поры: короткие штрихи.
  for (let pore = 0; pore < 2600; pore += 1) {
    const x = random() * width;
    const y = random() * height;
    context.fillStyle = `rgba(${r * 0.35}, ${g * 0.3}, ${b * 0.25}, ${0.12 + random() * 0.2})`;
    context.fillRect(x, y, 3 + random() * 9, 0.8);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

function stoneTexture(color: THREE.Color, seed: number) {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d")!;
  const random = seeded(seed);
  const base = color.clone().convertLinearToSRGB();
  const [r, g, b] = [base.r * 255, base.g * 255, base.b * 255];

  context.fillStyle = `rgb(${r}, ${g}, ${b})`;
  context.fillRect(0, 0, size, size);

  for (let spot = 0; spot < 900; spot += 1) {
    const shade = random() > 0.5 ? 255 : 0;
    context.fillStyle = `rgba(${shade}, ${shade}, ${shade}, ${random() * 0.06})`;
    context.beginPath();
    context.arc(
      random() * size,
      random() * size,
      2 + random() * 26,
      0,
      Math.PI * 2,
    );
    context.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

// Паркет: доски 180 мм, светлый дуб. Холст — 1,44 × 1,44 м.
function parquetTexture() {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d")!;
  const boards = 8;
  const width = size / boards;
  const random = seeded(7);

  for (let board = 0; board < boards; board += 1) {
    const joint = random() * size;

    for (const [from, to] of [
      [0, joint],
      [joint, size],
    ]) {
      const tone = 156 + random() * 14;
      context.fillStyle = `rgb(${tone}, ${tone - 34}, ${tone - 70})`;
      context.fillRect(board * width, from, width, to - from);

      for (let line = 0; line < 30; line += 1) {
        const x = board * width + random() * width;
        context.strokeStyle = `rgba(96, 64, 34, ${0.05 + random() * 0.09})`;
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

      context.fillStyle = "rgba(70, 46, 26, 0.5)";
      context.fillRect(board * width, from, width, 1.5);
    }

    context.fillStyle = "rgba(70, 46, 26, 0.55)";
    context.fillRect(board * width, 0, 1.5, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

// Студийное окружение в виде панорамы (её понимает и трассировщик):
// светлый потолок, тёплый отражённый свет снизу и два софтбокса для бликов.
function studioEnvironment() {
  const width = 256;
  const height = 128;
  const data = new Float32Array(width * height * 4);

  for (let row = 0; row < height; row += 1) {
    // v = 0 — верх панорамы (зенит), 1 — надир.
    const v = row / (height - 1);
    const theta = v * Math.PI;
    const up = Math.cos(theta);

    for (let column = 0; column < width; column += 1) {
      const phi = (column / width) * Math.PI * 2;
      let r = 0.55 + 0.35 * Math.max(up, 0);
      let g = 0.54 + 0.34 * Math.max(up, 0);
      let b = 0.52 + 0.33 * Math.max(up, 0);

      if (up < 0) {
        // Пол отражает тёплый свет.
        const k = Math.min(1, -up * 2);
        r = r * (1 - k) + 0.42 * k;
        g = g * (1 - k) + 0.34 * k;
        b = b * (1 - k) + 0.26 * k;
      }

      // Софтбоксы: большой сверху-спереди и узкий сбоку.
      const box = (
        centerPhi: number,
        centerTheta: number,
        w: number,
        h: number,
        power: number,
      ) => {
        let d = Math.abs(phi - centerPhi);
        d = Math.min(d, Math.PI * 2 - d);
        const inside = d < w && Math.abs(theta - centerTheta) < h;
        return inside ? power : 0;
      };
      const light =
        box(Math.PI * 0.5, 0.75, 0.6, 0.28, 5) +
        box(Math.PI * 1.15, 1.35, 0.18, 0.4, 3.5);

      const index = (row * width + column) * 4;
      data[index] = r + light;
      data[index + 1] = g + light;
      data[index + 2] = b + light * 0.96;
      data[index + 3] = 1;
    }
  }

  const texture = new THREE.DataTexture(
    data,
    width,
    height,
    THREE.RGBAFormat,
    THREE.FloatType,
  );
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Брусок детали: 8 углов из матрицы Базиса, у каждой грани свои UV в
// метрах, ось U — вдоль волокон (длины детали).
function panelGeometry(panel: BazisViewPanel, uvScale = 1) {
  const { box, thickness } = panel;
  const m = box.matrix;
  const world = (x: number, y: number, z: number) =>
    new THREE.Vector3(
      (m[0] * x + m[1] * y + m[2] * z + m[3]) * MM,
      (m[4] * x + m[5] * y + m[6] * z + m[7]) * MM,
      (m[8] * x + m[9] * y + m[10] * z + m[11]) * MM,
    );
  const x0 = box.x;
  const x1 = box.x + box.sizeX;
  const y0 = box.y;
  const y1 = box.y + box.sizeY;
  const z0 = 0;
  const z1 = thickness;
  // Грань: 4 угла в локальных координатах детали (против часовой снаружи).
  const faces: Array<[number, number, number][]> = [
    [
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ],
    [
      [x1, y0, z0],
      [x0, y0, z0],
      [x0, y1, z0],
      [x1, y1, z0],
    ],
    [
      [x1, y0, z1],
      [x1, y0, z0],
      [x1, y1, z0],
      [x1, y1, z1],
    ],
    [
      [x0, y0, z0],
      [x0, y0, z1],
      [x0, y1, z1],
      [x0, y1, z0],
    ],
    [
      [x0, y1, z1],
      [x1, y1, z1],
      [x1, y1, z0],
      [x0, y1, z0],
    ],
    [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y0, z1],
      [x0, y0, z1],
    ],
  ];
  const along = box.lengthAlongX ? 0 : 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indexes: number[] = [];
  // Все фасады берут образец в одном масштабе. Смещение зависит от
  // положения детали и не меняется при скрытии соседних деталей.
  const offset = (panel.box.matrix[3] + panel.box.matrix[7] * 1.7) * MM;
  const startU = [x0, y0][along];
  const startV = [x0, y0][1 - along];

  for (const face of faces) {
    const start = positions.length / 3;
    // Если в грани нет оси волокон (торец поперёк), U идёт по толщине.
    for (const corner of face) {
      const point = world(...corner);
      positions.push(point.x, point.y, point.z);
      const u = (corner[along] - startU) * MM;
      const v = (corner[1 - along] - startV) * MM + corner[2] * MM;
      uvs.push((u + offset) * uvScale, v * uvScale);
    }
    indexes.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indexes);

  // Матрица Базиса бывает зеркальной: тогда грани вывернуты, переворачиваем.
  const det = new THREE.Matrix3()
    .set(m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10])
    .determinant();

  if (det < 0) {
    const index = geometry.getIndex()!;
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, a);
    }
  }

  geometry.computeVertexNormals();
  return geometry;
}

export type RenderScene = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  target: THREE.Vector3;
  dispose: () => void;
};

export function buildRenderScene(
  panels: BazisViewPanel[],
  materialNames: string[],
  aspect: number,
  hidden: Set<number> = new Set(),
  // Фото декоров из каталога по номеру материала (уже повёрнутые волокнами
  // вдоль U, см. decorPhotoTexture).
  photos: Map<number, THREE.Texture> = new Map(),
  previewColors?: number[][],
): RenderScene {
  const scene = new THREE.Scene();
  const disposables: Array<{ dispose: () => void }> = [];
  const materials = new Map<string, THREE.MeshPhysicalMaterial>();
  const furniture = new THREE.Group();

  const materialFor = (panel: BazisViewPanel) => {
    const name = materialNames[panel.material] ?? "";
    const key = `${panel.material}|${panel.thickness <= 5 ? "thin" : "board"}`;
    const known = materials.get(key);
    if (known) return known;

    const look = lookOf(name, panel.thickness);
    const rgb = previewColors?.[panel.material];
    if (rgb)
      look.color.setRGB(
        rgb[0] / 255,
        rgb[1] / 255,
        rgb[2] / 255,
        THREE.SRGBColorSpace,
      );
    const material = new THREE.MeshPhysicalMaterial({
      color: look.wood || look.stone ? 0xffffff : look.color,
      ...surface(name),
      side: THREE.DoubleSide,
    });

    const photo = photos.get(panel.material);

    if (photo) {
      material.color.set(0xffffff);
      material.map = photo;
    } else if (look.wood) {
      material.map = woodTexture(look.color, 11 + materials.size * 7);
      disposables.push(material.map);
    } else if (look.stone) {
      material.map = stoneTexture(look.color, 5 + materials.size * 3);
      disposables.push(material.map);
    }

    materials.set(key, material);
    disposables.push(material);
    return material;
  };

  panels.forEach((panel, index) => {
    if (hidden.has(index)) return;
    const b = panel.box;
    const shape =
      previewColors &&
      contourGeometry(
        {
          ...b,
          thickness: panel.thickness,
          tone: panel.material,
          grooves: panel.grooves,
          outline: panel.outline,
          cutouts: panel.cutouts,
        },
        MM,
      );
    const geometry =
      shape ||
      panelGeometry(panel, photos.has(panel.material) ? 1000 / SWATCH_MM : 1);
    disposables.push(geometry);
    const mesh = new THREE.Mesh(geometry, materialFor(panel));
    if (shape) {
      const pos = shape.getAttribute("position");
      const uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
      const scale = photos.has(panel.material) ? 1000 / SWATCH_MM : 1;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i),
          y = pos.getY(i);
        uv.setXY(
          i,
          (b.lengthAlongX ? x : y) * scale,
          (b.lengthAlongX ? y : x) * scale,
        );
      }
      shape.setAttribute("uv", uv);
      const m = b.matrix;
      mesh.matrixAutoUpdate = false;
      mesh.matrixWorldNeedsUpdate = true;
      mesh.matrix
        .set(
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
        )
        .multiply(
          new THREE.Matrix4().makeTranslation(
            (b.x + b.sizeX / 2) * MM,
            (b.y + b.sizeY / 2) * MM,
            (panel.thickness / 2) * MM,
          ),
        );
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    furniture.add(mesh);
  });

  if (previewColors) {
    // Трассировщику нужны обычные треугольники вместо InstancedMesh.
    const project = {
      panels,
      materials: materialNames,
      hardware: [],
      orderName: "",
    };
    const motions = previewMotions(project);
    const layer = inspectionLayer();
    layer.update(
      toViewerBoxes(project).flatMap((box) => {
        const door = motions.get(box.index);
        return door?.kind === "door" && !hidden.has(box.index)
          ? [{ ...box, importedHinge: door }]
          : [];
      }),
      true,
      false,
    );
    const groups = new Map<number, THREE.BufferGeometry[]>();
    const transform = new THREE.Matrix4(),
      color = new THREE.Color();
    layer.root.traverse((item) => {
      if (!(item instanceof THREE.InstancedMesh)) return;
      for (let i = 0; i < item.count; i++) {
        item.getMatrixAt(i, transform);
        item.getColorAt(i, color);
        const key = color.getHex();
        const pieces = groups.get(key) ?? [];
        pieces.push(
          item.geometry.clone().applyMatrix4(transform).scale(MM, MM, MM),
        );
        groups.set(key, pieces);
      }
    });
    layer.dispose();
    groups.forEach((pieces, color) => {
      const geometry = mergeGeometries(pieces);
      pieces.forEach((g) => g.dispose());
      if (!geometry) return;
      const metal = new THREE.MeshStandardMaterial({
        color,
        metalness: 0.68,
        roughness: 0.32,
      });
      const mesh = new THREE.Mesh(geometry, metal);
      mesh.castShadow = true;
      furniture.add(mesh);
      disposables.push(geometry, metal);
    });
  }
  scene.add(furniture);

  const bounds = new THREE.Box3().setFromObject(furniture);
  if (bounds.isEmpty())
    bounds.set(new THREE.Vector3(), new THREE.Vector3(1, 1, 1));
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());

  // Где у изделия лицо: фасады дальше от стены, чем середина корпуса.
  // Сцену строим «лицом к +Z», поэтому изделие задом наперёд разворачиваем.
  const frontZ = panels
    .filter((panel) => FRONT.test(panel.name))
    .map((panel) => panel.box.matrix[11] * MM);
  if (frontZ.length > 0 && !previewColors) {
    const average = frontZ.reduce((sum, z) => sum + z, 0) / frontZ.length;
    if (average < center.z) {
      furniture.rotation.y = Math.PI;
      furniture.position.set(center.x * 2, 0, center.z * 2);
      furniture.updateMatrixWorld(true);
      bounds.setFromObject(furniture);
    }
  }
  const floorY = bounds.min.y;
  const backZ = bounds.min.z;

  // Пол и стена позади изделия.
  const parquet = parquetTexture();
  parquet.repeat.set(1 / 1.44, 1 / 1.44);
  disposables.push(parquet);
  const floorMaterial = new THREE.MeshPhysicalMaterial({
    map: parquet,
    roughness: 0.5,
    clearcoat: 0.3,
    clearcoatRoughness: 0.35,
  });
  const floorSize = Math.max(size.x, size.z) + (previewColors ? 16 : 8);
  const floorGeometry = new THREE.PlaneGeometry(floorSize, floorSize);
  const uv = floorGeometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, uv.getX(i) * floorSize, uv.getY(i) * floorSize);
  }
  const floor = new THREE.Mesh(floorGeometry, floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(
    center.x,
    floorY - 0.0005,
    center.z + floorSize / 2 - size.z / 2 - 0.05,
  );
  floor.receiveShadow = true;
  scene.add(floor);

  const wallMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color().setRGB(0.9, 0.87, 0.83, THREE.SRGBColorSpace),
    roughness: 0.92,
  });
  const wallHeight = previewColors ? size.y + 6 : Math.max(2.7, size.y + 0.4);
  const wallGeometry = new THREE.PlaneGeometry(floorSize, wallHeight);
  const wall = new THREE.Mesh(wallGeometry, wallMaterial);
  wall.position.set(center.x, floorY + wallHeight / 2, backZ - 0.002);
  wall.receiveShadow = true;
  scene.add(wall);
  disposables.push(floorGeometry, floorMaterial, wallGeometry, wallMaterial);

  // Мягкий свет комнаты (как HDRI в Corona) + окно слева + тёплое солнце.
  const environment = studioEnvironment();
  scene.environment = environment;
  scene.environmentIntensity = 0.45;
  scene.background = new THREE.Color().setRGB(
    0.95,
    0.94,
    0.92,
    THREE.SRGBColorSpace,
  );
  disposables.push(environment);

  const windowLight = new THREE.RectAreaLight(0xeef3ff, 6, 1.6, 1.4);
  windowLight.position.set(
    bounds.min.x - 1.2,
    floorY + 1.7,
    center.z + size.z + 1.4,
  );
  windowLight.lookAt(center.x, floorY + 0.8, center.z);
  scene.add(windowLight);

  const sun = new THREE.DirectionalLight(0xffdcae, 4.2);
  sun.position.set(center.x - 2.6, floorY + 4.2, center.z + 3.2);
  sun.target.position.copy(center);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 6;
  const reach = Math.max(size.x, size.y, size.z) + 2;
  Object.assign(sun.shadow.camera, {
    left: -reach,
    right: reach,
    top: reach,
    bottom: -reach,
    near: 0.1,
    far: 20,
  });
  scene.add(sun, sun.target);

  // Камера: три четверти слева спереди, на уровне глаз, изделие целиком.
  const camera = new THREE.PerspectiveCamera(36, aspect, 0.05, 60);
  const target = new THREE.Vector3(center.x, floorY + size.y * 0.48, center.z);
  const direction = new THREE.Vector3(-0.38, 0.16, 1).normalize();
  const radius = Math.max(size.x / Math.min(aspect, 1.6), size.y) / 2;
  const distance = (radius / Math.tan(THREE.MathUtils.degToRad(36) / 2)) * 1.12;
  camera.position
    .copy(target)
    .addScaledVector(
      direction,
      previewColors
        ? fitDistance(size, direction, camera, 1.16)
        : distance + size.z / 2,
    );
  camera.lookAt(target);

  return {
    scene,
    camera,
    target,
    dispose: () => disposables.forEach((item) => item.dispose()),
  };
}

// Фото декора с сайта (через оптимизатор картинок Next: тот же домен, без
// CORS). На фото волокна обычно вертикальные, а у нас ось U идёт вдоль
// волокон, поэтому поворачиваем на 90°, если фото не шире своей высоты.
// Качество только 75: другое Next 16 без images.qualities не пускает (400).
export function decorPhotoUrl(url: string) {
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  return `/_next/image?url=${encodeURIComponent(url)}&w=1080&q=75`;
}

export async function loadDecorPhoto(url: string): Promise<THREE.Texture> {
  const image = new Image();
  image.decoding = "async";
  image.src = decorPhotoUrl(url);
  await image.decode();

  const vertical = image.naturalHeight >= image.naturalWidth;
  const canvas = document.createElement("canvas");
  canvas.width = vertical ? image.naturalHeight : image.naturalWidth;
  canvas.height = vertical ? image.naturalWidth : image.naturalHeight;
  const context = canvas.getContext("2d")!;

  if (vertical) {
    context.translate(canvas.width, 0);
    context.rotate(Math.PI / 2);
  }
  context.drawImage(image, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.MirroredRepeatWrapping;
  texture.wrapT = THREE.MirroredRepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}
