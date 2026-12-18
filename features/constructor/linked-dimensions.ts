import {
  buildCabinet,
  type CabinetSpec,
  type CabinetResult,
} from "../services/cabinet-builder";
import {
  buildKitchen,
  kitchenWalls,
  type KitchenSpec,
  type KitchenPlaced,
} from "../services/kitchen-builder";
import { buildWardrobe, wardrobeModules } from "../services/wardrobe-builder";
import {
  geometryFor,
  layout,
  type Source,
  type GeometrySettings,
} from "../services/part-geometry";
import { kitchenPieces } from "./kitchen-operations";

export type Size = Pick<CabinetSpec, "width" | "height" | "depth">;
export const axes = ["width", "height", "depth"] as const;
export type Axis = (typeof axes)[number];
export type ModuleRef = {
  code: string;
  spec: CabinetSpec;
  result: CabinetResult;
};
const round = (v: number) => Math.round(v * 10) / 10;
export function linkedPart(m: ModuleRef, title: string, t: number) {
  if (!title || m.spec.diagonal || m.spec.kind === "kupe") return;
  const part = (r: CabinetResult) =>
    r.parts.find((p) => p.title === title) ??
    (title === m.spec.name + ": задняя стенка" ? r.back : null);
  const original = part(m.result);
  if (!original) return;
  const probe = (s: Size) => part(buildCabinet({ ...m.spec, ...s }, t));
  // Only invert dimensions that vary linearly along exactly one cabinet axis.
  const variants = axes.map((axis) => ({
    axis,
    part: probe({ ...m.spec, [axis]: m.spec[axis] + 12 }),
  }));
  const links = (["length", "width"] as const).flatMap((field) => {
    const moves = variants.filter(
      (v) => v.part && v.part[field] !== original[field],
    );
    if (moves.length !== 1) return [];
    const { axis, part } = moves[0];
    const scale = round(12 / (part![field] - original[field]));
    if (!(scale >= 1 && scale <= 6 && Number.isInteger(scale))) return [];
    return [{ axis, field, scale, value: original[field] }];
  });
  return { original, links, probe };
}

// Preserve grids attached to the entire original facade. Machining and manual
// dimensions never migrate automatically to different blanks.
export class ResizeConflict extends Error {}
export function adaptGrids(
  settings: GeometrySettings,
  before: Source[],
  after: Source[],
) {
  const geometry = { ...settings.geometry };
  for (const s of before) {
    const e = s.edit;
    if (!s.facade || !e || e.length !== s.length || e.width !== s.width)
      continue;
    try {
      if (layout(e, true).length < 2) continue;
    } catch {
      continue;
    }
    const conflict = new ResizeConflict(
      s.title +
        " — заданное деление не подходит. Измените размеры частей или укажите * для остатка.",
    );
    const same = (x: Source) =>
      s.title === x.title && s.scope === x.scope && s.copy === x.copy;
    const matches = after.filter(same);
    if (matches.length !== 1 || before.filter(same).length !== 1)
      throw conflict;
    const next = matches[0];
    if (next.key === s.key) continue;
    if (geometry[next.key]) throw conflict;
    const edit = { ...e, width: next.width, length: next.length };
    try {
      layout(edit, true);
    } catch {
      throw conflict;
    }
    geometry[next.key] = edit;
    delete geometry[s.key];
  }
  return geometry;
}
export function resizeKitchenModule(
  spec: KitchenSpec,
  m: KitchenPlaced,
  size: Size,
  t: number,
  front: number,
  before: Source[],
) {
  const walls = kitchenWalls(spec).map((w) => ({
    ...w,
    base: w.base.map((b) => ({ ...b })),
    top: w.top.map((b) => ({ ...b })),
  }));
  walls[m.wall][m.row][m.index].width = size.width;
  const next = { ...spec, walls };
  if (m.row === "top") {
    next.topDepth = size.depth;
    if (m.type === "hood") next.hoodHeight = size.height;
    else next.topHeight = size.height;
  } else {
    next.countertopDepth = spec.countertopDepth + size.depth - spec.baseDepth;
    next.baseDepth = size.depth;
    if (m.type === "tallOven" || m.type === "tallPantry")
      next.topBottom = spec.topBottom + size.height - m.height;
    else next.baseHeight = size.height;
  }
  if (before.some((s) => s.edit)) {
    const r = buildKitchen(next, t, front);
    const after = geometryFor(
      kitchenPieces(next, r, t, front).all,
      {},
      (p) => p.module?.code ?? "",
    ).sources;
    for (const block of r.modules) {
      const item = walls[block.wall][block.row][block.index];
      if (item.geometry)
        item.geometry = adaptGrids(
          item,
          before.filter((s) => s.scope === block.code),
          after,
        );
    }
  }
  return next;
}
export function resizeWardrobeModule(
  spec: CabinetSpec,
  code: string,
  size: Size,
  t: number,
  before: Source[],
) {
  const next = { ...spec, height: size.height, depth: size.depth };
  if (spec.kind === "wardrobe") {
    const { main, side } = wardrobeModules(spec);
    const update =
      (prefix: string) => (item: (typeof main)[number], i: number) =>
        code === prefix + (i + 1) ? { ...item, width: size.width } : item;
    next.modules = main.map(update("М"));
    if (side.length) next.sideModules = side.map(update("Б"));
    next.width = next.modules.reduce((n, item) => n + item.width, 0);
  } else next.width = size.width;
  if (spec.geometry) {
    const r =
      next.kind === "wardrobe" ? buildWardrobe(next, t) : buildCabinet(next, t);
    next.geometry = adaptGrids(spec, before, geometryFor(r.parts, {}).sources);
  }
  return next;
}
