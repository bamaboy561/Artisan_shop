import assert from "node:assert/strict";
import test from "node:test";
import { Vector3 } from "three";
import {
  posedMatrix,
  posedProject,
  previewMotions,
} from "../features/bazis/preview-motion";
import type {
  BazisViewPanel,
  BazisViewProject,
} from "../features/bazis/project-view";
import { contourGeometry } from "../features/constructor/panel-view";
import type { BazisHole } from "../lib/bazis-b3d";

const panel = (
  name: string,
  z = 0,
  drillHoles: BazisHole[] = [],
): BazisViewPanel => ({
  name,
  position: "",
  material: 0,
  thickness: 16,
  length: 700,
  width: 500,
  edgedLengthSides: 0,
  edgedWidthSides: 0,
  edgeMaterial: "",
  complexContour: false,
  textured: false,
  block: "",
  drillHoles,
  box: {
    x: 0,
    y: 0,
    sizeX: 500,
    sizeY: 700,
    lengthAlongX: false,
    matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, z],
  },
});
const project = (...panels: BazisViewPanel[]): BazisViewProject => ({
  panels,
  orderName: "",
  materials: ["МДФ"],
  hardware: [],
});
const cup: BazisHole = {
  x: 22,
  y: 100,
  z: 0,
  dx: 0,
  dy: 0,
  dz: 1,
  diameter: 35,
  depth: 12,
  kind: "face",
  fitting: { id: 1, name: "Петля" },
};

test("Only linked cups rotate the door, with a fixed hinge edge on either side", () => {
  for (const right of [false, true])
    for (const inverted of [false, true]) {
      const p = panel("Дверь", 0, [
        {
          ...cup,
          x: right ? 478 : 22,
          dz: inverted ? -1 : 1,
          z: inverted ? 16 : 0,
        },
        { ...cup, x: 250, fitting: undefined },
      ]);
      const motion = previewMotions(
        project(p, panel("Боковина", -40, [{ ...cup, diameter: 4 }])),
      ).get(0);
      assert.ok(motion?.kind === "door");
      assert.deepEqual(motion.mounts.get(1), [22, 100, -40]);
      assert.equal(motion.cups.length, 1);
      const m = p.box.matrix;
      assert.equal(posedMatrix(m, motion, 0), m);
      const a = posedMatrix(m, motion, 1);
      const face = inverted ? 0 : 16;
      const pivot = right ? 500 : 0;
      assert.ok(Math.abs(a[0] * pivot + a[2] * face + a[3] - pivot) < 1e-6);
      assert.ok(
        Math.abs(
          a[8] * (500 - pivot) +
            a[10] * face +
            a[11] -
            face -
            (inverted ? -500 : 500),
        ) < 1e-6,
      );
    }
});

test("Unlinked 35 mm holes and ambiguous hinge sides do not animate", () => {
  assert.equal(
    previewMotions(
      project(
        panel("Фасад", 0, [{ ...cup, fitting: undefined }]),
        panel("Фасад", 0, [cup, { ...cup, x: 478 }]),
      ),
    ).size,
    0,
  );
});
test("Drawer translates as a group without modifying the order or adjacent blocks", () => {
  const drawer = (name: string, z: number) => ({
    ...panel(name, z),
    block: "Ящик",
    blockId: "a",
  });
  const data = project(
    drawer("Фасад", 400),
    drawer("Дно", 200),
    drawer("Задняя стенка", 0),
    panel("Боковина"),
  );
  const motions = previewMotions(data);
  assert.equal(motions.size, 3);
  const pose = posedProject(data, motions, new Set([0]));
  assert.deepEqual(
    pose.panels.map((p) => p.box.matrix[11]),
    [700, 500, 300, 0],
  );
  assert.equal(data.panels[0].box.matrix[11], 400);
  data.panels.push(drawer("Фасад", 400));
  assert.equal(previewMotions(data).size, 0);
});

test("Blind grooves subtract the specified volume from both faces", () => {
  const g = contourGeometry(
    {
      ...panel("").box,
      thickness: 16,
      tone: 0,
      grooves: [false, true].map((fromTop, i) => ({
        fromTop,
        x: 20 + i * 300,
        y: 10,
        width: 11,
        height: 680,
        depth: 8,
        name: "Паз",
      })),
    },
    1,
  );
  assert.ok(g);
  const pos = g.getAttribute("position");
  const point = (i: number) => new Vector3().fromBufferAttribute(pos, i);
  let volume = 0;
  for (let i = 0; i < pos.count; i += 3)
    volume += point(i).dot(point(i + 1).cross(point(i + 2))) / 6;
  assert.ok(Math.abs(volume - (500 * 700 * 16 - 11 * 680 * 8 * 2)) < 1e-5);
  g.dispose();
});
