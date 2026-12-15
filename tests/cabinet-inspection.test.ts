import assert from "node:assert/strict";
import test from "node:test";

import { buildCabinetModel } from "../features/constructor/cabinet-model";
import { buildCabinet, CABINET_KINDS, slideKupeDoor, type CabinetSpec } from "../features/services/cabinet-builder";
import { buildWardrobe, DEFAULT_MODULE } from "../features/services/wardrobe-builder";
import { groupDetailsByMaterial } from "../features/services/bazis-import";
import { matchMaterialToPreset } from "../features/services/bazis-material-match";

const spec: CabinetSpec = {
  kind: "wardrobe", ...CABINET_KINDS.wardrobe.defaults, width: 900,
  height: 2200, depth: 560, doors: 2, drawers: 2,
  hardware: { drawers: "samet-smart", hinges: "hettich-sensys" },
};
const options = { doorOpen: 0, bodyMaterial: "Дуб", facadeMaterial: "Белый" };
const result = buildCabinet(spec, 16);
const model = (frontOpen: Record<string, number> = {}) =>
  buildCabinetModel(spec, 16, result, { ...options, frontOpen });

test("каждая дверь и каждый ящик двигаются независимо", () => {
  const closed = model();
  const moved = model({ "0/door/1": 1, "0/drawer/0": 1 });
  assert.equal(closed.filter((b) => b.motionKey === "0/drawer/0").length, 6);
  assert.equal(closed.filter((b) => b.hinge).length, 2);
  moved.forEach((box, i) => {
    if (box.motionKey === "0/drawer/0") {
      assert.equal(box.matrix[11] - closed[i].matrix[11], result.drawers!.slide * 0.75);
    } else if (box.motionKey === "0/door/1") {
      assert.notDeepEqual(box.matrix, closed[i].matrix);
    } else assert.deepEqual(box.matrix, closed[i].matrix);
    assert.deepEqual(box.info?.drillHoles, closed[i].info?.drillHoles);
  });
});

test("чашки у оси петель, направляющие под поднятым дном, полка над ящиками", () => {
  const boxes = model();
  const runners = boxes.filter((b) => b.runner);
  assert.equal(runners.length, 4);
  assert.ok(runners.every((b) => b.runner?.recess === 12));
  const shelf = boxes.find((b) => b.info?.name.endsWith(": полка над ящиками"));
  assert.equal(shelf?.matrix[7], result.drawers!.shelfAt);
  assert.ok(shelf && shelf.matrix[7] >= result.drawers!.boxesAt[1] + result.drawers!.boxHeight);
  for (const door of boxes.filter((b) => b.hinge)) {
    const cups = door.info?.drillHoles?.filter((h) => h.diameter === 35);
    assert.ok(cups && cups.length >= 2);
    for (const cup of cups) {
      assert.ok(Math.abs(cup.x) < 30 && cup.y > 0 && cup.y < door.sizeY);
      assert.equal(cup.x < 0, door.hinge!.right);
      assert.equal(cup.z, 0);
    }
  }
  const standard = { ...spec, hardware: { drawers: "ball" as const } };
  const ball = buildCabinetModel(standard, 16, buildCabinet(standard, 16), options);
  assert.equal(ball.filter((b) => b.runner && !b.runner.recess).length, 4);
});

test("две однотипные секции не делят команды открывания", () => {
  const section = { ...DEFAULT_MODULE, drawers: 2 };
  const wardrobe = { ...spec, width: 1600, modules: [section, section] };
  const set = buildWardrobe(wardrobe, 16);
  const parts = buildCabinetModel(wardrobe, 16, set, { ...options, frontOpen: { "1/drawer/0": 1 } });
  assert.equal(parts.filter((b) => b.runner && b.runner.out > 0).length, 2);
  assert.ok(parts.some((b) => b.runner?.out === 0 && b.motionKey === "0/drawer/0"));
});

test("толщина из геометрии важнее неоднозначного названия и запасной плиты", () => {
  const rows = [3,16].map((thicknessMm) => ({
    material: "ЛДСП Белый 16 мм", length: 720, width: 600,
    title: "Щит", edgedSides: [], quantity: 1, thicknessMm,
  }));
  const groups = groupDetailsByMaterial(rows);
  assert.equal(groups.length, 2);
  const thin = groups.find((g) => g.thickness === 3)!;
  const material = { id: "ldsp", materialId: "ldsp", label: "ЛДСП", materialName: "ЛДСП", sku: "" };
  assert.equal(matchMaterialToPreset(thin.material, thin.thickness, [
    { ...material, thicknessMm: 10 }, { ...material, thicknessMm: null },
  ]).presetId, null);
});

test("купе открывает один ящик только за сдвинутой дверью", () => {
  const spec: CabinetSpec = { kind: "kupe", ...CABINET_KINDS.kupe.defaults };
  const result = buildCabinet(spec, 16);
  const doors = result.kupe!.doors;
  const kupeShift = slideKupeDoor(doors, [0, 0], 0);
  const closed = buildCabinetModel(spec, 16, result, { ...options, frontOpen: {} });
  assert.ok(closed.every((b) => !b.motionKey));
  const available = buildCabinetModel(spec, 16, result, { ...options, kupeShift, frontOpen: {} });
  const key = available.find((b) => b.runner)?.motionKey;
  assert.ok(key);
  const opened = buildCabinetModel(spec, 16, result, { ...options, kupeShift, frontOpen: { [key]: 1 } });
  assert.equal(opened.filter((b) => b.runner && b.runner.out > 0).length, 2);
});
