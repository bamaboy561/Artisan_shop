import {
  hingeCount,
  type CabinetPart,
  type CabinetSpec,
  type CabinetResult,
} from "../services/cabinet-builder";
import {
  createHardware,
  hardwareHoles,
  outsideHoles,
  type HardwareItem,
} from "../services/drilling-hardware";
import { mountFor, canSwing } from "../services/hinge-linkage";
import { hingeSystem, hingeSystemProblem } from "../services/hardware-systems";
import {
  hingeHeights,
  hitsShelf,
  HINGE_MIN_SPACING,
  HINGE_END_MIN,
  type ShelfZone,
} from "../services/hinge-clearance";
import type { Change } from "../services/part-geometry";
import { mapDrilling } from "./cabinet-drilling";
import type { InspectionBox } from "./inspection";

type Module = { spec: CabinetSpec | null; result: CabinetResult | null };
const mm = (x: number) => Math.round(x * 10) / 10;

export function drillingError(p: CabinetPart, t: number) {
  const hw = p.hardware ?? [];
  if (hw.some((h) => outsideHoles(h, p.length, p.width, t).length))
    return "Отверстия выходят за край детали.";
  if (
    hw.some(
      (h) =>
        (h.kind === "hinge" || h.kind === "hingePlate") &&
        h.holes.some((x) => x.depth >= t),
    )
  )
    return "Недостаточная толщина для присадки.";
  const holes = hardwareHoles(hw, p.length, p.width, t);
  for (const [i, h] of holes.entries()) {
    if (h.kind !== "face") continue;

    for (let j = 0; j < i; j++) {
      const b = holes[j];
      if (
        b.kind !== "face" ||
        (!!h.back !== !!b.back && h.depth + b.depth <= t)
      )
        continue;
      if (
        Math.hypot(h.x - b.x, h.y - b.y) <
        (h.diameter + b.diameter) / 2 - 0.01
      )
        return "Пересечение отверстий на пласти.";
    }
  }
  return "";
}

