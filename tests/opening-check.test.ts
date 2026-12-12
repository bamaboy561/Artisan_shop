import assert from "node:assert/strict";
import test from "node:test";

import {
  buildCabinet,
  CABINET_KINDS,
  type CabinetSpec,
} from "@/features/services/cabinet-builder";
import {
  buildKitchen,
  KITCHEN_DEFAULTS,
  kitchenPreset,
  kitchenWalls,
  type KitchenSpec,
} from "@/features/services/kitchen-builder";
import {
  kitchenOpeningNotes,
  wardrobeOpeningNotes,
} from "@/features/services/opening-check";

const base: CabinetSpec = {
  kind: "base",
  ...CABINET_KINDS.base.defaults,
  width: 600,
  doors: 1,
  drawers: 3,
};

const cabinetNotes = (spec: CabinetSpec) =>
  wardrobeOpeningNotes(spec, buildCabinet(spec, 16), 16);

const kitchenNotes = (spec: KitchenSpec) => {
  const result = buildKitchen(spec, 16);
  return kitchenOpeningNotes(
    spec,
    result,
    kitchenWalls(spec).map((wall) => wall.length),
    16,
  );
};

test("без замера проверять нечего", () => {
  assert.deepEqual(cabinetNotes(base), []);
  assert.deepEqual(kitchenNotes(KITCHEN_DEFAULTS), []);
});

test("тумба: ящик или дверь не помещаются перед ней", () => {
  const result = buildCabinet(base, 16);
  assert.ok(result.drawers && result.drawers.slide > 0);
  const tight = cabinetNotes({ ...base, room: { front: 400 } });
  assert.equal(tight[0].level, "error");
  assert.match(tight[0].text, /выходит на \d/);
  assert.ok(tight.some((note) => /встать негде/.test(note.text)));
  assert.deepEqual(cabinetNotes({ ...base, room: { front: 1200 } }), []);
});

test("дверь с петлями у стены", () => {
  const atWall = cabinetNotes({ ...base, room: { walls: { left: true } } });
  assert.match(atWall[0].text, /у стены слева/);
  // Дверь на правых петлях: стена слева ей не мешает.
  assert.deepEqual(
    cabinetNotes({ ...base, hinge: "right", room: { walls: { left: true } } }),
    [],
  );
});

test("кухня: посудомойка и ящики при узком проходе", () => {
  const notes = kitchenNotes({ ...KITCHEN_DEFAULTS, room: { front: 500 } });
  const text = notes.map((note) => note.text).join("\n");
  assert.match(text, /Н3: дверь посудомойки выходит/);
  assert.match(text, /Н1: ящик выходит/);
});

test("кухня П: ряды напротив друг друга", () => {
  const walls = kitchenPreset("u");
  const narrow: KitchenSpec = {
    ...KITCHEN_DEFAULTS,
    layout: "u",
    walls: walls.map((wall, index) =>
      index === 0 ? { ...wall, length: 2300 } : wall,
    ),
  };
  const text = kitchenNotes(narrow)
    .map((note) => note.text)
    .join("\n");
  // 2300 − 2 × 600 = 1100: по одному открыть можно, вдвоём — встретятся.
  assert.match(text, /Напротив друг друга .* между рядами 1\s100 мм/);
  const wide: KitchenSpec = {
    ...narrow,
    walls: walls.map((wall, index) =>
      index === 0 ? { ...wall, length: 3400 } : wall,
    ),
  };
  assert.deepEqual(kitchenNotes(wide), []);
});

test("карго выдвигается на ход механизма, а не на ширину", () => {
  const cargo: CabinetSpec = {
    ...base,
    width: 200,
    doors: 1,
    drawers: 0,
    pullOut: true,
  };
  const notes = cabinetNotes({ ...cargo, room: { front: 400 } });
  assert.match(notes[0].text, /выдвижной фасад \(карго\) выходит на 530 мм/);
});
