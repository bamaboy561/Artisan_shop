import * as THREE from "three";

import type { ImportedDetail } from "@/features/services/cut-list-import";

import { MODEL_FILE } from "./model-file";
import type { BazisViewPanel, BazisViewProject } from "./project-view";

// 3D-модель мебели из SketchUp, Pro100 и других программ (.skp, .obj, .dae,
// .3ds, .fbx, .glb) → тот же проект, что из Базиса: детали-бруски с местом в
// изделии. По нему работают 3D, сборка по шагам и «Фото как в рендере», а
// калькулятор получает список деталей. Присадки, кромки и крепежа в таких
// файлах нет.

// Деталь из плиты: самая тонкая сторона 2–60 мм, две другие от 30 мм.
// Ручки, ножки и техника отсекаются.
const MIN_THICKNESS = 2;
const MAX_THICKNESS = 60;
const MIN_SIDE = 30;
// Ходовые толщины плит, мм: по ним выбираем единицы модели.
const COMMON_THICKNESS = [3, 4, 6, 8, 10, 12, 16, 18, 19, 22, 25, 28, 32, 38];

type Piece = {
  name: string;
  block: string;
  material: string;
  // Углы бруска в координатах модели: начало и три ребра.
  origin: THREE.Vector3;
  edges: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
};

// Единицы, которые формат задаёт сам: Collada (загрузчик уже перевёл
// в метры по <unit>) и glTF — метры. Для остальных угадываем.
function knownScale(file: File) {
  return /\.(dae|glb|gltf|skp)$/i.test(file.name) ? 1000 : null;
}

// Рабочий файл SketchUp больше этого в браузере не разбираем: вкладка
// может зависнуть.
const MAX_SKP_BYTES = 60 * 1024 * 1024;

// Рабочий файл SketchUp (.skp) читает открытая библиотека openskp (формат
// закрытый, библиотека восстановила его разбором файлов). Она отдаёт сцену
// в метрах с именами групп и компонентов; дальше модель идёт тем же путём,
// что .glb.
async function loadSketchUp(file: File): Promise<THREE.Object3D> {
  if (file.size > MAX_SKP_BYTES) throw new Error("skp-size");

  const [{ buildInstancedScene, toInstancedGLB }, { GLTFLoader }] =
    await Promise.all([
      import("openskp"),
      import("three/examples/jsm/loaders/GLTFLoader.js"),
    ]);
  const glb = toInstancedGLB(
    buildInstancedScene(new Uint8Array(await file.arrayBuffer()), {
      includeCurveSets: false,
      frontSideOnly: true,
    }),
  );
  const gltf = await new GLTFLoader().parseAsync(
    glb.buffer.slice(
      glb.byteOffset,
      glb.byteOffset + glb.byteLength,
    ) as ArrayBuffer,
    "",
  );

  // Загрузчик glTF делает имена уникальными («Полка_1», «Полка_2»).
  // Возвращаем имена из SketchUp: одинаковые детали идут одной строкой.
  gltf.scene.traverse((node) => {
    const original = node.userData?.name;
    if (typeof original === "string" && original) node.name = original;
  });

  // Служебный корень «ROOT» — не модуль и не название детали.
  const root =
    gltf.scene.children.length === 1 ? gltf.scene.children[0] : gltf.scene;
  gltf.scene.name = "";
  root.name = "";

  return root;
}

async function loadObject(file: File): Promise<THREE.Object3D> {
  const name = file.name.toLowerCase();

  if (name.endsWith(".skp")) return loadSketchUp(file);

  if (name.endsWith(".obj")) {
    const { OBJLoader } =
      await import("three/examples/jsm/loaders/OBJLoader.js");
    return new OBJLoader().parse(await file.text());
  }

  if (name.endsWith(".dae")) {
    const { ColladaLoader } =
      await import("three/examples/jsm/loaders/ColladaLoader.js");
    const result = new ColladaLoader().parse(await file.text(), "");
    if (!result?.scene) throw new Error("dae");
    return result.scene;
  }

  if (name.endsWith(".3ds")) {
    const { TDSLoader } =
      await import("three/examples/jsm/loaders/TDSLoader.js");
    return new TDSLoader().parse(await file.arrayBuffer(), "");
  }

  if (name.endsWith(".fbx")) {
    const { FBXLoader } =
      await import("three/examples/jsm/loaders/FBXLoader.js");
    return new FBXLoader().parse(await file.arrayBuffer(), "");
  }

  const { GLTFLoader } =
    await import("three/examples/jsm/loaders/GLTFLoader.js");
  const data = name.endsWith(".gltf")
    ? await file.text()
    : await file.arrayBuffer();
  const gltf = await new GLTFLoader().parseAsync(data, "");
  return gltf.scene;
}

