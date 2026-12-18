export type P = { x: number; y: number };
export type Wall = { id: string; a: P; b: P };
export type Opening = {
  id: string;
  wall: string;
  type: "door" | "window";
  offset: number;
  width: number;
  flip: boolean;
  reverse: boolean;
};
export type Item = P & {
  cabinet?: import("./room-cabinet").Setup;
  id: string;
  name: string;
  width: number;
  depth: number;
  angle: number;
  anchor?: { wall: string; side: number; offset: number };
};
export type Room = { walls: Wall[]; items: Item[]; openings: Opening[] };
export const len = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
export const clamp = (x: number, a: number, b: number) =>
  Math.max(a, Math.min(x, b));
export function axis(w: Wall) {
  const L = len(w.a, w.b),
    angle = Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x);
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return {
    L,
    angle: (angle * 180) / Math.PI,
    point: (d: number, n = 0) => ({
      x: w.a.x + c * d - s * n,
      y: w.a.y + s * d + c * n,
    }),
    local: (p: P) => ({
      x: (p.x - w.a.x) * c + (p.y - w.a.y) * s,
      y: -(p.x - w.a.x) * s + (p.y - w.a.y) * c,
    }),
  };
}
export function attached(i: Item, walls: Wall[]): Item {
  const a = i.anchor,
    w = walls.find((v) => v.id === a?.wall);
  if (!a || !w) return i;
  const g = axis(w);
  return {
    ...i,
    ...g.point(a.offset + i.width / 2, (a.side * i.depth) / 2),
    angle: (g.angle + (a.side < 0 ? 180 : 0) + 360) % 360,
  };
}
export function snap(i: Item, walls: Wall[], threshold = 140): Item {
  const free = { ...i, anchor: undefined };
  let best: Item = free,
    dist = threshold;
  for (const w of walls) {
    const g = axis(w),
      p = g.local(i);
    if (g.L < i.width || p.x < 0 || p.x > g.L) continue;
    const offset = clamp(Math.round(p.x - i.width / 2), 0, g.L - i.width);
    const score = Math.hypot(
      Math.max(0, Math.abs(p.y) - i.depth / 2),
      offset + i.width / 2 - p.x,
    );
    if (score < dist) {
      dist = score;
      best = attached(
        { ...i, anchor: { wall: w.id, side: p.y < 0 ? -1 : 1, offset } },
        walls,
      );
    }
  }
  return best;
}
export function moveNode(r: Room, from: P, to: P): Room {
  const walls = r.walls.map((w) => ({
    ...w,
    a: len(w.a, from) < 0.01 ? to : w.a,
    b: len(w.b, from) < 0.01 ? to : w.b,
  }));
  return { ...r, walls, items: r.items.map((i) => attached(i, walls)) };
}
export function problem(r: Room) {
  for (const w of r.walls) {
    const L = len(w.a, w.b);
    if (!Number.isFinite(L) || L < 100) return "Минимальная длина стены 100 мм";
    const holes = r.openings
      .filter((o) => o.wall === w.id)
      .sort((a, b) => a.offset - b.offset);
    for (const [k, o] of holes.entries()) {
      if (o.offset < 0 || o.offset + o.width > L + 0.01)
        return "Проём выходит за край стены";
      if (k && holes[k - 1].offset + holes[k - 1].width > o.offset)
        return "Проёмы пересекаются";
    }
    for (const i of r.items)
      if (
        i.anchor?.wall === w.id &&
        (i.anchor.offset < 0 || i.anchor.offset + i.width > L + 0.01)
      )
        return "Мебель выходит за край стены. Сначала переместите её.";
  }
  return "";
}
export function overlap(a: Item, b: Item) {
  const rad = (i: Item) => (i.angle * Math.PI) / 180;
  const radius = (i: Item, t: number) =>
    (Math.abs(Math.cos(rad(i) - t)) * i.width +
      Math.abs(Math.sin(rad(i) - t)) * i.depth) /
    2;
  return [rad(a), rad(b)].every((u) =>
    [u, u + Math.PI / 2].every(
      (t) =>
        Math.abs((a.x - b.x) * Math.cos(t) + (a.y - b.y) * Math.sin(t)) <
        radius(a, t) + radius(b, t) - 0.01,
    ),
  );
}
export function example(): Room {
  const pts = [
    [0, 0],
    [4700, 0],
    [5500, 800],
    [5500, 3700],
    [0, 3700],
  ].map(([x, y]) => ({ x, y }));
  const walls = pts.map((a, i) => ({
    id: "w" + i,
    a,
    b: pts[(i + 1) % pts.length],
  }));
  const items: Item[] = [
    ["Холодильник", 600, 660],
    ["Ящики", 600, 570],
    ["Мойка", 800, 570],
    ["Посудомойка", 600, 600],
    ["Варочная", 600, 570],
    ["Тумба", 600, 570],
  ].map(([name, width, depth], i) =>
    attached(
      {
        id: "i" + i,
        name: String(name),
        width: +width,
        depth: +depth,
        x: 0,
        y: 0,
        angle: 0,
        anchor: {
          wall: "w0",
          side: 1,
          offset: [0, 650, 1250, 2050, 2650, 3250][i],
        },
      },
      walls,
    ),
  );
  items.push(
    {
      id: "desk",
      name: "Стол",
      width: 1450,
      depth: 800,
      x: 3040,
      y: 2140,
      angle: 0,
    },
    attached(
      {
        id: "cab",
        name: "Шкаф",
        width: 1600,
        depth: 600,
        x: 0,
        y: 0,
        angle: 0,
        anchor: { wall: "w4", side: 1, offset: 850 },
      },
      walls,
    ),
  );
  return {
    walls,
    items,
    openings: [
      {
        id: "win",
        type: "window",
        width: 1650,
        wall: "w2",
        offset: 420,
        flip: false,
        reverse: false,
      },
      {
        id: "door",
        type: "door",
        wall: "w3",
        offset: 3580,
        width: 900,
        flip: false,
        reverse: false,
      },
    ],
  };
}
