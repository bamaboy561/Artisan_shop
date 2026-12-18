import { composeMatrix, TONE_FACADE } from "./cabinet-model";
import type { InspectionBox } from "./inspection";
type Point = [number, number, number];
export const HANDLE_LENGTH = 160;
const HANDLE_FROM_EDGE = 45,
  HANDLE_FROM_END = 90;
export function handlePosition(box: InspectionBox, placement: string) {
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
  return {
    x: drawerFront ? box.x + box.sizeX / 2 : x,
    y: drawerFront ? box.y + box.sizeY / 2 : y,
    drawerFront,
  };
}
export function railParts(
  box: InspectionBox,
  bar: (point: Point, size: Point, color: number) => void,
) {
  const runner = box.runner!;
  const silver = 0xc4cbd0,
    steel = 0x606976,
    graphite = 0x303944;
  const { right, out, length, recess, line } = runner;
  const sign = right ? -1 : 1;
  const outer = right ? box.sizeX : 0;
  const front = box.thickness;
  const center = front - length / 2;
  if (recess) {
    const x = outer + sign * (box.sizeX + 11);
    bar([outer - sign * 3, line, center - out], [4, 20, length], steel);
    bar([x, -5, center - out], [21, 7, length], graphite);
    bar([x, 1, center - out / 2], [18, 6, length - 8], steel);
    bar([x, recess - 4, center], [16, 7, length - 12], silver);
    bar([x + sign * 12, 1, front - 45], [34, 15, 47], graphite);
    bar([x + sign * 25, -6, front - 42], [11, 5, 32], 0xe77427);
  } else {
    bar([outer - sign * 11, line, center - out], [4, 44, length], steel);
    bar(
      [outer - sign * 7, line, center - out / 2],
      [4, 31, length - 5],
      silver,
    );
    bar([outer - sign * 3, line, center], [5, 20, length - 9], graphite);
  }
}

// Keep original mesh indices stable. Append only to the collision model.
export function withFittings(
  boxes: InspectionBox[],
  placement: string | ((b: InspectionBox) => string),
) {
  const all = boxes.slice();
  boxes.forEach((box, i) => {
    const { motionKey, matrix, hinge, runner, thickness: t } = box;
    if (!motionKey && !box.info) return;
    function add(
      projection: NonNullable<InspectionBox["projection"]>,
      name: string,
      [x, y, z]: Point,
      [sizeX, sizeY, thickness]: Point,
      frame = matrix,
    ) {
      all.push({
        motionKey,
        fittingOwner: i,
        projection,
        tone: -1,
        x: x - sizeX / 2,
        y: y - sizeY / 2,
        sizeX,
        sizeY,
        thickness,
        matrix: composeMatrix(frame, [
          1,
          0,
          0,
          0,
          0,
          1,
          0,
          0,
          0,
          0,
          1,
          z - thickness / 2,
        ]),
        info: {
          name: (box.info?.name ?? motionKey) + " · " + name,
          length: sizeX,
          width: sizeY,
          thickness,
        },
      });
    }
    if (box.tone === TONE_FACADE) {
      const {
        x,
        y,
        drawerFront: h,
      } = handlePosition(
        box,
        typeof placement === "string" ? placement : placement(box),
      );
      add(
        "handle",
        "ручка",
        [x, y, t + 30],
        h ? [HANDLE_LENGTH, 12, 12] : [12, HANDLE_LENGTH, 12],
      );
      for (const d of [-64, 64])
        add(
          "handle",
          "опора ручки",
          [x + (h ? d : 0), y + (h ? 0 : d), t + 15],
          [8, 8, 30],
        );
    }
    if (runner) railParts(box, (p, s) => add("runner", runner.name, p, s));
    if (!hinge) return;
    const side = hinge.right ? -1 : 1,
      plate = side * (t - 3);
    const c = Math.cos(hinge.angle),
      s = Math.sin(hinge.angle);
    const fixed = composeMatrix(matrix, [
      c,
      0,
      -s,
      s * t,
      0,
      1,
      0,
      0,
      s,
      0,
      c,
      t * (1 - c),
    ]);
    for (const hole of box.info?.drillHoles ?? []) {
      if (hole.kind !== "face" || hole.diameter < 30) continue;
      const { x, y } = hole;
      add("hinge", "чашка", [x, y, -3.5], [hole.diameter, hole.diameter, 7]);
      add("hinge", "фланец петли", [x, y, -1.6], [18, 57, 3]);
      add("hinge", "планка", [plate + side * 2, y, -37], [4, 49, 19], fixed);
      add(
        "hinge",
        "основание петли",
        [plate + side * 6, y, -32],
        [6, 17, 32],
        fixed,
      );
      // Link from the moving cup to the stationary mounting plate, in closed coordinates.
      const ax = c * x - s * (7 + t),
        az = t - s * x - c * (7 + t);
      const bx = plate + side * 9,
        dx = bx - ax,
        dz = -32 - az,
        len = Math.hypot(dx, dz) || 0.001;
      const link = composeMatrix(fixed, [
        dz / len,
        0,
        dx / len,
        (ax + bx) / 2,
        0,
        1,
        0,
        y,
        -dx / len,
        0,
        dz / len,
        (az - 32) / 2,
      ]);
      add("hinge", "плечо петли", [0, 0, 0], [13, 13, len], link);
    }
  });
  return all;
}