function materialName(material: THREE.Material | THREE.Material[]) {
  const first = Array.isArray(material) ? material[0] : material;
  // SketchUp: «[Wood Cherry]» — материал из набора, «*1», «Material3» —
  // безымянная краска.
  const name = (first?.name || "")
    .replace(/_/g, " ")
    .replace(/^[<[](.*)[>\]]$/, "$1")
    .trim();

  return /^(\*|material|материал|color|цвет)?\s*\d*$/i.test(name) ? "" : name;
}

// Название детали: имя объекта, а если программа дала служебное
// («mesh_12», «Group#3») — имя группы выше.
function pieceName(mesh: THREE.Object3D) {
  const service =
    /^(mesh|object|group|node|geometry|instance|component|defaultobject|untitled)?[\s_#-]*\d*$/i;

  for (let node: THREE.Object3D | null = mesh; node; node = node.parent) {
    const name = node.name.replace(/_/g, " ").trim();
    if (name && !service.test(name)) return name;
  }

  return "Деталь";
}

// Блок (модуль) — верхняя группа под корнем модели.
function blockName(mesh: THREE.Object3D, root: THREE.Object3D) {
  let node: THREE.Object3D = mesh;

  while (node.parent && node.parent !== root) node = node.parent;

  return node === mesh ? "" : node.name.replace(/_/g, " ").trim();
}

// Один объект модели часто содержит несколько досок сразу (SketchUp,
// Pro100 сливают геометрию). Делим треугольники на связные куски: доска —
// замкнутый брусок, соседние треугольники одной доски делят ребро. Соседние
// доски могут касаться, поэтому склеиваем куски только по ребру, которое
// делят ровно два треугольника.
function splitPieces(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  const triangles = index ? index.count / 3 : position.count / 3;
  const vertexOf = (triangle: number, corner: number) =>
    index ? index.getX(triangle * 3 + corner) : triangle * 3 + corner;

  // Одинаковые точки — одна вершина. Допуск от размера объекта, а не в
  // единицах модели: в метрах 0,01 склеило бы стороны доски 3 мм.
  geometry.computeBoundingBox();
  const extent = geometry.boundingBox
    ? geometry.boundingBox.getSize(new THREE.Vector3()).length()
    : 1;
  const step = Math.max(extent * 1e-6, 1e-9);
  const keys = new Map<string, number>();
  const keyOf = (vertex: number) => {
    const key = [
      position.getX(vertex),
      position.getY(vertex),
      position.getZ(vertex),
    ]
      .map((value) => Math.round(value / step))
      .join(",");
    let id = keys.get(key);
    if (id === undefined) {
      id = keys.size;
      keys.set(key, id);
    }
    return id;
  };

  const parent = Array.from({ length: triangles }, (_, i) => i);
  const find = (value: number): number => {
    while (parent[value] !== value) {
      parent[value] = parent[parent[value]];
      value = parent[value];
    }
    return value;
  };
  // Ребро замкнутого бруска делят ровно два треугольника. Там, где две
  // доски касаются по ребру, у него четыре треугольника: такие рёбра не
  // склеивают.
  const edgeTriangles = new Map<string, number[]>();

  for (let triangle = 0; triangle < triangles; triangle += 1) {
    const ids = [0, 1, 2].map((corner) => keyOf(vertexOf(triangle, corner)));

    for (let side = 0; side < 3; side += 1) {
      const a = ids[side];
      const b = ids[(side + 1) % 3];
      const edge = a < b ? `${a}-${b}` : `${b}-${a}`;
      const list = edgeTriangles.get(edge) ?? [];
      list.push(triangle);
      edgeTriangles.set(edge, list);
    }
  }

  for (const list of edgeTriangles.values()) {
    if (list.length === 2) parent[find(list[0])] = find(list[1]);
  }

  // Материал треугольника: у объектов с несколькими материалами — группы.
  const materialOf = (triangle: number) => {
    const start = triangle * 3;
    const group = geometry.groups.find(
      (item) => start >= item.start && start < item.start + item.count,
    );
    return group?.materialIndex ?? 0;
  };

  const groups = new Map<number, number[]>();

  for (let triangle = 0; triangle < triangles; triangle += 1) {
    const root = find(triangle);
    const list = groups.get(root) ?? [];
    list.push(triangle);
    groups.set(root, list);
  }

  return [...groups.values()].map((list) => {
    const box = new THREE.Box3();
    const point = new THREE.Vector3();
    const votes = new Map<number, number>();

    for (const triangle of list) {
      const material = materialOf(triangle);
      votes.set(material, (votes.get(material) ?? 0) + 1);
      for (let corner = 0; corner < 3; corner += 1) {
        point.fromBufferAttribute(position, vertexOf(triangle, corner));
        box.expandByPoint(point);
      }
    }

    const material = [...votes.entries()].sort((x, y) => y[1] - x[1])[0][0];
    return { box, material };
  });
}

function collectPieces(root: THREE.Object3D) {
  const pieces: Piece[] = [];

  root.updateMatrixWorld(true);
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry?.getAttribute("position")) return;

    const parts = splitPieces(mesh.geometry);
    const materials = Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material];
    const own = pieceName(mesh);

    for (const { box, material } of parts) {
      if (box.isEmpty()) continue;
      const size = box.getSize(new THREE.Vector3());
      const corner = (x: number, y: number, z: number) =>
        new THREE.Vector3(
          box.min.x + x * size.x,
          box.min.y + y * size.y,
          box.min.z + z * size.z,
        ).applyMatrix4(mesh.matrixWorld);
      const origin = corner(0, 0, 0);

      pieces.push({
        // Несколько досок в одном объекте: объект — это модуль, названия
        // деталям дадим по их положению (см. guessName).
        name: parts.length > 1 ? "" : own,
        block:
          parts.length > 1 && own !== "Деталь" ? own : blockName(mesh, root),
        material: materialName(materials[material] ?? materials[0]),
        origin,
        edges: [
          corner(1, 0, 0).sub(origin),
          corner(0, 1, 0).sub(origin),
          corner(0, 0, 1).sub(origin),
        ],
      });
    }
  });

  return pieces;
}

