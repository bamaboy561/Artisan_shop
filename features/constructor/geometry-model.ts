import type { Change } from "../services/part-geometry";
import type { InspectionBox } from "./inspection";
import { TONE_PLAIN } from "./cabinet-model";

export function resizeModel(boxes: InspectionBox[], changes: Change[]) {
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
      return {
        ...box,
        x:
          (box.x === -box.sizeX ? -(change.edit?.width ?? size[0]) : box.x) +
          c.x,
        y:
          (box.y === -box.sizeY ? -(change.edit?.length ?? size[1]) : box.y) +
          c.y,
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
