import assert from "node:assert/strict";
import test from "node:test";

import {
  createHardware,
  hardwareHoles,
  plateForHinge,
} from "../features/services/drilling-hardware";
import {
  copyOnto,
  holeTable,
  holeTableText,
  mirrorItem,
} from "../features/services/drilling-pro";

test("зеркальная деталь: перед и зад меняются местами", () => {
  const pins = { ...createHardware("shelfPins", "top"), id: "a" };
  const mirrored = mirrorItem(pins, 560);
  assert.equal(mirrored.side, "bottom");
  const before = hardwareHoles([pins], 720, 560, 16);
  const after = hardwareHoles([mirrored], 720, 560, 16);
  assert.deepEqual(
    after.map((hole) => (hole.kind === "face" ? 560 - hole.y : 0)),
    before.map((hole) => (hole.kind === "face" ? hole.y : 0)),
  );
});

test("копирование: заменить или добавить, планки идут за копией петли", () => {
  const hinge = { ...createHardware("hinge", "left"), id: "h1" };
  const plate = { ...plateForHinge(hinge), id: "p1" };
  const target = [{ ...createHardware("shelfPins", "top"), id: "t" }];
  const replaced = copyOnto(
    target,
    [hinge, plate],
    { mode: "replace", mirror: false },
    560,
  )!;
  assert.equal(replaced.length, 2);
  assert.notEqual(replaced[0].id, "h1");
  assert.equal(replaced[1].linkedFrom, replaced[0].id);
  const added = copyOnto(target, [hinge], { mode: "add", mirror: false }, 560)!;
  assert.equal(added.length, 2);
  assert.equal(added[0].id, "t");
});

test("таблица координат: пласть и торец, текст с табуляцией", () => {
  const confirmat = { ...createHardware("confirmatEdge", "left"), id: "c" };
  const holes = hardwareHoles([confirmat], 720, 560, 16);
  const rows = holeTable([{ label: "Конфирмат", holes }], 720, 560, 16);
  assert.equal(rows.length, holes.length);
  assert.ok(rows.every((row) => row.purpose === "Конфирмат"));
  const text = holeTableText(rows);
  assert.match(text.split("\n")[0], /^№\tX\tY\tZ/);
});
