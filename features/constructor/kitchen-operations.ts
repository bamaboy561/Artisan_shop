import {
  kitchenWalls,
  type KitchenSpec,
  type KitchenResult,
  type KitchenPlaced,
} from "@/features/services/kitchen-builder";
import type { CabinetPart } from "@/features/services/cabinet-builder";
import { applyOperations, workProblem } from "@/features/services/part-milling";
import {
  readOperations,
  type Operation,
} from "@/features/services/part-operations";
import { kitchenHdf, moduleCode, isKitchenFacade } from "./kitchen-cut";

export type KitchenPiece = CabinetPart & {
  workKey: string;
  module?: KitchenPlaced;
  copies: number[];
  hdf: boolean;
  t: number;
};
export function kitchenPieces(
  spec: KitchenSpec,
  result: KitchenResult,
  t: number,
  front: number,
) {
  const walls = kitchenWalls(spec);
  const records = spec.operations ?? {};
  const stale = new Set(Object.keys(records));
  const errors: string[] = [];
  const occurrences = new Map<string, number>();
  const prepare = (parts: CabinetPart[], hdf: boolean): KitchenPiece[] =>
    parts.flatMap((part, n) => {
      const m = result.modules.find((m) => m.code === moduleCode(part.title));
      const id = m ? walls[m.wall][m.row][m.index].workId : "shared";
      const thickness = hdf ? 3 : isKitchenFacade(part) ? front : t;
      const key = JSON.stringify([
        m?.type ?? "shared",
        part.title.slice(part.title.lastIndexOf(": ") + 2),
        hdf,
        part.length,
        part.width,
        thickness,
      ]);
      const group = (id ?? m?.code) + key;
      const occurrence = occurrences.get(group) ?? 0;
      occurrences.set(group, occurrence + 1);
      const workKey = key + "-" + occurrence;
      const copies = Array.from({ length: part.quantity }, (_, i) => i + 1);
      const items = copies.map((i) => {
        const k = id + "/" + workKey + "/" + i;
        if (!id || !Object.hasOwn(records, k)) return [];
        const ops = readOperations(records[k]?.ops);
        if (!ops.length || ops.length !== records[k]?.ops?.length) return [];
        stale.delete(k);
        return ops;
      });
      const same = items.every(
        (ops) => JSON.stringify(ops) === JSON.stringify(items[0]),
      );
      return (same ? [copies] : copies.map((i) => [i])).map((indices) => {
        const first = indices[0];
        const ops = items[first - 1];
        const piece: KitchenPiece = {
          ...part,
          workKey,
          module: m,
          copies: indices,
          hdf,
          t: thickness,
          title: part.title + (same ? "" : " · №" + first),
          quantity: indices.length,
          ...(ops.length
            ? applyOperations(
                part,
                ops,
                "work-" + (hdf ? "h" : "p") + n + "-" + first,
              )
            : {}),
        };
        const issue = workProblem(piece, piece.length, piece.width, thickness);
        if (issue) errors.push(piece.title + " · " + issue);
        return piece;
      });
    });
  const parts = prepare(result.parts, false);
  const backs = prepare(
    kitchenHdf(result.modules, spec.name.trim() || "Кухня"),
    true,
  );
  return { parts, backs, all: [...parts, ...backs], stale: [...stale], errors };
}

export function changeKitchenOps(
  spec: KitchenSpec,
  p: KitchenPiece,
  ops: Operation[],
  copy: number,
  newId: string,
): Partial<KitchenSpec> {
  const walls = kitchenWalls(spec);
  const m = p.module;
  const id = m ? (walls[m.wall][m.row][m.index].workId ?? newId) : "shared";
  const operations = { ...spec.operations };
  for (const i of copy ? [copy] : p.copies) {
    const key = id + "/" + p.workKey + "/" + i;
    if (ops.length) operations[key] = { name: p.title, ops };
    else delete operations[key];
  }
  if (!m) return { operations };
  return {
    operations,
    walls: walls.map((wall, i) =>
      i !== m.wall
        ? wall
        : {
            ...wall,
            [m.row]: wall[m.row].map((module, j) =>
              j === m.index ? { ...module, workId: id } : module,
            ),
          },
    ),
  };
}
