// Отдельно от lib/bazis-b3d.ts (он тянет node:zlib), чтобы чертёж детали
// в браузере считал отверстия той же функцией, что калькулятор и GibLab.
import type { BazisHole, BazisPanel, BazisPartHole } from "./bazis-b3d";

const holeRound = (value: number) => Math.round(value * 10) / 10;

// Отверстия детали Базиса в координатах калькулятора. Лицевая сторона —
// та, с которой сверлит Базис (сверху детали, как «front» в выгрузке
// GibLab); если сверху ничего нет, а снизу есть — деталь переворачивается.
export function bazisPartHoles(
  panel: Pick<BazisPanel, "box" | "thickness"> & { drillHoles?: BazisHole[] },
): BazisPartHole[] {
  const { box, thickness } = panel;
  const holes = panel.drillHoles ?? [];
  if (holes.length === 0) return [];
  // Точка контура → (x вдоль длины, y вдоль ширины). Если длина идёт по Y
  // контура — поворот на 90°, чтобы вид остался с той же стороны.
  const place = (x: number, y: number) =>
    box.lengthAlongX
      ? { x: x - box.x, y: y - box.y }
      : { x: y - box.y, y: box.sizeX - (x - box.x) };
  const length = box.lengthAlongX ? box.sizeX : box.sizeY;
  const width = box.lengthAlongX ? box.sizeY : box.sizeX;
  // Сверху (из z = толщина вниз) — лицевая сторона.
  const fromTop = (hole: BazisHole) => hole.dz < 0;
  const faceHoles = holes.filter((hole) => hole.kind === "face");
  const flip =
    faceHoles.length > 0 &&
    !faceHoles.some(fromTop) &&
    faceHoles.some((hole) => hole.depth < thickness - 0.05);
  const result: BazisPartHole[] = [];

  for (const hole of holes) {
    const point = place(hole.x, hole.y);
    if (flip) point.x = length - point.x;

    if (hole.kind === "face") {
      const through = hole.depth >= thickness - 0.05;
      const back = !through && fromTop(hole) === flip;
      result.push({
        kind: "face",
        x: holeRound(point.x),
        y: holeRound(point.y),
        diameter: hole.diameter,
        depth: holeRound(Math.min(hole.depth, thickness)),
        ...(back ? { back: true } : {}),
      });
      continue;
    }

    // В торец: какой край ближе к точке входа. Высоту считаем от лицевой
    // пласти, как в выгрузке GibLab.
    const height = flip ? hole.z : thickness - hole.z;
    const distances = {
      left: Math.abs(point.x),
      right: Math.abs(length - point.x),
      bottom: Math.abs(point.y),
      top: Math.abs(width - point.y),
    };
    const side = (
      Object.keys(distances) as Array<keyof typeof distances>
    ).reduce((best, key) => (distances[key] < distances[best] ? key : best));
    result.push({
      kind: "edge",
      side,
      position: holeRound(
        side === "top" || side === "bottom" ? point.x : point.y,
      ),
      diameter: hole.diameter,
      depth: holeRound(hole.depth),
      ...(Math.abs(height - thickness / 2) > 0.05
        ? { z: holeRound(height) }
        : {}),
    });
  }

  return result;
}

// Форма детали (BazisPanel.outline и cutouts) в тех же координатах, что
// отверстия из bazisPartHoles: x вдоль длины, y вдоль ширины, вид на
// лицевую пласть.
export function bazisPartShape(
  panel: Pick<BazisPanel, "box" | "thickness"> & {
    drillHoles?: BazisHole[];
    outline?: number[][];
    cutouts?: number[][][];
  },
): { outline: number[][]; cutouts: number[][][] } | null {
  const { box, thickness, outline } = panel;
  if (!outline || outline.length < 3) return null;
  const length = box.lengthAlongX ? box.sizeX : box.sizeY;
  const faceHoles = (panel.drillHoles ?? []).filter(
    (hole) => hole.kind === "face",
  );
  const flip =
    faceHoles.length > 0 &&
    !faceHoles.some((hole) => hole.dz < 0) &&
    faceHoles.some((hole) => hole.depth < thickness - 0.05);
  const place = (loop: number[][]) =>
    loop.map(([x, y]) => {
      const point = box.lengthAlongX
        ? [x - box.x, y - box.y]
        : [y - box.y, box.sizeX - (x - box.x)];
      if (flip) point[0] = length - point[0];
      return point;
    });
  return {
    outline: place(outline),
    cutouts: (panel.cutouts ?? []).map(place),
  };
}