// Единицы модели: миллиметры, сантиметры, метры или дюймы. Выбираем те,
// при которых изделие от 20 см до 10 м, а типичная толщина досок 3–40 мм.
function guessScale(pieces: Piece[]) {
  const bounds = new THREE.Box3();
  const thin: number[] = [];

  for (const piece of pieces) {
    bounds.expandByPoint(piece.origin);
    const far = piece.origin
      .clone()
      .add(piece.edges[0])
      .add(piece.edges[1])
      .add(piece.edges[2]);
    bounds.expandByPoint(far);
    thin.push(Math.min(...piece.edges.map((edge) => edge.length())));
  }

  thin.sort((a, b) => a - b);
  const typical = thin[Math.floor(thin.length / 2)] ?? 0;
  const size = bounds.getSize(new THREE.Vector3());
  const largest = Math.max(size.x, size.y, size.z);

  // Подходит несколько единиц (сантиметры и дюймы часто оба): берём ту, при
  // которой типичная доска ближе к ходовой толщине плиты.
  const plausible = [1, 10, 1000, 25.4].filter((factor) => {
    const total = largest * factor;
    const board = typical * factor;
    return total >= 200 && total <= 10_000 && board >= 3 && board <= 40;
  });
  const miss = (factor: number) =>
    Math.min(...COMMON_THICKNESS.map((mm) => Math.abs(typical * factor - mm)));

  if (plausible.length > 0) {
    return plausible.sort((a, b) => miss(a) - miss(b))[0];
  }

  for (const factor of [1, 10, 1000, 25.4]) {
    const total = largest * factor;
    if (total >= 200 && total <= 10_000) return factor;
  }

  return 1;
}

// Детали без своего названия (несколько досок в одном объекте модели)
// называем по положению в модуле: так работают подсказки сборки и кнопка
// «Без фасадов».
function nameByPlace(panels: BazisViewPanel[]) {
  const center = (panel: BazisViewPanel) => {
    const m = panel.box.matrix;
    const x = panel.box.sizeX / 2;
    const y = panel.box.sizeY / 2;
    const z = panel.thickness / 2;
    return [
      m[0] * x + m[1] * y + m[2] * z + m[3],
      m[4] * x + m[5] * y + m[6] * z + m[7],
      m[8] * x + m[9] * y + m[10] * z + m[11],
    ];
  };
  const blocks = new Map<string, { min: number[]; max: number[] }>();

  for (const panel of panels) {
    const point = center(panel);
    const bounds = blocks.get(panel.block) ?? {
      min: [Infinity, Infinity, Infinity],
      max: [-Infinity, -Infinity, -Infinity],
    };
    for (let axis = 0; axis < 3; axis += 1) {
      bounds.min[axis] = Math.min(bounds.min[axis], point[axis]);
      bounds.max[axis] = Math.max(bounds.max[axis], point[axis]);
    }
    blocks.set(panel.block, bounds);
  }

  for (const panel of panels) {
    if (panel.name) continue;
    const m = panel.box.matrix;
    const normal = [Math.abs(m[2]), Math.abs(m[6]), Math.abs(m[10])];
    const facing = normal.indexOf(Math.max(...normal));
    const point = center(panel);
    const bounds = blocks.get(panel.block)!;
    const near = (axis: number, side: "min" | "max") =>
      Math.abs(point[axis] - bounds[side][axis]) < 30;

    panel.name =
      facing === 0
        ? "Боковина"
        : facing === 1
          ? near(1, "min")
            ? "Дно"
            : near(1, "max")
              ? "Крышка"
              : "Полка"
          : panel.thickness <= 5
            ? "Задняя стенка"
            : near(2, "max")
              ? "Фасад"
              : "Стенка";
  }
}

