import test from "node:test";
import assert from "node:assert/strict";
import {
  KITCHEN_DEFAULTS,
  kitchenPreset,
  buildKitchen,
  type KitchenLayout,
} from "../features/services/kitchen-builder";
import {
  dropAt,
  relocate,
  alignHood,
  hoodOffsets,
  footprint,
} from "../features/constructor/kitchen-floor";
const sample = (layout: KitchenLayout) => ({
  ...KITCHEN_DEFAULTS,
  layout,
  walls: kitchenPreset(layout),
});
test("left and right wall follow the 3D coordinate system", () => {
  assert.deepEqual(footprint(3000, 2, 650, 600, 560), {
    x: 2440,
    y: 650,
    width: 560,
    height: 600,
  });
  assert.deepEqual(footprint(3000, 1, 650, 600, 560), {
    x: 0,
    y: 650,
    width: 560,
    height: 600,
  });
  const s = sample("u"),
    r = buildKitchen(s, 16, 18);
  assert.deepEqual(dropAt(s.walls, r.modules, "base", 2900, 1400), {
    wall: 2,
    row: "base",
    index: 1,
  });
  assert.equal(dropAt(s.walls, r.modules, "top", 120, 510).wall, 1);
});
test("transfer keeps identity, machining and contents and never modifies source", () => {
  const s = sample("corner");
  const original = (s.walls[0].base[1] = {
    ...s.walls[0].base[1],
    workId: "custom",
    shelves: 2,
  });
  const before = JSON.stringify(s);
  const moved = relocate(
    s.walls,
    { wall: 0, row: "base", index: 1 },
    { wall: 1, row: "base", index: 2 },
  )!;
  assert.equal(moved.walls[1].base[2], original);
  assert.equal(moved.selected, "2-Н3");
  assert.equal(JSON.stringify(s), before);
  assert.ok(
    buildKitchen({ ...s, walls: moved.walls }, 16, 18).problems.some((p) =>
      p.includes("Стена 2"),
    ),
  );
  assert.equal(
    relocate(
      s.walls,
      { wall: 0, row: "base", index: 1 },
      { wall: 1, row: "top", index: 2 },
    ),
    null,
  );
  const same = relocate(
    s.walls,
    { wall: 0, row: "base", index: 1 },
    { wall: 0, row: "base", index: 4 },
  )!;
  assert.equal(same.walls[0].base[3], original);
});
test("align by adding empty upper space without changing the bill of parts", () => {
  for (const layout of ["corner", "u"] as const) {
    const s = sample(layout),
      r = buildKitchen(s, 16, 18);
    assert.equal(hoodOffsets(r.modules)[0].delta, 328);
    const aligned = alignHood(s.walls, r.modules, 1)!;
    const changed = buildKitchen({ ...s, walls: aligned.walls }, 16, 18);
    assert.deepEqual(hoodOffsets(changed.modules), []);
    assert.equal(changed.parts.length, r.parts.length);
    assert.deepEqual(changed.problems, []);
    assert.equal(aligned.selected, "2-В2");
    s.walls[1].length = 1750;
    assert.equal(alignHood(s.walls, r.modules, 1), null);
  }
  const straight = sample("line");
  assert.deepEqual(hoodOffsets(buildKitchen(straight, 16, 18).modules), []);
});
