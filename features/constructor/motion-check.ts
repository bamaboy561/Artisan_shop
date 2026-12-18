import type { InspectionBox } from "./inspection";

// World-space oriented boxes (matrix is row-major, local Z starts at zero).
type V = [number, number, number];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function volume(b: InspectionBox) {
  const m = b.matrix;
  const axes: V[] = [
    [m[0], m[4], m[8]],
    [m[1], m[5], m[9]],
    [m[2], m[6], m[10]],
  ];
  const half = [b.sizeX / 2, b.sizeY / 2, b.thickness / 2];
  const center: V = [m[3], m[7], m[11]],
    radius: V = [0, 0, 0];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      center[i] += axes[j][i] * (half[j] + (j === 0 ? b.x : j === 1 ? b.y : 0));
      radius[i] += Math.abs(axes[j][i]) * half[j];
    }
  return { axes, center, radius, half };
}
type Volume = ReturnType<typeof volume>;
const extent = (a: Volume, n: V) =>
  a.half[0] * Math.abs(dot(a.axes[0], n)) +
  a.half[1] * Math.abs(dot(a.axes[1], n)) +
  a.half[2] * Math.abs(dot(a.axes[2], n));
export function intersects(a: Volume, b: Volume) {
  const d: V = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    d[i] = a.center[i] - b.center[i];
    if (Math.abs(d[i]) >= a.radius[i] + b.radius[i] - 0.01) return false;
  }
  // Separating axes of both solids, including edge cross products.
  const separates = (n: V, len = 1) =>
    Math.abs(dot(d, n)) >= extent(a, n) + extent(b, n) - 0.01 * len;
  for (const u of a.axes) if (separates(u)) return false;
  for (const v of b.axes) if (separates(v)) return false;
  for (const [x, y, z] of a.axes)
    for (const [i, j, k] of b.axes) {
      const n: V = [y * k - z * j, z * i - x * k, x * j - y * i],
        len2 = dot(n, n);
      if (len2 > 1e-12 && separates(n, Math.sqrt(len2))) return false;
    }
  return true;
}
type Track = {
  key: string;
  name: string;
  poses: Volume[];
  lo: number[];
  hi: number[];
};
const steps = 40;
export type MotionIssue = {
  text: string;
  simultaneous: boolean;
  review?: boolean;
};
// The approximate hinge swings through its own mounting panel. Its fit to fixed
// parts needs a separate installation review, not a stop at zero travel.
export function installation(a: InspectionBox, b: InspectionBox) {
  return a.projection === "hinge" && !b.motionKey;
}
export function checkMotion(
  model: (open: number) => InspectionBox[],
): MotionIssue[] {
  const closed = model(0).filter((b) => b.motionKey || b.info);
  if (!closed.some((b) => b.motionKey)) return [];
  const tracks: Track[] = closed.map((b) => ({
    key: b.motionKey ?? "",
    name: b.info?.name ?? b.motionKey ?? "Деталь",
    poses: [],
    lo: [Infinity, Infinity, Infinity],
    hi: [-Infinity, -Infinity, -Infinity],
  }));
  const conflict = (text: string) => ({ text, simultaneous: false });
  const unknown = [
    conflict("Не удалось проверить весь ход фасадов. Проверьте геометрию."),
  ];
  if (
    tracks.length > 3000 ||
    closed.filter((b) => b.motionKey && !b.projection).length > 400
  )
    return unknown;
  for (let step = 0; step <= steps; step++) {
    const boxes =
      step === 0
        ? closed
        : model(step / steps).filter((b) => b.motionKey || b.info);
    if (boxes.length !== tracks.length) return unknown;
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i],
        b = boxes[i];
      if (t.key !== (b.motionKey ?? "")) return unknown;
      if (!t.key && step) continue;
      const v = volume(b);
      t.poses.push(v);
      for (let j = 0; j < 3; j++) {
        t.lo[j] = Math.min(t.lo[j], v.center[j] - v.radius[j]);
        t.hi[j] = Math.max(t.hi[j], v.center[j] + v.radius[j]);
        if (!Number.isFinite(t.lo[j] + t.hi[j])) return unknown;
      }
    }
  }
  const review = new Set<string>();
  const earliest = new Map<string, number>();
  const hits = new Map<string, string>(),
    warnings = new Map<string, string>();
  const label = (t: Track, i: number) =>
    t.name +
    (t.key.includes("/drawer/")
      ? " №" + (Number(t.key.split("/")[2]) + 1)
      : "") +
    (t.key ? " (" + Math.round((i * 100) / steps) + "% хода)" : "");
  // Independent travel: e.g. a half-open door and a fully extended drawer.
  for (let a = 0; a < tracks.length; a++) {
    const p = tracks[a];
    if (!p.key) continue;
    for (let b = 0; b < tracks.length; b++) {
      const q = tracks[b];
      if (
        q.key === p.key ||
        (q.key && b < a) ||
        p.lo.some((l, i) => l >= q.hi[i] - 0.01 || q.lo[i] >= p.hi[i] - 0.01)
      )
        continue;
      const id = [p.key, q.key || q.name].sort().join("|");
      if (installation(closed[a], closed[b])) {
        if (
          !/боковина (левая|правая)$/i.test(q.name) &&
          p.poses.some((v) => intersects(v, q.poses[0]))
        )
          review.add("Сверьте монтаж: " + p.name + " и " + q.name);
        continue;
      }
      const until = earliest.get(id) ?? steps + 1;
      // Closed neighbours have priority over conflicts that need two open fronts.
      for (let k = 0; k < until; k++) {
        if (intersects(p.poses[k], q.poses[0])) {
          earliest.set(id, k);
          hits.set(id, label(p, k) + " и " + label(q, 0));
          break;
        }
        if (q.key && intersects(p.poses[0], q.poses[k])) {
          earliest.set(id, k);
          hits.set(id, label(p, 0) + " и " + label(q, k));
          break;
        }
      }
      if (hits.size >= 24 || warnings.size >= 60)
        return [
          ...hits.values(),
          "Слишком много конфликтов. Устраните их и повторите проверку.",
        ].map(conflict);
      if (!q.key || hits.has(id) || warnings.has(id)) continue;
      outer: for (let i = 0; i < p.poses.length; i++)
        for (let j = 0; j < q.poses.length; j++) {
          if (intersects(p.poses[i], q.poses[j])) {
            warnings.set(id, label(p, i) + " и " + label(q, j));
            break outer;
          }
        }
    }
  }
  return [
    ...[...hits.values()].map(conflict),
    ...[...review].map((text) => ({ text, simultaneous: false, review: true })),
    ...[...warnings]
      .filter(([key]) => !hits.has(key))
      .map(([, text]) => ({ text, simultaneous: true })),
  ];
}
