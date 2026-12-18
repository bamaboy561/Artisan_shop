import { catalog, catalogColors } from "./room-decors";
import { axis, type Room } from "./room-layout";
import { bounds, type world } from "./room-world";
import { finishes } from "./room-cabinet";
const pixels = new Map<string, Uint8ClampedArray>();
let loading: Promise<void> | undefined;
export function loadSwatches() {
  return (loading ??= Promise.all(
    Object.entries(catalogColors).map(async ([label, color]) => {
      const img = new Image();
      img.src = catalog[label].src;
      try {
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 384;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0, 384, 384);
        pixels.set(color, ctx.getImageData(0, 0, 384, 384).data);
      } catch {
        return;
      }
    }),
  ).then(() => {}));
}
const grain = new Float32Array(256 * 256);
for (let n = 0; n < grain.length; n++) {
  const x = n % 256,
    y = n >> 8;
  const v =
    y +
    3 * Math.sin(x * 0.025 + y * 0.1) +
    1.7 * Math.sin(x * 0.049 - y * 0.056);
  grain[n] =
    0.046 * Math.sin(v * 0.75) +
    0.03 * Math.sin(v * 2.4) +
    0.025 * Math.cos(v * 1.27 + x * 0.06) +
    0.015 * Math.sin(n * 432.417);
}
const wood = [
  "#bb885c",
  "#e2cfb6",
  "#e7d6c0",
  "#e4d2bb",
  finishes["Дуб натуральный"],
  "#b88b63",
];
export function illumination(
  room: Room,
  solids: ReturnType<typeof world>,
  evening: boolean,
) {
  const { left, top, w, d, x: cx, z: cz } = bounds(room);
  const windows = room.openings
    .filter((o) => o.type === "window")
    .flatMap((o) => {
      const wall = room.walls.find((w) => w.id === o.wall);
      return wall ? [axis(wall).point(o.offset + o.width / 2)] : [];
    });
  const cell = Math.max(35, w / 240, d / 240),
    side = 256;
  const height = new Float32Array(side * side);
  for (const { points: p, wall } of solids) {
    if (wall !== undefined) continue;
    const y = Math.max(...p.map((q) => q[1]));
    if (y <= 0 || Math.min(...p.map((q) => q[1])) > 1500) continue;
    const x = (p[0][0] - left) / cell,
      z = (p[0][2] - top) / cell;
    const a = (p[1][0] - p[0][0]) / cell,
      b = (p[1][2] - p[0][2]) / cell,
      c = (p[4][0] - p[0][0]) / cell,
      e = (p[4][2] - p[0][2]) / cell;
    const m = Math.ceil(Math.hypot(a, b)),
      n = Math.ceil(Math.hypot(c, e));
    for (let i = 0; i <= m; i++)
      for (let j = 0; j <= n; j++) {
        const u = Math.round(x + (a * i) / (m || 1) + (c * j) / (n || 1)),
          v = Math.round(z + (b * i) / (m || 1) + (e * j) / (n || 1));
        if (u >= 0 && u < side && v >= 0 && v < side)
          height[u + v * side] = Math.max(y, height[u + v * side]);
      }
  }
  const maps = solids.map(({ color }) => {
    const data = pixels.get(color);
    return data
      ? { data, avg: [1, 3, 5].map((k) => parseInt(color.slice(k, k + 2), 16)) }
      : null;
  });
  const types = solids.map(({ color }) =>
    wood.includes(color)
      ? 1
      : color === "#efe8db"
        ? 2
        : color === "#b1b9ba" || color === "#869594"
          ? 3
          : color === "#c1e2ec"
            ? 4
            : color === "#313738"
              ? 5
              : 0,
  );
  return function shade(
    out: Uint8ClampedArray,
    k: number,
    index: number,
    x: number,
    y: number,
    z: number,
  ) {
    const map = maps[index];
    if (map) {
      const j =
        4 *
        ((Math.floor(Math.abs(x + z) * 0.22 + index * 111) % 384) +
          384 * (Math.floor(Math.abs(y + z * 0.08) * 0.2) % 384));
      for (let channel = 0; channel < 3; channel++)
        out[k + channel] *=
          map.data[j + channel] / Math.max(1, map.avg[channel]);
    }
    const type = types[index];
    const u = (x - left) / cell,
      v = (z - top) / cell;
    let occlusion = 0;
    if (u > 0 && u < side - 1 && v > 0 && v < side - 1) {
      const center = Math.round(u) + Math.round(v) * side;
      for (let j = 1; j <= 8; j++) {
        const offset = j * side;
        const strength = (9 - j) * 0.003;
        if (height[center + j] > y + 60) occlusion += strength;
        if (height[center - j] > y + 60) occlusion += strength;
        if (height[center + offset] > y + 60) occlusion += strength;
        if (height[center - offset] > y + 60) occlusion += strength;
        if (u + 2 * j < side - 1 && v >= j)
          occlusion +=
            0.017 *
            Math.min(
              1,
              Math.max(
                0,
                (height[center + 2 * j - offset] - y - j * 95 + 40) / 120,
              ),
            );
      }
    }
    let sun = 0;
    for (const p of windows)
      sun +=
        1 / (1 + ((x - p.x) ** 2 + (z - p.y) ** 2 + (y - 1400) ** 2) / 3600000);
    const lamp =
      1 / (1 + ((x - cx) ** 2 + (z - cz) ** 2 + (y - 1400) ** 2) / 5000000);
    let factor =
      (1 - occlusion) *
      (evening
        ? 0.39 + 0.83 * lamp
        : 0.86 + 0.25 * Math.min(1, sun) + 0.12 * lamp);
    let shine = 0;
    if (type === 1) {
      const horizontal = y < 5 || solids[index].color === "#bb885c";
      const a = horizontal ? x : y,
        b = horizontal ? z : x + z;
      factor *=
        1 +
        grain[
          (Math.floor(a * 0.07) & 255) + 256 * (Math.floor(b * 0.25) & 255)
        ] +
        0.025 * Math.sin(b * 0.022 + a * 0.001);
      if (y < 5 && Math.abs((x + Math.floor(z / 235) * 537) % 1400) < 5)
        factor *= 0.76;
    } else if (type === 2) {
      const vein = Math.sin(
        (x + z * 0.52) * 0.012 +
          0.3 * Math.sin(z * 0.064) +
          0.09 * Math.sin(x * 0.16),
      );
      factor *=
        1 - 0.13 * Math.pow(vein, 36) + 0.018 * Math.cos(0.21 * x + 0.08 * z);
    } else if (type === 3) {
      factor *=
        0.92 +
        0.18 * Math.cos((x + z) * 0.009) +
        0.1 * Math.sin(x * 0.023 + z * 0.013) +
        0.012 * Math.sin(y * 2);
      shine = 15;
    } else if (type === 4) factor = evening ? 0.32 : 1.34;
    else if (type === 5) shine = 10 + 9 * Math.sin((x + z) * 0.012);
    for (let j = 0; j < 3; j++)
      out[k + j] =
        (out[k + j] * factor + shine) *
        (evening ? 1.12 - j * 0.16 : 1.025 - j * 0.014);
  };
}
