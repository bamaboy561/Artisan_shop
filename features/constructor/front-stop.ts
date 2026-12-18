import type { InspectionBox } from "./inspection";
import { volume, intersects, installation } from "./motion-check";

export type Pose = { all: number; parts: Record<string, number> };
export type MotionModel = (pose: Pose) => InspectionBox[];
export type Contact = {
  keys: string[];
  indices: number[];
  pair: string;
  advice: string;
  at: number;
};
export const closed: Pose = { all: 0, parts: {} };
const position = (pose: Pose, key: string) => pose.parts[key] ?? pose.all;
const drawer = (k: string) => /\/(drawer|tray-\d+|section-\d+)\//.test(k);
function describe(box: InspectionBox) {
  const key = box.motionKey ?? "";
  const name = box.info?.name ?? "Деталь";
  if (key.startsWith("slide/"))
    return name + " №" + (Number(key.split("/")[1]) + 1);
  if (drawer(key)) return name + " №" + (Number(key.split("/")[2]) + 1);
  return name;
}
export function advice(a: string, b: string, otherOpen: boolean) {
  if ([a, b].some((k) => k.startsWith("slide/")))
    return "Сначала задвиньте ящик, затем сдвиньте дверь до полного освобождения проёма. Проверьте ширину секции и отступ ящика.";
  const together = otherOpen ? "Открывайте по очереди. " : "";
  if (drawer(b) && !drawer(a) && otherOpen)
    return "Задвиньте соседний ящик. Измените сторону навески или ограничьте угол открывания.";
  if ([a, b].some(drawer))
    return (
      together +
      (drawer(a) && drawer(b)
        ? "Проверьте зазор между фасадами и ширину угловой вставки."
        : otherOpen
          ? "Закройте соседний фасад или установите ограничитель угла открывания."
          : "Проверьте ширину фасада, боковой зазор и отступ от угла.")
    );
  if ([a, b].some((k) => k.includes("/dishwasher/")))
    return (
      together +
      "Проверьте зазоры у цоколя и столешницы по паспорту посудомойки."
    );
  return (
    together +
    (otherOpen
      ? "Смените сторону навески или подберите ограничитель угла открывания."
      : "Проверьте сторону навески, зазор у корпуса и ширину добора.")
  );
}

type Hit = { i: number; j: number };
function contacts(
  boxes: InspectionBox[],
  active: Set<string>,
  ignore: Set<string>,
) {
  const hits: Hit[] = [];
  const volumes = boxes.map(volume);

  // Sweep along X, then reject disjoint Y/Z intervals before testing rotated solids.
  const order = volumes
    .map(({ center, radius }, i) => ({
      i,
      lo: center[0] - radius[0],
      hi: center[0] + radius[0],
      moving: active.has(boxes[i].motionKey ?? ""),
    }))
    .sort((a, b) => a.lo - b.lo);
  for (let a = 0; a < order.length; a++) {
    const u = order[a],
      v = volumes[u.i];
    for (let b = a + 1; b < order.length && order[b].lo < u.hi; b++) {
      const w = order[b];
      if (!u.moving && !w.moving) continue;
      const z = volumes[w.i];
      if (
        Math.abs(v.center[1] - z.center[1]) >= v.radius[1] + z.radius[1] ||
        Math.abs(v.center[2] - z.center[2]) >= v.radius[2] + z.radius[2]
      )
        continue;
      const first = u.moving && (!w.moving || u.i < w.i);
      const i = first ? u.i : w.i,
        j = first ? w.i : u.i,
        other = boxes[j];
      if (
        (!other.motionKey && !other.info) ||
        boxes[i].motionKey === other.motionKey ||
        installation(boxes[i], other)
      )
        continue;
      if (intersects(v, z) && !ignore.has(pairKey(i, j))) hits.push({ i, j });
    }
  }
  return hits;
}
const pairKey = (a: number, b: number) => (a < b ? a + "-" + b : b + "-" + a);

