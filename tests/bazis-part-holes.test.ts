import assert from "node:assert/strict";
import test from "node:test";

import {
  bazisPartHoles,
  groupBazisPanels,
  type BazisHole,
  type BazisPanel,
} from "../lib/bazis-b3d";
import { bazisRowToDetail } from "../features/services/bazis-import";
import {
  buildBackDrillingProgram,
  buildDrillingProgram,
  hardwareHoles,
  sanitizeHardware,
} from "../features/services/drilling-hardware";

const hole = (overrides: Partial<BazisHole>): BazisHole => ({
  x: 0,
  y: 0,
  z: 16,
  dx: 0,
  dy: 0,
  dz: -1,
  diameter: 5,
  depth: 12,
  kind: "face",
  ...overrides,
});

const panel = (
  drillHoles: BazisHole[],
  overrides: Partial<BazisPanel> = {},
): BazisPanel => ({
  id: 1,
  name: "Бок",
  position: "1",
  material: "ЛДСП 16",
  thickness: 16,
  length: 2000,
  width: 550,
  edges: [],
  complexContour: false,
  block: "",
  textured: false,
  holes: drillHoles.length,
  drillHoles,
  box: {
    x: 0,
    y: 0,
    sizeX: 2000,
    sizeY: 550,
    lengthAlongX: true,
    matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
  },
  ...overrides,
});

test("holes from the top are front, from below are back", () => {
  const holes = bazisPartHoles(
    panel([
      hole({ x: 100, y: 37 }),
      hole({ x: 100, y: 37, z: 0, dz: 1 }),
      hole({ x: 0, y: 200, z: 8, dx: 1, dz: 0, kind: "edge", depth: 34 }),
    ]),
  );
  assert.deepEqual(holes, [
    { kind: "face", x: 100, y: 37, diameter: 5, depth: 12 },
    { kind: "face", x: 100, y: 37, diameter: 5, depth: 12, back: true },
    { kind: "edge", side: "left", position: 200, diameter: 5, depth: 34 },
  ]);
});

test("a part drilled only from below is turned over", () => {
  const holes = bazisPartHoles(
    panel([
      hole({ x: 100, y: 37, z: 0, dz: 1 }),
      hole({ x: 0, y: 200, z: 8, dx: 1, dz: 0, kind: "edge", depth: 34 }),
    ]),
  );
  assert.deepEqual(holes, [
    { kind: "face", x: 1900, y: 37, diameter: 5, depth: 12 },
    { kind: "edge", side: "right", position: 200, diameter: 5, depth: 34 },
  ]);
});

test("length along Y is turned to lie along x", () => {
  const holes = bazisPartHoles(
    panel([hole({ x: 37, y: 100 })], {
      box: {
        x: 0,
        y: 0,
        sizeX: 550,
        sizeY: 2000,
        lengthAlongX: false,
        matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
      },
    }),
  );
  assert.deepEqual(holes, [
    { kind: "face", x: 100, y: 513, diameter: 5, depth: 12 },
  ]);
});

test("parts with different drilling stay separate rows", () => {
  const left = panel([hole({ x: 100, y: 37 })]);
  const right = panel([hole({ x: 1900, y: 37 })]);
  const twin = panel([hole({ x: 100, y: 37 })]);
  const rows = groupBazisPanels([left, right, twin]);
  assert.deepEqual(
    rows.map((row) => row.quantity),
    [2, 1],
  );
});

test("imported detail carries holes in place and back program", () => {
  const [row] = groupBazisPanels([
    panel([hole({ x: 100, y: 37 }), hole({ x: 300, y: 37, z: 0, dz: 1 })]),
  ]);
  const detail = bazisRowToDetail({ ...row, partHoles: row.partHoles });
  assert.equal(detail.drill, undefined);
  const items = sanitizeHardware(JSON.parse(JSON.stringify(detail.hardware)));
  const holes = hardwareHoles(items, 2000, 550, 16);
  assert.equal(holes.length, 2);
  const front = buildDrillingProgram(holes, 2000, 550, 16);
  const back = buildBackDrillingProgram(holes, 2000, 550, 16);
  assert.match(front, /<bf x="100" y="513"/);
  assert.doesNotMatch(front, /x="300"/);
  assert.match(back ?? "", /<bf x="300" y="513"/);
});

test("edge hole off the middle keeps its height in the program", () => {
  const [row] = groupBazisPanels([
    panel([
      hole({ x: 100, y: 37 }),
      hole({ x: 0, y: 200, z: 5, dx: 1, dz: 0, kind: "edge", depth: 34 }),
    ]),
  ]);
  assert.deepEqual(row.partHoles[1], {
    kind: "edge",
    side: "left",
    position: 200,
    diameter: 5,
    depth: 34,
    z: 11,
  });
  const items = sanitizeHardware(
    JSON.parse(JSON.stringify(bazisRowToDetail(row).hardware)),
  );
  const program = buildDrillingProgram(
    hardwareHoles(items, 2000, 550, 16),
    2000,
    550,
    16,
  );
  assert.match(program, /<bl ver="2" y="350" z="11" dp="34" m="false"/);
});
