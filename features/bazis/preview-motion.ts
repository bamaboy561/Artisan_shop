import {
  isFrontPanel,
  type BazisViewPanel,
  type BazisViewProject,
} from "./project-view";
import type { BazisHole } from "@/lib/bazis-b3d";

export type DoorMotion = {
  kind: "door";
  id: number;
  right: boolean;
  pivot: number;
  face: number;
  direction: number;
  names: string[];
  cups: BazisHole[];
  mounts: Map<number, number[]>;
};
export type DrawerMotion = { kind: "drawer"; id: number; travel: number[] };
export type Motion = DoorMotion | DrawerMotion;

function world(m: number[], x: number, y: number, z: number) {
  return [0, 4, 8].map(
    (i) => m[i] * x + m[i + 1] * y + m[i + 2] * z + m[i + 3],
  );
}
function center(p: BazisViewPanel) {
  const b = p.box;
  return world(b.matrix, b.x + b.sizeX / 2, b.y + b.sizeY / 2, p.thickness / 2);
}
function dot(a: number[], b: number[]) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

// Идентификатор связывает чашку с креплением на соседней стойке.
// Отверстия под выпрямитель тоже бывают Ø35, их нельзя считать петлями.
export function previewMotions(project: BazisViewProject) {
  const motions = new Map<number, Motion>();
  const mounts = new Map<number, number[][]>();
  const drawers = new Map<string, number[]>();
  const { panels } = project;
  panels.forEach((p, i) => {
    if (p.blockId && /ящик|шухляд|drawer/i.test(p.block)) {
      const items = drawers.get(p.blockId) ?? [];
      items.push(i);
      drawers.set(p.blockId, items);
    }
    if (isFrontPanel(p)) return;
    for (const h of p.drillHoles ?? []) {
      if (!h.fitting || h.kind !== "face") continue;
      const list = mounts.get(h.fitting.id) ?? [];
      list.push(world(p.box.matrix, h.x, h.y, h.z));
      mounts.set(h.fitting.id, list);
    }
  });
  panels.forEach((p, id) => {
    const b = p.box;
    if (!isFrontPanel(p) || Math.abs(b.matrix[5]) < 0.98) return;
    const cups = (p.drillHoles ?? []).filter(
      (h) =>
        h.fitting &&
        h.kind === "face" &&
        h.diameter >= 24 &&
        h.diameter <= 42 &&
        Math.abs(h.dz) > 0.98,
    );
    if (!cups.length) return;
    const right = cups[0].x > b.x + b.sizeX / 2,
      pivot = b.x + (right ? b.sizeX : 0);
    const direction = Math.sign(cups[0].dz);
    if (
      cups.some(
        (h) => Math.abs(h.x - pivot) > 50 || Math.sign(h.dz) !== direction,
      )
    )
      return;
    const anchors = new Map<number, number[]>();
    for (const h of cups) {
      const key = h.fitting!.id;
      const points = mounts.get(key);
      if (points?.length)
        anchors.set(
          key,
          [0, 1, 2].map(
            (k) => points.reduce((sum, v) => sum + v[k], 0) / points.length,
          ),
        );
    }
    motions.set(id, {
      kind: "door",
      id,
      right,
      pivot,
      direction,
      face: direction > 0 ? p.thickness : 0,
      names: [...new Set(cups.map((h) => h.fitting!.name))],
      cups,
      mounts: anchors,
    });
  });
  // Перемещаем лишь однозначный блок ящика вместе с дном и боковинами.
  for (const indexes of drawers.values()) {
    const fronts = indexes.filter((i) => isFrontPanel(panels[i]));
    if (
      fronts.length !== 1 ||
      indexes.length < 3 ||
      indexes.some((i) => motions.has(i))
    )
      continue;
    const id = fronts[0],
      front = panels[id],
      m = front.box.matrix;
    if (Math.abs(m[6]) > 0.1) continue;
    const normal = [m[2], m[6], m[10]],
      origin = dot(center(front), normal);
    const offsets = indexes
      .filter((i) => i !== id)
      .map((i) => origin - dot(center(panels[i]), normal));
    const back = offsets.reduce(
      (max, v) => (Math.abs(v) > Math.abs(max) ? v : max),
      0,
    );
    if (Math.abs(back) < 100 || offsets.some((o) => o * back < 0)) continue;
    const motion: DrawerMotion = {
      id,
      kind: "drawer",
      travel: normal.map((v) => v * back * 0.75),
    };
    indexes.forEach((i) => motions.set(i, motion));
  }
  return motions;
}

export function posedMatrix(matrix: number[], motion: Motion, t: number) {
  if (t === 0) return matrix;
  const m = matrix.slice();
  if (motion.kind === "drawer") {
    motion.travel.forEach((v, i) => {
      m[4 * i + 3] += v * t;
    });
    return m;
  }
  const { right, pivot, face, direction } = motion;
  // Поворот в локальных координатах работает и для перевёрнутых дверок.
  const angle = ((right ? 1 : -1) * direction * t * Math.PI) / 2;
  const c = Math.cos(angle),
    s = Math.sin(angle);
  for (const i of [0, 4, 8]) {
    m[i] = matrix[i] * c - matrix[i + 2] * s;
    m[i + 2] = matrix[i] * s + matrix[i + 2] * c;
    m[i + 3] += (matrix[i] - m[i]) * pivot + (matrix[i + 2] - m[i + 2]) * face;
  }
  return m;
}

export function posedProject(
  project: BazisViewProject,
  motions: Map<number, Motion>,
  opened: Set<number>,
) {
  if (!opened.size) return project;
  return {
    ...project,
    panels: project.panels.map((p, i) => {
      const motion = motions.get(i);
      if (!motion || !opened.has(motion.id)) return p;
      return {
        ...p,
        box: { ...p.box, matrix: posedMatrix(p.box.matrix, motion, 1) },
      };
    }),
  };
}
