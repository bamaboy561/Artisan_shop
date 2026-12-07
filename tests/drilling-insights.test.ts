import assert from "node:assert/strict";
import test from "node:test";

import {
  createHardware,
  hardwareHoles,
  outsideHoles,
} from "../features/services/drilling-hardware";
import {
  describeItem,
  drillingWarnings,
  expectedHoles,
  hingeCountHint,
  hingeSummary,
  roleWarnings,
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

test("drillingWarnings: hinge cup too close to the edge points to indent", () => {
  const hinge = { ...createHardware("hinge", "left"), indent: 5 };
  const warnings = drillingWarnings(
    [hinge],
    holesFor([hinge], 700, 400),
    700,
    400,
    () => "Петля",
    16,
  );
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].field, "indent");
  assert.match(warnings[0].text, /Ø35/);
  assert.match(warnings[0].text, /не меньше 17,5 мм/);
  assert.equal(outsideHoles(hinge, 700, 400, 16).length, hinge.count);
});

test("drillingWarnings: blind hole deeper than the board", () => {
  const pins = {
    ...createHardware("shelfPins", "top"),
    holes: [{ diameter: 5, depth: 20 }],
  };
  const warnings = drillingWarnings(
    [pins],
    holesFor([pins], 700, 400),
    700,
    400,
    () => "Полкодержатели",
    16,
  );
  assert.ok(warnings.some((warning) => warning.field === "depth"));
});

test("roleWarnings: hinge plate on a door, hinge cup on a side", () => {
  const plate = createHardware("hingePlate", "left");
  const cup = createHardware("hinge", "left");
  assert.match(roleWarnings([plate], "door")[0].text, /боковину/);
  assert.match(roleWarnings([cup], "side")[0].text, /в двери/);
  assert.equal(roleWarnings([cup], "door").length, 0);
  assert.equal(roleWarnings([plate], "side").length, 0);
});

test("hinge model adds screw holes by its pattern and checks C", () => {
  const hinge = {
    ...createHardware("hinge", "left"),
    count: 1,
    offset: 100,
    indent: 21.5,
    model: "sensys-8645-overlay",
  };
  const holes = hardwareHoles([hinge], 700, 400, 18);
  assert.equal(holes.length, 3);
  const pilots = holes.filter((hole) => hole.diameter === 3);
  assert.equal(pilots.length, 2);
  assert.deepEqual(
    pilots.map((hole) => (hole.kind === "face" ? [hole.x, hole.y] : [])),
    [
      [27, 74],
      [27, 126],
    ],
  );
  assert.equal(expectedHoles(hinge), 3);
  assert.equal(roleWarnings([hinge], "door").length, 0);
  const far = { ...hinge, indent: 30 };
  assert.equal(roleWarnings([far], "door")[0].field, "indent");
  assert.match(hingeSummary(hinge), /52 × 5,5/);
});

test("hingeCountHint: tall door needs more hinges", () => {
  const hinge = { ...createHardware("hinge", "left"), count: 2 };
  assert.equal(hingeCountHint(hinge, 400, 700), null);
  assert.match(hingeCountHint(hinge, 400, 1800)?.text ?? "", /4 петли/);
});

test("slide: holes from the front edge on the 32 grid within the length", () => {
  const slide = {
    ...createHardware("slide", "top"),
    count: 1,
    offset: 200,
    spacing: 450,
  };
  const holes = hardwareHoles([slide], 720, 560, 16);
  // 37, 37+32·6, 37+32·12 мм от переднего края (y = 560).
  assert.deepEqual(
    holes.map((hole) => (hole.kind === "face" ? [hole.x, hole.y] : [])),
    [
      [200, 523],
      [200, 331],
      [200, 139],
    ],
  );
  assert.equal(expectedHoles(slide), 3);
  assert.match(describeItem(slide, "side"), /Направляющая 450 мм/);
});

test("connector model warns about board thickness", () => {
  const minifix = { ...createHardware("minifix", "left"), model: "rastex15" };
  assert.equal(roleWarnings([minifix], "roof", 16).length, 0);
  assert.match(roleWarnings([minifix], "roof", 18)[0].text, /15–16 мм/);
});

test("back holes are marked and clash with front holes only by depth", () => {
  const front = {
    ...createHardware("hole", "left"),
    indent: 50,
    offset: 100,
    holes: [{ diameter: 8, depth: 10 }],
  };
  const back = { ...front, id: "hw-back", back: true };
  const holes = hardwareHoles([back], 700, 400, 16);
  assert.equal(holes[0].kind === "face" && holes[0].back, true);
  const all = (id: string) =>
    hardwareHoles(
      [front, back].filter((item) => item.id === id),
      700,
      400,
      16,
    );
  const clash = drillingWarnings(
    [front, back],
    all,
    700,
    400,
    () => "Отверстие",
    16,
  );
  assert.match(clash[0].text, /встретятся/);
  const shallow = { ...back, holes: [{ diameter: 8, depth: 4 }] };
  const ok = (id: string) =>
    hardwareHoles(
      [front, shallow].filter((item) => item.id === id),
      700,
      400,
      16,
    );
  assert.equal(
    drillingWarnings([front, shallow], ok, 700, 400, () => "Отверстие", 16)
      .length,
    0,
  );
});