export function holdStopped(
  target: Pose,
  pose: Pose,
  reports: Contact[],
): Pose {
  if (!reports.length) return target;
  const parts = { ...target.parts };
  for (const hit of reports)
    for (const key of hit.keys) parts[key] = position(pose, key);
  return { ...target, parts };
}
// Substeps cover skipped frames and reduced motion. Bisect to the last safe pose.
export function travel(from: Pose, target: Pose, model: MotionModel) {
  const initial = model(from);
  const keys = new Set(
    initial.flatMap((b) => (b.motionKey ? [b.motionKey] : [])),
  );
  const active = new Set(
    [...keys].filter((k) => position(from, k) !== position(target, k)),
  );
  const stops = new Map<string, number>();
  const reports: Contact[] = [];
  let progress = 0;
  const ignore = new Set<string>();
  // A restored overlap may retreat, but must not travel farther into the obstacle.
  for (const { i, j } of contacts(initial, active, ignore)) {
    const keys = [initial[i].motionKey, initial[j].motionKey];
    if (
      keys.every(
        (k) =>
          !k || Math.abs(position(target, k)) <= Math.abs(position(from, k)),
      )
    )
      ignore.add(pairKey(i, j));
  }
  const interpolate = (p: number) => {
    const mix = (x: number, y: number) => (p === 1 ? y : x + (y - x) * p);
    const pose: Pose = { all: mix(from.all, target.all), parts: {} };
    for (const k of keys)
      pose.parts[k] =
        stops.get(k) ?? mix(position(from, k), position(target, k));
    return pose;
  };
  const probe = (p: number) => contacts(model(interpolate(p)), active, ignore);
  const range = Math.max(
    0.02,
    ...[...active].map((k) =>
      Math.abs(position(target, k) - position(from, k)),
    ),
  );
  const increment = 1 / (64 * range);
  return (end: number) => {
    end = Math.min(1, end);
    while (progress < end && active.size) {
      const next = Math.min(end, progress + increment);
      let hits = probe(next);
      if (!hits.length) {
        progress = next;
        continue;
      }
      let low = progress,
        high = next;
      for (let n = 0; n < 12; n++) {
        const mid = (low + high) / 2;
        const touching = probe(mid);
        if (touching.length) {
          high = mid;
          hits = touching;
        } else low = mid;
      }
      const safe = interpolate(low);
      const before = active.size;
      const seen = new Set<string>();
      for (const { i, j } of hits) {
        const a = initial[i],
          b = initial[j],
          key = a.motionKey!,
          other = b.motionKey ?? "";
        const id = [key, other || String(j)].sort().join("|");
        if (seen.has(id)) continue;
        seen.add(id);
        for (const k of [key, other])
          if (k && active.delete(k)) stops.set(k, position(safe, k));
        reports.push({
          keys: [key, other].filter(Boolean),
          indices: [a.fittingOwner ?? i, b.fittingOwner ?? j],
          pair: describe(a) + " и " + describe(b),
          advice: [a.projection, b.projection].includes("handle")
            ? "Проверьте вылет ручки. Сместите её или подберите врезную модель."
            : [a.projection, b.projection].includes("hinge")
              ? "Проверьте отступ петли от полок и ящиков и положение монтажной планки."
              : [a.projection, b.projection].includes("runner") &&
                  ![key, other].some((k) => k.startsWith("slide/"))
                ? "Проверьте боковой зазор, высоту направляющей и полный ход ящика."
                : advice(
                    key,
                    other,
                    !!other && Math.abs(position(safe, other)) > 0.001,
                  ),
          at: Math.round(Math.abs(position(safe, key)) * 100),
        });
      }
      if (before === active.size) return { pose: safe, reports: [...reports] };
      progress = low;
    }
    progress = end;
    return { pose: interpolate(end), reports: [...reports] };
  };
}
