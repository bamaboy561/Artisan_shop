import test from "node:test";
import assert from "node:assert/strict";
import {
  calculate,
  csv,
  isCabinet,
} from "../features/constructor/room-cabinet";
import { attached, example } from "../features/constructor/room-layout";
import { buildCabinetModel } from "../features/constructor/cabinet-model";

test("Plan footprint and front dimensions stay linked after changing width", () => {
  const r = example(),
    i = r.items.find((i) => i.id === "cab")!;
  const old = calculate(i);
  const newItem = attached(
    {
      ...i,
      width: 1400,
      cabinet: { ...old.setup, shelves: 2, front: 19, outside: "Терракота" },
    },
    r.walls,
  );
  const m = calculate(newItem);
  assert.equal(m.spec.width, 1400);
  assert.equal(m.result.shelvesAt.length, 2);
  assert.equal(m.result.doorWidth, old.result.doorWidth - 100);
  assert.deepEqual(newItem.anchor, i.anchor);
  assert.ok(m.rows.some((row) => row[1] === "Терракота" && row[4] === 19));
  assert.equal(calculate(i).result.shelvesAt.length, 4);
  const boxes = buildCabinetModel(m.spec, 16, m.result, {
    doorOpen: 0,
    bodyMaterial: "ЛДСП",
    facadeMaterial: "МДФ",
    facadeThickness: 19,
  });
  assert.ok(
    boxes.some(
      (b) =>
        b.tone === 1 && b.thickness === 19 && b.sizeX === m.result.doorWidth,
    ),
  );
});
test("Whole room BOM includes each cabinet, backs and bottoms but excludes loose furniture", () => {
  const r = example(),
    out = csv(r.items);
  assert.equal(r.items.filter(isCabinet).length, 5);
  assert.equal(out.match(/"Деталь"/g)?.length, 5);
  assert.ok(
    out.includes("Задняя стенка") &&
      out.includes("Дно ящика") &&
      !out.includes("Холодильник") &&
      !out.includes("Стол"),
  );
  const sink = calculate(r.items.find((i) => i.name === "Мойка")!);
  assert.equal(sink.result.back, null);
});
test("A failed runner fit is reported in the export", () => {
  const i = example().items.find((i) => i.name === "Ящики")!;
  const invalid = {
    ...i,
    cabinet: { ...calculate(i).setup, slideLength: 600 },
  };
  const result = calculate(invalid).result;
  assert.ok(result.problems.length);
  assert.ok(csv([invalid]).includes(result.problems[0]));
});
