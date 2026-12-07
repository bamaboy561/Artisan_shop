import assert from "node:assert/strict";
import test from "node:test";

import {
  createHardware,
  hardwareHoles,
} from "../features/services/drilling-hardware";
import {
  describeItem,
  drillingWarnings,
  expectedHoles,
} from "../features/services/drilling-insights";

const holesFor =
  (items: ReturnType<typeof createHardware>[], l: number, w: number) =>
  (id: string) =>
    hardwareHoles(
      items.filter((item) => item.id === id),
      l,
      w,
      16,
    );

test("describeItem: eccentric on a side panel in plain words", () => {
  const item = {
    ...createHardware("faceRow", "left"),
    count: 2,
    offset: 50,
    indent: 8,
  };
  assert.equal(
    describeItem(item, "side"),
    "2 места у края «к дну», крайние — 50 мм от углов, 8 мм от края до центра.",
  );
});

test("describeItem: single centred place and edge-only hardware", () => {
  const handle = { ...createHardware("handle", "bottom") };
  assert.match(describeItem(handle, undefined), /посередине края/);
  const edge = createHardware("confirmatEdge", "top");
  assert.match(describeItem(edge, undefined), /в торец/);
});

test("expectedHoles counts pairs, mirror and skips empty edge holes", () => {
  assert.equal(
    expectedHoles({ ...createHardware("hingePlate", "top"), count: 2 }),
    4,
  );
  assert.equal(
    expectedHoles({
      ...createHardware("shelfPins", "top"),
      count: 5,
      mirror: true,
    }),
    10,
  );
  const minifix = createHardware("minifix", "left");
  assert.equal(expectedHoles(minifix), 4);
  assert.equal(
    expectedHoles({
      ...minifix,
      holes: [minifix.holes[0], { diameter: 8, depth: 0 }],
    }),
    2,
  );
});

test("drillingWarnings: holes off the part, near the edge, overlapping", () => {
  const offPart = {
    ...createHardware("shelfPins", "top"),
    count: 30,
    offset: 50,
    spacing: 32,
  };
  const nearEdge = { ...createHardware("hinge", "bottom"), indent: 18 };
  const a = {
    ...createHardware("hole", "left"),
    count: 1,
    offset: 100,
    indent: 50,
  };
  const b = {
    ...createHardware("hole", "left"),
    count: 1,
    offset: 105,
    indent: 52,
  };
  const items = [offPart, nearEdge, a, b];
  const warnings = drillingWarnings(
    items,
    holesFor(items, 600, 400),
    600,
    400,
    () => "x",
  );
  assert.ok(
    warnings.some((w) => w.itemId === offPart.id && /не помещ/.test(w.text)),
  );
  assert.ok(
    warnings.some(
      (w) => w.itemId === nearEdge.id && /у самого края/.test(w.text),
    ),
  );
  assert.ok(warnings.some((w) => w.itemId === a.id && /Налезает/.test(w.text)));
  assert.ok(warnings.some((w) => w.itemId === b.id && /Налезает/.test(w.text)));
});

test("drillingWarnings: typical side panel template has no warnings", () => {
  const items = [
    { ...createHardware("faceRow", "left"), count: 2, offset: 50, indent: 8 },
    {
      ...createHardware("shelfPins", "top"),
      count: 5,
      offset: 200,
      indent: 37,
      mirror: true,
    },
  ];
  assert.deepEqual(
    drillingWarnings(items, holesFor(items, 720, 560), 720, 560, () => "x"),
    [],
  );
});
