import test from "node:test";
import assert from "node:assert/strict";
import {
  example,
  axis,
  snap,
  attached,
  moveNode,
  problem,
  overlap,
} from "../features/constructor/room-layout";

test("Wall snap aligns back on both sides of the diagonal and keeps thickness", () => {
  const r = example(),
    w = r.walls[1],
    g = axis(w);
  for (const side of [-1, 1]) {
    const a = snap({ ...r.items[1], ...g.point(540, side * 350) }, [w]);
    assert.equal(a.angle, side === 1 ? 45 : 225);
    assert.ok(Math.abs(g.local(a).y - (side * a.depth) / 2) < 0.001);
    assert.equal(a.anchor?.offset, 240);
    assert.equal(snap(a, [w], 0).anchor, undefined);
  }
});
test("Shared corner changes both walls, opening keeps offset and furniture stays attached", () => {
  const r = example(),
    point = { x: 4620, y: 280 };
  const changed = moveNode(r, r.walls[0].b, point);
  assert.deepEqual(changed.walls[1].a, point);
  assert.deepEqual(changed.walls[0].b, point);
  assert.deepEqual(changed.openings, r.openings);
  assert.notEqual(changed.items[2].angle, 0);
  assert.equal(problem(changed), "");
  const shorter = moveNode(r, r.walls[2].b, { x: 5500, y: 1700 });
  assert.match(problem(shorter), /Проём/);
  assert.match(problem(moveNode(r, r.walls[0].b, { x: 2000, y: 0 })), /Мебель/);
});
test("Openings cannot overlap and touching cabinets are allowed", () => {
  const r = example();
  assert.equal(problem(r), "");
  assert.match(
    problem({
      ...r,
      openings: [...r.openings, { ...r.openings[0], id: "extra" }],
    }),
    /пересекаются/,
  );
  assert.equal(overlap(r.items[0], r.items[1]), false);
  assert.ok(overlap(r.items[0], { ...r.items[1], angle: 45 }));
  assert.equal(overlap(r.items[0], attached(r.items[2], r.walls)), false);
});
