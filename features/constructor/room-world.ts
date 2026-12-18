import { stock } from "./room-stock";
import { illumination } from "./room-light";
import { axis, type Room } from "./room-layout";
import { calculate, finishes, isCabinet } from "./room-cabinet";
import { buildCabinetModel } from "./cabinet-model";
type Solid = {
  decor?: string;
  sheen?: string;
  points: number[][];
  color: string;
  id: string;
  wall?: number;
};
export function bounds(room: Room) {
  const pts = [
    ...room.walls.flatMap((w) => [w.a, w.b]),
    ...room.items.flatMap((i) =>
      [-1, 1].map((k) => ({
        x: i.x + (k * i.width) / 2,
        y: i.y + (k * i.depth) / 2,
      })),
    ),
  ];
  if (!pts.length) pts.push({ x: 0, y: 0 }, { x: 4000, y: 3000 });
  const xs = pts.map((p) => p.x),
    zs = pts.map((p) => p.y),
    left = Math.min(...xs),
    top = Math.min(...zs),
    w = Math.max(1000, Math.max(...xs) - left),
    d = Math.max(1000, Math.max(...zs) - top);
  return { x: left + w / 2, z: top + d / 2, left, top, w, d };
}
export function world(room: Room, open: Record<string, number>) {
  const solids: Solid[] = [];
  let id = "",
    wall: number | undefined;
  function frame(x: number, z: number, angle: number) {
    const a = (angle * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    return (
      l: number,
      h: number,
      t: number,
      w: number,
      y: number,
      d: number,
      color: string,
      m?: number[],
    ) => {
      const points = Array.from({ length: 8 }, (_, k) => {
        const u = l + (k & 1 ? w : 0),
          v = h + (k & 2 ? y : 0),
          q = t + (k & 4 ? d : 0);
        const [X, Y, Z] = m
          ? [0, 4, 8].map(
              (j) => m[j] * u + m[j + 1] * v + m[j + 2] * q + m[j + 3],
            )
          : [u, v, q];
        return [x + c * X - s * Z, Y, z + s * X + c * Z];
      });
      solids.push({ points, color, id, wall });
    };
  }
  const b = bounds(room),
    floor = frame(b.left, b.top, 0);
  const strips = Math.min(50, Math.ceil(b.d / 240));
  // Slice closed wall contours at each vertex so diagonal walls trim the floor.
  const ends = room.walls.flatMap((w) => [w.a, w.b]);
  const closed =
    ends.length > 0 &&
    ends.every(
      (p) => ends.filter((q) => p.x === q.x && p.y === q.y).length === 2,
    );
  const cuts = [
    ...new Set([
      ...Array.from(
        { length: strips + 1 },
        (_, n) => b.top + (n * b.d) / strips,
      ),
      ...ends.map((p) => p.y),
    ]),
  ].sort((a, b) => a - b);
  for (let n = 1; n < cuts.length; n++) {
    const lo = cuts[n - 1],
      hi = cuts[n],
      mid = (lo + hi) / 2;
    const shade = ["#e2cfb6", "#e7d6c0", "#e4d2bb"][n % 3];
    if (!closed) {
      floor(0, -60, lo - b.top, b.w, 60, hi - lo, shade);
      continue;
    }
    const sides = room.walls
      .filter((w) => w.a.y > mid !== w.b.y > mid)
      .map(
        (w) => (z: number) =>
          w.a.x + ((w.b.x - w.a.x) * (z - w.a.y)) / (w.b.y - w.a.y),
      )
      .sort((a, b) => a(mid) - b(mid));
    for (let j = 1; j < sides.length; j += 2) {
      const points = Array.from({ length: 8 }, (_, k) => {
        const z = k & 4 ? hi : lo;
        return [sides[j - 1 + (k & 1)](z), k & 2 ? 0 : -60, z];
      });
      solids.push({ points, id: "", color: shade });
    }
  }
  room.walls.forEach((w, k) => {
    wall = k;
    const g = axis(w),
      box = frame(w.a.x, w.a.y, g.angle);
    const panel = (x: number, y: number, width: number, height: number) => {
      if (width > 0 && height > 0) box(x, y, -45, width, height, 90, "#f5f2e9");
    };
    let last = 0;
    for (const o of room.openings
      .filter((o) => o.wall === w.id)
      .sort((a, b) => a.offset - b.offset)) {
      const x = o.offset,
        l = o.width;
      panel(last, 0, x - last, 2700);
      panel(x, 2200, l, 500);
      if (o.type === "window") {
        panel(x, 0, l, 900);
        box(x, 900, -9, l, 1300, 18, "#c1e2ec");
        for (const a of [0, l / 2 - 20, l - 40])
          box(x + a, 900, -30, 40, 1300, 60, "#ffffff");
        box(x - 30, 865, -110, l + 60, 35, 220, "#ffffff");
      } else {
        for (const a of [0, l - 50])
          box(x + a, 0, -60, 50, 2200, 120, "#b88b63");
        box(x, 2150, -60, l, 50, 120, "#b88b63");
      }
      last = x + l;
    }
    panel(last, 0, g.L - last, 2700);
  });
  wall = undefined;
  for (const i of room.items) {
    const w = i.width,
      d = i.depth,
      a = (i.angle * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    const box = frame(
      i.x - (c * w) / 2 + (s * d) / 2,
      i.y - (s * w) / 2 - (c * d) / 2,
      i.angle,
    );
    id = "";
    if (isCabinet(i)) {
      id = i.id;
      const { spec, setup: p, result } = calculate(i);
      const lift = i.name === "Навесной" ? 1450 : 0;
      for (const part of buildCabinetModel(spec, p.body, result, {
        bodyMaterial: p.inside,
        facadeMaterial: p.outside,
        facadeThickness: p.front,
        doorOpen: open[id] ?? 0,
        fullTravel: true,
      })) {
        const m = part.matrix.slice();
        m[7] += lift;
        box(
          part.x,
          part.y,
          0,
          part.sizeX,
          part.sizeY,
          part.thickness,
          [
            finishes[p.inside],
            finishes[p.outside],
            "#b99e80",
            "#ffeab4",
            "#dee2e0",
            "#838882",
          ][part.tone] || "#999999",
          m,
        );
        if (part.tone === 1 || part.tone === 0)
          solids[solids.length - 1].decor =
            p.links?.[part.tone === 1 ? "outside" : "inside"];
        if (part.tone === 1)
          solids[solids.length - 1].sheen = p.sheen ?? "silk";
      }
      if (spec.kind === "base") {
        const th = stock.get(p.links?.worktop ?? "")?.thickness ?? 36,
          panel = stock.get(p.links?.panel ?? "");
        if (panel) {
          box(0, p.height + th, 0, w, 600, panel.thickness, "#d7d3cc");
          solids[solids.length - 1].decor = panel.slug;
        }
        const start = solids.length;
        if (i.name !== "Мойка") box(0, p.height, 0, w, th, d + 35, "#efe8db");
        if (i.name === "Мойка") {
          const y = p.height,
            L = w * 0.14,
            T = d * 0.19,
            W = w - 2 * L,
            D = d * 0.65;
          for (const x of [0, L + W]) box(x, y, 0, L, th, d + 35, "#efe8db");
          box(L, y, 0, W, th, T, "#efe8db");
          box(L, y, T + D, W, th, d + 35 - T - D, "#efe8db");
          for (const x of [L - 12, L + W - 6])
            box(x, y, T - 12, 18, th + 6, D + 24, "#b1b9ba");
          for (const z of [T - 12, T + D - 6])
            box(L, y, z, W, th + 6, 18, "#b1b9ba");
          box(L, y + 1, T, W, 2, D, "#596967");
          box(w * 0.47, y + 3, d * 0.43, w * 0.06, 3, 42, "#222829");
          box(w * 0.5, y + th + 165, 190, 28, 30, 30, "#535e5e");
          box(w * 0.5, p.height + th, 50, 28, 220, 28, "#535e5e");
          box(w * 0.5, p.height + th + 194, 50, 28, 26, 170, "#535e5e");
        }
        for (let k = start; k < solids.length; k++)
          if (solids[k].color === "#efe8db") solids[k].decor = p.links?.worktop;
        if (i.name === "Варочная") {
          const y = p.height + th,
            L = (w - 592) / 2,
            T = (d + 35 - 522) / 2;
          box(L + 16, y - 51, T + 16, 560, 51, 490, "#272b2c");
          box(L, y, T, 592, 5, 522, "#313738");
          for (const [x, z, r] of [
            [145, 124, 90],
            [145, 348, 105],
            [447, 124, 72],
            [447, 348, 90],
          ]) {
            for (let j = 0; j < 48; j++) {
              const a = (j * Math.PI) / 24,
                cos = Math.cos(a),
                sin = Math.sin(a);
              box(-r * 0.069, 0, -1.6, r * 0.138, 1, 3.2, "#b2babc", [
                cos,
                0,
                sin,
                L + x + sin * r,
                0,
                1,
                0,
                y + 5,
                -sin,
                0,
                cos,
                T + z + cos * r,
              ]);
            }
          }
          for (let j = 0; j < 9; j++)
            box(L + 193 + j * 25, y + 5, T + 478, 12, 1, 6, "#d4d5cf");
        }
      }
    } else if (i.name === "Стол" || i.name === "Стул") {
      const chair = i.name === "Стул",
        height = chair ? 435 : 725;
      box(0, height, 0, w, 45, d, "#bb885c");
      for (const x of [35, w - 85])
        for (const z of [35, d - 85]) box(x, 0, z, 50, height, 50, "#464640");
      if (chair) box(0, height, 0, w, 450, 45, "#bb885c");
    } else if (i.name === "Диван") {
      box(0, 0, 0, w, 430, d, "#b5af9d");
      box(0, 430, 0, w, 430, 200, "#a39a89");
    } else {
      const fridge = i.name === "Холодильник";
      const H = fridge ? 1860 : 845,
        metal = fridge ? "#b1b9ba" : "#f4f4f1";
      box(0, 0, 0, w, fridge ? H : 813, d - 65, "#72797b");
      box(0, 15, d - 65, w, 60, 45, "#333638");
      if (fridge) {
        box(1, 48, d - 65, w - 2, 628, 65, metal);
        box(1, 702, d - 65, w - 2, H - 702, 65, metal);
        box(5, 676, d - 65, w - 10, 26, 38, "#252b30");
        box(w * 0.41, H - 115, d, w * 0.18, 18, 0.5, "#545c60");
      } else {
        box(0, 80, d - 65, w, 625, 65, metal);
        box(0, 708, d - 65, w, 105, 64, metal);
        box(0, 814, 0, w, 31, d, metal);
        box(w * 0.31, 715, d - 0.5, w * 0.38, 37, 1, "#353635");
        box(w * 0.39, 764, d - 0.5, w * 0.22, 40, 1, "#212425");
        for (let j = 0; j < 6; j++)
          box(w * 0.65 + j * w * 0.05, 775, d - 0.5, 15, 8, 1, "#343739");
        box(w * 0.46, 778, d + 0.6, 40, 5, 0.1, "#d35e33");
      }
    }
  }
  return solids;
}
export type Camera = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  radius: number;
};
export function overview(room: Room): Camera {
  const { x, z, w, d } = bounds(room);
  return {
    x,
    y: 850,
    z,
    yaw: 0.34,
    pitch: 0.59,
    radius: Math.max(4500, w * 1.48, d * 1.85),
  };
}
export function render(
  canvas: HTMLCanvasElement,
  room: Room,
  solids: Solid[],
  cam: Camera,
  selected: string,
  cut: boolean,
  evening = false,
) {
  const ctx = canvas.getContext("2d")!,
    ratio = Math.min(1.75, Math.max(1.35, devicePixelRatio || 1));
  const w = Math.max(1, Math.round(canvas.clientWidth * ratio)),
    h = Math.max(1, Math.round(canvas.clientHeight * ratio));
  if (w !== canvas.width || h !== canvas.height) {
    canvas.width = w;
    canvas.height = h;
  }
  const img = ctx.createImageData(w, h),
    depth = new Float32Array(w * h),
    ids = new Int32Array(w * h),
    surface = new Int32Array(w * h);
  const c = Math.cos(cam.yaw),
    s = Math.sin(cam.yaw),
    u = Math.cos(cam.pitch),
    v = Math.sin(cam.pitch),
    f = Math.min(w * 0.93, h * 1.16);
  const center = bounds(room);
  const hidden = room.walls.map((w) => {
    const g = axis(w);
    return (
      cut &&
      cam.radius > 0 &&
      g.local({ x: center.x, y: center.z }).y *
        g.local({
          x: cam.x + cam.radius * s * u,
          y: cam.z + cam.radius * c * u,
        }).y <
        0
    );
  });
  const palette = new Map(room.items.map((i, k) => [i.id, k + 1]));
  const chosen = palette.get(selected);
  for (const [index, solid] of solids.entries()) {
    if (solid.wall !== undefined && hidden[solid.wall]) continue;
    const key = palette.get(solid.id) || 0;
    const points = solid.points.map(([X, Y, Z]) => {
      const x = X - cam.x,
        y = Y - cam.y,
        z = Z - cam.z,
        t = s * x + c * z;
      return [c * x - s * z, v * t - u * y, cam.radius - u * t - v * y];
    });
    const rgb = [1, 3, 5].map((k) => parseInt(solid.color.slice(k, k + 2), 16));
    for (const face of [
      [0, 1, 3, 2],
      [4, 5, 7, 6],
      [0, 4, 6, 2],
      [1, 5, 7, 3],
      [0, 1, 5, 4],
      [2, 3, 7, 6],
    ]) {
      const polygon: number[][] = [];
      for (let j = 0; j < 4; j++) {
        const p = points[face[j]],
          q = points[face[(j + 1) % 4]];
        if (p[2] >= 30) polygon.push(p);
        if (p[2] >= 30 !== q[2] >= 30)
          polygon.push(
            p.map((a, k) => a + ((q[k] - a) * (30 - p[2])) / (q[2] - p[2])),
          );
      }
      if (polygon.length < 3) continue;
      const poly = polygon.map(([x, y, z]) => [
        w / 2 + (f * x) / z,
        h / 2 + (f * y) / z,
        1 / z,
      ]);
      const [a, b, , e] = face.map((k) => solid.points[k]);
      const r = b.map((n, k) => n - a[k]),
        t = e.map((n, k) => n - a[k]);
      const nx = r[1] * t[2] - r[2] * t[1],
        ny = r[2] * t[0] - r[0] * t[2],
        nz = r[0] * t[1] - r[1] * t[0];
      const light =
        0.72 +
        (0.32 * Math.abs(ny) + 0.19 * Math.abs(nz) + 0.055 * Math.abs(nx)) /
          (Math.hypot(nx, ny, nz) || 1);
      const ys = poly.map((p) => p[1]),
        low = Math.min(...ys),
        high = Math.max(...ys);
      for (let y = Math.max(0, Math.ceil(low)); y < Math.min(h, high); y++) {
        let l = Infinity,
          right = -Infinity,
          dl = 0,
          dr = 0;
        for (let k = 0; k < poly.length; k++) {
          const p = poly[k],
            q = poly[(k + 1) % poly.length];
          if (p[1] > y === q[1] > y) continue;
          const alpha = (y - p[1]) / (q[1] - p[1]),
            x = p[0] + alpha * (q[0] - p[0]),
            z = p[2] + alpha * (q[2] - p[2]);
          if (x < l) {
            l = x;
            dl = z;
          }
          if (x > right) {
            right = x;
            dr = z;
          }
        }
        for (let x = Math.max(0, Math.ceil(l)); x < Math.min(w, right); x++) {
          const k = y * w + x,
            z = dl + ((dr - dl) * (x - l)) / (right - l);
          if (z <= depth[k]) continue;
          depth[k] = z;
          ids[k] = key;
          surface[k] = index;
          const edge = Math.min(x - l, right - x, y - low, high - y) < 0.8;
          const shade =
            light *
            (edge ? (key ? 0.65 : 0.94) : 1) *
            (0.86 + 0.14 * Math.min(1, z * 3900));
          for (let j = 0; j < 3; j++) img.data[k * 4 + j] = rgb[j] * shade;
          img.data[k * 4 + 3] = 255;
        }
      }
    }
  }
  const shader = illumination(room, solids, evening);
  for (let k = 0; k < depth.length; k++) {
    if (!depth[k]) continue;
    const dist = 1 / depth[k],
      horizontal = (((k % w) - w / 2) * dist) / f,
      vertical = ((Math.floor(k / w) - h / 2) * dist) / f;
    const t = (cam.radius - dist) * u + vertical * v;
    shader(
      img.data,
      k * 4,
      surface[k],
      cam.x + horizontal * c + t * s,
      cam.y + (cam.radius - dist) * v - vertical * u,
      cam.z - horizontal * s + t * c,
    );
  }
  if (chosen)
    for (let k = w; k < ids.length - w; k++)
      if (
        ids[k] === chosen &&
        (ids[k - 2] !== chosen ||
          ids[k + 2] !== chosen ||
          ids[k - w] !== chosen ||
          ids[k + w] !== chosen)
      ) {
        img.data[k * 4] = 237;
        img.data[k * 4 + 1] = 120;
        img.data[k * 4 + 2] = 45;
      }
  ctx.putImageData(img, 0, 0);
  return (x: number, y: number) =>
    room.items[ids[Math.floor(y * ratio) * w + Math.floor(x * ratio)] - 1]?.id;
}