// Replace cups and matching plate rows as one transaction. Never copy custom machining.
export function recalculate<T extends CabinetPart>(
  geo: {
    changes: Change[];
    manual: Set<T>;
    parts: T[];
    stale: unknown[];
    review: boolean;
  },
  modules: Module[],
  t: number,
  front: number,
  custom: Set<string> = new Set(),
) {
  const updated = new Map<string, T>(),
    resolved = new Set<Change>(),
    errors: string[] = [];
  for (const change of geo.changes) {
    const { title, cells, edit } = change;
    const unit = modules.find((m) =>
      m.result?.parts.some((p) => p.title === title),
    );
    const result = unit?.result,
      spec = unit?.spec;
    if (
      !result ||
      !spec ||
      !edit ||
      !change.facade ||
      !/: дверь( |$)/.test(title) ||
      spec.lift ||
      spec.pullOut ||
      spec.diagonal ||
      spec.blind ||
      spec.gola ||
      result.kupe ||
      spec.doorStyle === "folding"
    )
      continue;
    const fail = (msg: string) => errors.push(title + " — " + msg);
    if (custom.has(title)) {
      fail("Сначала снимите ручные операции фасада.");
      continue;
    }
    const door = result.parts.find((p) => p.title === title)!;
    const hinge = door.hardware?.[0],
      system = hingeSystem(spec.hardware?.hinges);

    if (
      hinge?.kind !== "hinge" ||
      door.milling ||
      door.hardware?.length !== 1 ||
      !hinge.model ||
      !system.plate ||
      !system.pilot
    ) {
      fail("Выберите модель петли с известной схемой чашки и планки.");
      continue;
    }
    const columns = new Set(cells.map((c) => c.x)).size;
    if (
      columns === 2 &&
      !canSwing(
        mountFor(
          spec.hardware,
          t - Math.max(result.gaps?.right ?? 3, result.gaps?.left ?? 3),
        ),
      )
    ) {
      fail("Проверьте наложение обеих створок и высоту монтажной планки.");
      continue;
    }
    if (
      columns > 2 ||
      (columns === 2 &&
        (spec.doors !== 1 ||
          edit.width !== door.width ||
          (result.gaps?.right ?? 3) >= t ||
          (result.gaps?.left ?? 3) >= t)) ||
      edit.width > door.width ||
      edit.length > door.length ||
      cells.some((c) => c.width < 100) ||
      (cells.length > 1 && edit.gap <= 0)
    ) {
      fail("Проверьте габариты, зазоры и наличие боковины для каждой петли.");
      continue;
    }
    if (
      geo.changes.some(
        (other) =>
          other !== change &&
          result.parts.some((p) => p.title === other.title) &&
          !other.facade,
      )
    ) {
      fail("Сначала восстановите привязку деталей корпуса.");
      continue;
    }
    const problem = hingeSystemProblem(system, front);
    if (problem) {
      fail(problem);
      continue;
    }
    const zones: ShelfZone[] = result.shelvesAt.map((y) => [y, y + t]);
    if (result.shelfSpace) {
      const [lo, hi] = result.shelfSpace;
      zones.push([lo - t, lo], [hi, hi + t]);
    }
    const start = mm(spec.height - result.doorHeight - (result.gaps?.top ?? 0));
    const plates = new Map<string, HardwareItem[]>(),
      next = new Map<T, T>();
    let error = "";
    for (const c of cells) {
      const right = columns === 2 ? c.x > 0 : hinge.side === "top";
      const side =
        title.slice(0, title.lastIndexOf(": ")) +
        ": боковина " +
        (right ? "правая" : "левая");
      const piece = [...geo.manual].find(
        (p) =>
          p.title ===
          title +
            " · №" +
            change.copy +
            (cells.length > 1 ? " · " + c.label : ""),
      );
      const bottom = mm(start + c.y),
        count = hingeCount(c.length);
      const offset = Math.min(
        100,
        Math.floor((c.length - HINGE_MIN_SPACING) / 2),
      );
      const axes = hingeHeights(bottom, c.length, count, offset, zones)
        .map(mm)
        .sort((a, b) => a - b);
      if (
        !piece ||
        offset < HINGE_END_MIN ||
        axes.some(
          (x, i) =>
            hitsShelf(x, zones) ||
            x < bottom + HINGE_END_MIN - 0.01 ||
            x > bottom + c.length - HINGE_END_MIN + 0.01 ||
            (i > 0 && x - axes[i - 1] < HINGE_MIN_SPACING - 0.01),
        )
      ) {
        error =
          "Нет места для петель. Измените высоту створки или положение полок.";
        break;
      }
      const rows = plates.get(side) ?? [];
      for (const x of axes)
        rows.push({
          ...createHardware("hingePlate", "top"),
          count: 1,
          offset: x,
        });
      plates.set(side, rows);
      const item: HardwareItem = {
        ...hinge,
        id: hinge.id + "-" + c.label,
        side: right ? "top" : "bottom",
        count,
        offset,
        places: axes.map((x) => mm(x - bottom)),
      };
      const leaf = { ...piece, hardware: [item] };
      error = drillingError(leaf, front);
      if (
        error ||
        hardwareHoles([item], c.length, c.width, front).length !== 3 * count
      ) {
        error ||= "Неполная схема крепления.";
        break;
      }
      next.set(piece, leaf);
    }
    if (!error)
      for (const [name, rows] of plates) {
        const side = geo.parts.find((p) => p.title === name);
        if (
          !side ||
          custom.has(name) ||
          updated.has(name) ||
          side.milling ||
          side.hardware?.some((h) => h.kind === "bazis" || h.manual)
        ) {
          error = "Проверьте обработку боковины и привязку монтажной планки.";
          break;
        }
        const body = {
          ...side,
          hardware: [
            ...(side.hardware ?? []).filter((h) => h.kind !== "hingePlate"),
            ...rows,
          ],
        };
        error = drillingError(body, t);
        if (error) break;
        next.set(side, body);
      }
    if (error) {
      fail(error);
      continue;
    }
    for (const [old, p] of next) {
      geo.parts[geo.parts.indexOf(old)] = p;
      geo.manual.delete(old);
      updated.set(p.title, p);
    }
    resolved.add(change);
  }
  geo.review = geo.stale.length > 0 || resolved.size !== geo.changes.length;
  function forFittings(r: CabinetResult) {
    return !updated.size
      ? r
      : {
          ...r,
          parts: r.parts.flatMap((p) => {
            const leaves = [...updated.values()].filter((v) =>
              v.title.startsWith(p.title + " · №"),
            );
            return leaves.length ? leaves : [updated.get(p.title) ?? p];
          }),
        };
  }
  function display(boxes: InspectionBox[]) {
    if (!updated.size) return boxes;
    return boxes.map((b) => {
      const info = b.info,
        part = info && updated.get(info.name);
      if (!info || !part) return b;
      const drillHoles = mapDrilling(b, part, info.thickness);
      return { ...b, info: { ...info, drillHoles, holes: drillHoles.length } };
    });
  }
  for (const p of geo.parts) {
    if (
      !p.hardware?.some(
        (h) =>
          h.kind === "hinge" || h.kind === "hingePlate" || h.kind === "slide",
      )
    )
      continue;
    const problem = drillingError(
      p,
      p.hardware.some((h) => h.kind === "hinge") ? front : t,
    );
    if (problem) errors.push(p.title + " — " + problem);
  }
  return { updated, resolved, errors, forFittings, display };
}
