import type { BazisHole } from "../../lib/bazis-b3d";
import type { CabinetPart } from "../services/cabinet-builder";
import { hardwareHoles, type PartHole } from "../services/drilling-hardware";
import type { InspectionBox } from "./inspection";

// Чертёж хранит (длина, ширина, расстояние от лицевой пласти).
// В сборке эти оси зависят от назначения детали. Поворот всего модуля
// применяется позже, вместе с матрицей самой детали.
type Point = [number, number, number];

function entry(h: PartHole, l: number, w: number, t: number): [Point, Point] {
  if (h.kind === "face") return [[h.x, h.y, h.back ? t : 0], [0, 0, h.back ? -1 : 1]];
  const z = h.z ?? t / 2;
  switch (h.side) {
    case "left": return [[0, h.position, z], [1, 0, 0]];
    case "right": return [[l, h.position, z], [-1, 0, 0]];
    case "bottom": return [[h.position, 0, z], [0, 1, 0]];
    case "top": return [[h.position, w, z], [0, -1, 0]];
  }
}

export function mapDrilling(box: InspectionBox, part: CabinetPart, t: number) {
  const l = part.length, w = part.width;
  const fits = (x: number, y: number, z: number) =>
    Math.abs(box.sizeX - x) < 0.2 && Math.abs(box.sizeY - y) < 0.2 &&
    Math.abs(box.thickness - z) < 0.2;
  let project: (x: number, y: number, z: number) => Point;
  if (fits(t, l, w)) {
    const right = part.title.endsWith("боковина правая");
    project = (x, y, z) => [right ? z : t - z, x, y];
  } else if (fits(t, w, l)) {
    const right = box.runner?.right;
    project = (x, y, z) => [right ? t - z : z, y, right ? l - x : x];
  } else if (fits(l, t, w)) {
    const bottom = part.title.endsWith(": дно");
    project = (x, y, z) => [x, bottom ? t - z : z, y];
  } else if (fits(w, l, t) && /: (дверь|фасад)/.test(part.title)) {
    project = (x, y, z) => [y, x, z];
  } else if (fits(l, w, t)) {
    const front = /: (ящик|выдвижная полка) стенка/.test(part.title);
    project = (x, y, z) => [x, y, front ? t - z : z];
  } else return []; // Не угадываем положение сверлений на сборных деталях.

  return hardwareHoles(part.hardware, l, w, t).map((hole): BazisHole => {
    const [start, dir] = entry(hole, l, w, t);
    const [x, y, z] = project(...start);
    const next = project(start[0] + dir[0], start[1] + dir[1], start[2] + dir[2]);
    return {
      x: x + box.x, y: y + box.y, z,
      dx: next[0] - x, dy: next[1] - y, dz: next[2] - z,
      diameter: hole.diameter, depth: hole.depth, kind: hole.kind,
    };
  });
}
