import type { Room } from "./room-layout";
import { bounds, type Camera, type world } from "./room-world";

// A 400 mm diameter walking envelope. Project boxes to the horizontal plane.
export function walking(room: Room, solids: ReturnType<typeof world>) {
  const obstacles: {
    x: number;
    z: number;
    c: number;
    s: number;
    a: number;
    b: number;
  }[] = [];
  for (const i of room.items) {
    const angle = (i.angle * Math.PI) / 180;
    obstacles.push({
      x: i.x,
      z: i.y,
      c: Math.cos(angle),
      s: Math.sin(angle),
      a: i.width / 2,
      b: i.depth / 2,
    });
  }
  for (const { points: p, wall, id } of solids) {
    if (wall === undefined && !id) continue;
    if (
      Math.min(...p.map((q) => q[1])) > 1750 ||
      Math.max(...p.map((q) => q[1])) <= 0
    )
      continue;
    const dx = p[1][0] - p[0][0],
      dz = p[1][2] - p[0][2],
      w = Math.hypot(dx, dz);
    if (!w) continue;
    const c = dx / w,
      s = dz / w;
    obstacles.push({
      x: (p[0][0] + p[7][0]) / 2,
      z: (p[0][2] + p[7][2]) / 2,
      c,
      s,
      a: w / 2,
      b: Math.abs((p[7][2] - p[0][2]) * c - (p[7][0] - p[0][0]) * s) / 2,
    });
  }
  function clear(x: number, z: number) {
    return !obstacles.some((o) => {
      const u = x - o.x,
        v = z - o.z,
        a = Math.max(0, Math.abs(u * o.c + v * o.s) - o.a),
        b = Math.max(0, Math.abs(v * o.c - u * o.s) - o.b);
      return a * a + b * b < 200 ** 2;
    });
  }
  function start(cam: Camera) {
    const { x, z, w, d } = bounds(room);
    const edges = room.walls.flatMap((t) => [t.a, t.b]);
    const closed =
      edges.length &&
      edges.every(
        (p) => edges.filter((q) => p.x === q.x && p.y === q.y).length === 2,
      );
    const inside = (a: number, b: number) =>
      !closed ||
      room.walls.filter(
        ({ a: p, b: q }) =>
          p.y > b !== q.y > b &&
          a < p.x + ((q.x - p.x) * (b - p.y)) / (q.y - p.y),
      ).length %
        2 ===
        1;
    for (let k = 0; k <= 60; k++)
      for (let j = 0; j < Math.max(1, k * 6); j++) {
        const angle = (j / Math.max(1, k * 6)) * Math.PI * 2;
        const X = x + (Math.sin(angle) * k * w) / 60,
          Z = z + d * 0.28 + (Math.cos(angle) * k * d) / 60;
        if (clear(X, Z) && inside(X, Z))
          return {
            ...cam,
            x: X,
            z: Z,
            y: 1550,
            radius: 0,
            yaw: 0.31,
            pitch: 0.36,
          };
      }
    return cam;
  }
  function step(cam: Camera, dx: number, dz: number) {
    if (cam.radius) return { ...cam, x: cam.x + dx, z: cam.z + dz };
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 20));
    let { x, z } = cam;
    for (let j = 0; j < Math.min(n, 500); j++) {
      const X = x + dx / n,
        Z = z + dz / n;
      if (clear(X, Z)) {
        x = X;
        z = Z;
      } else if (clear(X, z)) x = X;
      else if (clear(x, Z)) z = Z;
      else break;
    }
    return { ...cam, x, z };
  }
  return { clear, step, start };
}
