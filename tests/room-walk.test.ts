import test from "node:test";
import assert from "node:assert/strict";
import { walking } from "../features/constructor/room-walk";
import { world, overview } from "../features/constructor/room-world";
import { example, type Room } from "../features/constructor/room-layout";
const room: Room = {
  walls: [{ id: "w", a: { x: -3000, y: 0 }, b: { x: 3000, y: 0 } }],
  items: [],
  openings: [],
};
const cam = { ...overview(room), x: 0, z: 1000, radius: 0 };
const path = (r: Room) => walking(r, world(r, {}));
test("wheel and keyboard cannot tunnel through a wall", () => {
  assert.ok(path(room).step(cam, 0, -6000).z >= 245);
});
test("doors allow passage but windows block it", () => {
  for (const type of ["door", "window"] as const) {
    const r: Room = {
      ...room,
      openings: [
        {
          type,
          id: "a",
          wall: "w",
          width: 900,
          offset: 2550,
          flip: false,
          reverse: false,
        },
      ],
    };
    assert.equal(path(r).step(cam, 0, -2000).z < 0, type === "door");
  }
});
test("rotated furniture and diagonal walls block movement", () => {
  const r = {
    ...room,
    walls: [],
    items: [
      { x: 0, y: 0, id: "x", name: "Стол", width: 1200, depth: 400, angle: 45 },
    ],
  };
  assert.ok(path(r).step(cam, 0, -3000).z > 0);
  assert.ok(
    path({
      ...room,
      walls: [{ id: "w", a: { x: -2000, y: -2000 }, b: { x: 2000, y: 2000 } }],
    }).step(cam, 0, -3000).z > 0,
  );
});
test("spawn is free and an open drawer blocks more floor space", () => {
  const r = example(),
    p = path(r),
    v = p.start(overview(r));
  assert.equal(v.radius, 0);
  assert.ok(p.clear(v.x, v.z));
  const i = r.items.find((i) => i.name === "Ящики")!;
  assert.ok(p.clear(i.x, 900));
  assert.ok(!walking(r, world(r, { [i.id]: 1 })).clear(i.x, 900));
});