const round = (value: number) => Math.round(value * 10) / 10;

// В калькуляторе файл читают и импорт, и превью. Разбираем его один раз.
// Геометрия остаётся только в браузере, вне JSON заказа и данных GibLab.
const imports = new WeakMap<File, Promise<BazisViewProject>>();
const originals = new WeakMap<BazisViewProject, THREE.Object3D>();

export function originalOf(project: BazisViewProject) {
  return originals.get(project);
}

export function readModelProject(file: File): Promise<BazisViewProject> {
  const cached = imports.get(file);
  if (cached) return cached;
  const pending = parseModel(file).catch((error: unknown) => {
    imports.delete(file);
    throw error;
  });
  imports.set(file, pending);
  return pending;
}

async function parseModel(file: File): Promise<BazisViewProject> {
  const root = await loadObject(file);
  const pieces = collectPieces(root);

  if (pieces.length === 0) {
    throw new Error("В модели не нашли деталей.");
  }

  const scale = knownScale(file) ?? guessScale(pieces);
  const materials: string[] = [];
  const panels: BazisViewPanel[] = [];

  for (const piece of pieces) {
    const lengths = piece.edges.map((edge) => edge.length() * scale);
    // Ось толщины — самое короткое ребро, длина — самое длинное.
    const order = [0, 1, 2].sort((a, b) => lengths[b] - lengths[a]);
    const [long, short, thick] = order;
    const thickness = round(lengths[thick]);

    if (
      thickness < MIN_THICKNESS ||
      thickness > MAX_THICKNESS ||
      lengths[short] < MIN_SIDE
    ) {
      continue;
    }

    const material = `${piece.material || "Плита"} ${thickness} мм`;
    let materialIndex = materials.indexOf(material);
    if (materialIndex < 0) {
      materialIndex = materials.length;
      materials.push(material);
    }

    const axis = (index: number) => piece.edges[index].clone().normalize();
    const ex = axis(long);
    const ey = axis(short);
    const ez = axis(thick);
    const origin = piece.origin.clone().multiplyScalar(scale);
    const length = round(lengths[long]);
    const width = round(lengths[short]);

    panels.push({
      name: piece.name,
      position: String(panels.length + 1),
      material: materialIndex,
      thickness,
      length,
      width,
      edgedLengthSides: 0,
      edgedWidthSides: 0,
      edgeMaterial: "",
      complexContour: false,
      textured: false,
      block: piece.block,
      blockId: piece.block || undefined,
      box: {
        x: 0,
        y: 0,
        sizeX: length,
        sizeY: width,
        lengthAlongX: true,
        matrix: [
          ex.x,
          ey.x,
          ez.x,
          origin.x,
          ex.y,
          ey.y,
          ez.y,
          origin.y,
          ex.z,
          ey.z,
          ez.z,
          origin.z,
        ],
      },
    });
  }

  nameByPlace(panels);

  if (panels.length === 0) {
    throw new Error(
      "В модели нет деталей из плиты: проверьте, что доски сохранены объёмными, а не плоскими.",
    );
  }

  const project: BazisViewProject = {
    orderName: file.name.replace(MODEL_FILE, ""),
    materials,
    panels,
    hardware: [],
  };
  // Сохраняем исходную иерархию, включая ножки, ручки и встроенные текстуры.
  // Единицы сцены конструктора — метры. Не меняем матрицы деталей.
  const group = new THREE.Group();
  group.scale.setScalar(scale / 1000);
  group.add(root);
  originals.set(project, group);
  return project;
}

// Список деталей для калькулятора: одинаковые детали одной строкой.
export function modelProjectDetails(
  project: BazisViewProject,
): ImportedDetail[] {
  const rows = new Map<string, ImportedDetail>();

  for (const panel of project.panels) {
    const material = project.materials[panel.material];
    const key = `${panel.name}|${panel.length}|${panel.width}|${panel.thickness}|${material}`;
    const row = rows.get(key);

    if (row) {
      row.quantity += 1;
    } else {
      rows.set(key, {
        title: panel.name,
        length: Math.round(panel.length),
        width: Math.round(panel.width),
        quantity: 1,
        edgedSides: [],
        thicknessMm: panel.thickness,
        material,
      });
    }
  }

  return [...rows.values()];
}
