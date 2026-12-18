import type { Change } from "../services/part-geometry";
import type { InspectionBox } from "./inspection";
import { TONE_PLAIN, composeMatrix, OPEN_DOOR_ANGLE } from "./cabinet-model";

type Pose = { all: number; parts: Record<string, number> };
const yaw = (a: number, x = 0, y = 0, t = 0) => [
  Math.cos(a),
  0,
  Math.sin(a),
  x - t * Math.sin(a),
  0,
  1,
  0,
  y,
  -Math.sin(a),
  0,
  Math.cos(a),
  t * (1 - Math.cos(a)),
];
const tilt = (a: number, x = 0, y = 0, t = 0) => [
  1,
  0,
  0,
  x,
  0,
  Math.cos(a),
  Math.sin(a),
  y - t * Math.sin(a),
  0,
  -Math.sin(a),
  Math.cos(a),
  t * (1 - Math.cos(a)),
];
export function resizeModel(
  boxes: InspectionBox[],
  changes: Change[],
  pose?: Pose,
): InspectionBox[] {
  if (!changes.length) return boxes;
  const counts = new Map<string, number>();
  return boxes.flatMap((box) => {
    const info = box.info;
    if (!info) return [box];
    const id = JSON.stringify([info.name, info.length, info.width]);
    const copy = (counts.get(id) ?? 0) + 1;
    counts.set(id, copy);
    const change = changes.find(
      (s) =>
        s.title === info.name &&
        s.copy === copy &&
        s.length === info.length &&
        s.width === info.width,
    );
    if (!change || box.outline) return [box];
    const dims = [box.sizeX, box.sizeY, box.thickness];
    const axes = (
      change.facade
        ? [[1, 0]]
        : [
            [0, 2],
            [1, 2],
            [1, 0],
            [0, 1],
            [2, 1],
            [2, 0],
          ]
    ).find(
      ([a, b]) =>
        Math.abs(dims[a] - change.length) < 0.11 &&
        Math.abs(dims[b] - change.width) < 0.11,
    );
    if (!axes) return [box];
    return change.cells.map((c) => {
      const size = [...dims];
      size[axes[0]] = c.length;
      size[axes[1]] = c.width;

      const left =
        (box.x === -box.sizeX ? -(change.edit?.width ?? size[0]) : box.x) + c.x;
      const bottom =
        (box.y === -box.sizeY ? -(change.edit?.length ?? size[1]) : box.y) +
        c.y;
      const split = change.cells.length > 1 && box.motionKey && change.facade;
      const lift =
        split && box.y === -box.sizeY && box.motionKey?.includes("/door/");
      let matrix = box.matrix,
        x = left,
        y = bottom,
        motionKey = box.motionKey;
      if (split && (box.hinge || lift)) {
        motionKey = box.motionKey + "/leaf/" + c.label;
        const open = pose?.parts[motionKey] ?? pose?.all ?? 0;
        const angle =
          (Math.min(1, Math.max(0, open)) * OPEN_DOOR_ANGLE * Math.PI) / 180;
        // Undo only the original door rotation in module coordinates. Wall transforms remain intact.
        if (box.hinge) {
          const right = change.cells.some((other) => other.x !== c.x)
            ? c.x + c.width / 2 > (change.edit?.width ?? box.sizeX) / 2
            : box.hinge.right;
          if (angle !== 0 || box.hinge.angle !== 0) {
            x = right ? -c.width : 0;
            y = 0;
            matrix = composeMatrix(
              composeMatrix(
                box.matrix,
                yaw(-box.hinge.angle, 0, 0, box.thickness),
              ),
              yaw(right ? angle : -angle, left - x, bottom, box.thickness),
            );
          }
        } else {
          const parent =
            (Math.min(
              85,
              (pose?.parts[box.motionKey!] ?? pose?.all ?? 0) * OPEN_DOOR_ANGLE,
            ) *
              Math.PI) /
            180;
          x = 0;
          y = -c.length;
          matrix = composeMatrix(
            composeMatrix(box.matrix, tilt(-parent, 0, 0, box.thickness)),
            tilt(
              Math.min(angle, (85 * Math.PI) / 180),
              left,
              bottom + c.length,
              box.thickness,
            ),
          );
        }
      }
      return {
        ...box,
        matrix,
        motionKey,
        x,
        y,
        sizeX: size[0],
        sizeY: size[1],
        thickness: size[2],
        tone: change.cells.length > 1 ? TONE_PLAIN : box.tone,
        hinge: undefined,
        grooves: undefined,
        info: {
          ...info,
          name:
            info.name +
            " · №" +
            copy +
            (change.cells.length > 1 ? " · " + c.label : ""),
          length: c.length,
          width: c.width,
          drillHoles: undefined,
          holes: undefined,
        },
      };
    });
  });
}
