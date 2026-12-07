import assert from "node:assert/strict";
import test from "node:test";

import {
  buildDrillingProgram,
  createHardware,
  hardwareHoles,
  holesToDrillCounts,
  rotateHoles,
  sanitizeHardware,
  plateForHinge,
  syncLinkedPlates,
} from "../features/services/drilling-hardware";

test("minifix on the left edge gives face cams and edge channels", () => {
  const item = createHardware("minifix", "left");
  const holes = hardwareHoles([item], 800, 400, 16);
  assert.equal(holes.length, 4);
  assert.deepEqual(
    holes
      .filter((hole) => hole.kind === "face")
      .map((hole) => [hole.x, hole.y, hole.diameter]),
    [
      [34, 50, 15],
      [34, 350, 15],
    ],
  );
  assert.deepEqual(holesToDrillCounts(holes), { "15": 2, "8": 2 });
});

test("shelf pins run with a step at both edges and stay inside the part", () => {
  const item = { ...createHardware("shelfPins", "bottom"), count: 40 };
  const holes = hardwareHoles([item], 720, 560, 16);
  // 200 + 32·k ≤ 720 − 2.5 → k = 0…16, 17 positions per row, two rows.
  assert.equal(holes.length, 34);
  assert.ok(holes.every((hole) => hole.kind === "face" && hole.x + 2.5 <= 720));
});

test("handle gives two through holes around the centre", () => {
  const holes = hardwareHoles([createHardware("handle", "top")], 596, 716, 16);
  assert.deepEqual(
    holes.map((hole) =>
      hole.kind === "face" ? [hole.x, hole.y, hole.depth] : null,
    ),
    [
      [234, 666, 16],
      [362, 666, 16],
    ],
  );
});

test("rotated parts keep holes in place", () => {
  const holes = hardwareHoles([createHardware("hinge", "left")], 700, 400, 16);
  const rotated = rotateHoles(holes, 700);
  assert.deepEqual(
    rotated.map((hole) => (hole.kind === "face" ? [hole.x, hole.y] : null)),
    [
      [100, 677.5],
      [300, 677.5],
    ],
  );
});

test("GibLab program uses top-left origin and through depth", () => {
  const holes = hardwareHoles(
    [createHardware("handle", "top"), createHardware("dowelEdge", "right")],
    596,
    716,
    16,
  );
  const program = buildDrillingProgram(holes, 596, 716, 16);
  assert.match(program, /<program dx="596" dy="716" dz="16">/);
  assert.match(
    program,
    /<bf x="234" y="50" dp="throughBoreDepth" name="BoreTh5"\/>/,
  );
  assert.match(
    program,
    /<br ver="2" y="684" z="8" dp="30" m="true" name="Bore8"\/>/,
  );
  assert.match(program, /name="throughBoreDepth"/);
});

test("draft data is checked before use", () => {
  assert.equal(sanitizeHardware("nope"), undefined);
  const [item] = sanitizeHardware([
    { kind: "hinge", side: "left", count: "x" },
  ])!;
  assert.equal(item.count, 2);
  // Второе — кернения под крепёж; без модели петли они не сверлятся.
  assert.deepEqual(item.holes, [
    { diameter: 35, depth: 13 },
    { diameter: 3, depth: 5 },
  ]);
  assert.equal(item.model, undefined);
  const [withModel] = sanitizeHardware([
    { kind: "hinge", side: "left", model: "sensys-8645-overlay" },
    { kind: "hinge", side: "left", model: "nope" },
  ])!;
  assert.equal(withModel.model, "sensys-8645-overlay");
  assert.equal(sanitizeHardware([{ kind: "evil", side: "left" }]), undefined);
});

test("hinge plate gives two Ø3 marks 32 mm apart, 37 mm from the front edge", () => {
  const item = createHardware("hingePlate", "top");
  const holes = hardwareHoles([item], 720, 300, 16);
  assert.deepEqual(
    holes.map((hole) =>
      hole.kind === "face" ? [hole.x, hole.y, hole.diameter, hole.depth] : null,
    ),
    [
      [84, 263, 3, 5],
      [116, 263, 3, 5],
      [604, 263, 3, 5],
      [636, 263, 3, 5],
    ],
  );
  assert.deepEqual(holesToDrillCounts(holes), { "3": 4 });
});

test("hinge plates follow their hinges", () => {
  const hinge = { ...createHardware("hinge", "bottom"), count: 3, offset: 90 };
  const plate = plateForHinge(hinge);
  assert.equal(plate.kind, "hingePlate");
  assert.equal(plate.side, "top");
  assert.equal(plate.count, 3);
  assert.equal(plate.linkedFrom, hinge.id);
  const items = [plate];
  assert.equal(syncLinkedPlates(items, [hinge]), items);
  const moved = syncLinkedPlates(items, [{ ...hinge, offset: 120, count: 2 }])!;
  assert.equal(moved[0].offset, 120);
  assert.equal(moved[0].count, 2);
  assert.equal(sanitizeHardware(moved)![0].linkedFrom, hinge.id);
});
