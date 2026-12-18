import type { InspectionBox } from "./inspection";
import { volume, intersects } from "./motion-check";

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
  for (let i = 0; i < boxes.length; i++) {
    const key = boxes[i].motionKey;
    if (!key || !active.has(key)) continue;
    for (let j = 0; j < boxes.length; j++) {
      const other = boxes[j];
      if (
        (!other.motionKey && !other.info) ||
        key === other.motionKey ||
        (other.motionKey && active.has(other.motionKey) && i > j)
      )
        continue;
      if (intersects(volumes[i], volumes[j]) && !ignore.has(pairKey(i, j)))
        hits.push({ i, j });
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
          indices: [i, j],
          pair: describe(a) + " и " + describe(b),
          advice: advice(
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
