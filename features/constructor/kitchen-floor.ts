import type { KitchenWall, KitchenPlaced } from "../services/kitchen-builder";
export type Row = "top" | "base";
export type Address = { wall: number; row: Row; index: number };
export const codeOf = ({ wall, row, index }: Address) =>
  (wall ? wall + 1 + "-" : "") + (row === "base" ? "Н" : "В") + (index + 1);
export function footprint(
  back: number,
  wall: number,
  at: number,
  width: number,
  depth: number,
) {
  return wall === 0
    ? { x: at, y: 0, width, height: depth }
    : { x: wall === 1 ? 0 : back - depth, y: at, width: depth, height: width };
}
export function dropAt(
  walls: KitchenWall[],
  modules: KitchenPlaced[],
  row: Row,
  x: number,
  y: number,
) {
  const back = walls[0].length;
  const distances = walls.map((wall, i) => {
    const along = i ? y : x,
      perp = i === 0 ? y : i === 1 ? x : back - x;
    return Math.hypot(perp, Math.max(0, -along, along - wall.length));
  });
  const wall = distances.indexOf(Math.min(...distances));
  const along = wall ? y : x;
  const index = modules.filter(
    (m) => m.wall === wall && m.row === row && along >= m.at + m.width / 2,
  ).length;
  return { wall, row, index };
}
export function relocate(
  walls: KitchenWall[],
  source: Address,
  target: Address,
) {
  const { row } = source;
  if (
    row !== target.row ||
    !walls[source.wall]?.[row][source.index] ||
    !walls[target.wall] ||
    target.index < 0 ||
    target.index > walls[target.wall][row].length
  )
    return null;
  const next = walls.map((w) => ({
    ...w,
    top: w.top.slice(),
    base: w.base.slice(),
  }));
  const index =
    target.index -
    Number(target.wall === source.wall && target.index > source.index);
  if (source.wall === target.wall && source.index === index) return null;
  if (row === "base")
    next[target.wall].base.splice(
      index,
      0,
      next[source.wall].base.splice(source.index, 1)[0],
    );
  else
    next[target.wall].top.splice(
      index,
      0,
      next[source.wall].top.splice(source.index, 1)[0],
    );
  return { walls: next, selected: codeOf({ ...target, index }) };
}
export function hoodOffsets(modules: KitchenPlaced[]) {
  return modules
    .filter((m) => m.type === "hob")
    .flatMap((hob) => {
      const center = (m: KitchenPlaced) => m.at + m.width / 2;
      const hoods = modules.filter(
        (m) => m.type === "hood" && m.wall === hob.wall,
      );
      const hood = hoods.sort(
        (a, b) =>
          Math.abs(center(a) - center(hob)) - Math.abs(center(b) - center(hob)),
      )[0];
      if (!hood) return [];
      const delta = center(hob) - center(hood);
      return Math.abs(delta) < 0.5
        ? []
        : [
            {
              hob,
              hood,
              delta,
              unique:
                hoods.length === 1 &&
                modules.filter((m) => m.type === "hob" && m.wall === hob.wall)
                  .length === 1,
            },
          ];
    });
}
// Real gap in the top row: the same spacer is read by 3D, elevations and cut lists.
export function alignHood(
  walls: KitchenWall[],
  modules: KitchenPlaced[],
  wall: number,
) {
  const match = hoodOffsets(modules).find((v) => v.hood.wall === wall);
  if (!match?.unique || !Number.isInteger(match.delta)) return null;
  const { hood, delta } = match;
  const top = walls[wall].top.slice();
  const prev = top[hood.index - 1];
  const gap = prev?.type === "none" ? prev.width : 0;
  const width = gap + delta;
  if (
    width < 0 ||
    (width > 0 && width < 100) ||
    modules.some(
      (m) =>
        m.row === "top" &&
        m.wall === wall &&
        m.at + m.width + delta > walls[wall].length,
    )
  )
    return null;
  if (gap) top.splice(hood.index - 1, 1);
  const index = hood.index - Number(!!gap);
  if (width) top.splice(index, 0, { type: "none", width });
  return {
    walls: walls.map((w, i) => (i === wall ? { ...w, top } : w)),
    selected: codeOf({ ...hood, index: index + Number(!!width) }),
  };
}
