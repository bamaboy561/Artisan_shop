import { kitchenFittings } from "../features/constructor/assembly";
import {
  linkedPart,
  resizeKitchenModule,
  resizeWardrobeModule,
} from "../features/constructor/linked-dimensions";
import {
  buildWardrobe,
  DEFAULT_MODULE,
} from "../features/services/wardrobe-builder";
import test from "node:test";
import assert from "node:assert/strict";
import {
  geometryFor,
  layout,
  divide,
  defaults,
} from "../features/services/part-geometry";
import {
  buildCabinet,
  type CabinetSpec,
} from "../features/services/cabinet-builder";
import { buildCabinetModel } from "../features/constructor/cabinet-model";
import {
  buildKitchen,
  KITCHEN_DEFAULTS,
} from "../features/services/kitchen-builder";
import { buildKitchenModel } from "../features/constructor/kitchen-model";
import { kitchenPieces } from "../features/constructor/kitchen-operations";
import { resizeModel } from "../features/constructor/geometry-model";
import { parseProjectPayload } from "../features/constructor/project-data";
const pose = { doorOpen: 0, bodyMaterial: "Дуб", facadeMaterial: "Белый" };
const spec: CabinetSpec = {
  kind: "base",
  width: 600,
  height: 720,
  depth: 550,
  doors: 2,
  plinth: 0,
  shelves: 2,
  name: "A",
  gaps: { left: 2, right: 4, top: 5, bottom: 6, between: 4 },
};
const r = buildCabinet(spec, 16);
const boxes = buildCabinetModel(spec, 16, r, pose);
test("Independent reveals align both doors and hinges", () => {
  assert.deepEqual([r.doorWidth, r.doorHeight, r.doorLeft], [295, 709, 2]);
  const doors = boxes.filter((b) => b.hinge);
  assert.deepEqual(
    doors.map((b) => [b.matrix[3] + b.x, b.matrix[7], b.sizeX, b.sizeY]),
    [
      [2, 6, 295, 709],
      [301, 6, 295, 709],
    ],
  );
});
test("Grid division accounts for gaps and rejects bad totals", () => {
  assert.deepEqual(divide("100,5 * *", 400, 2), [100.5, 147.8, 147.7]);
  for (const text of ["300 300", "* 601", "-10 *", "2.34 *", "NaN", "0 *"])
    assert.throws(() => divide(text, 600, 3));
  assert.throws(() =>
    layout(
      { length: 100, width: 200, rows: "* *", columns: "", gap: 3 },
      false,
    ),
  );
});
test("Edited right door retains its hinge origin and does not duplicate drilling", () => {
  const source = geometryFor(r.parts, {}).sources.filter((x) => x.facade)[1];
  const geometry = {
    [source.key]: {
      length: 709,
      width: 295,
      rows: "250 *",
      columns: "* *",
      gap: 3,
    },
  };
  const g = geometryFor(r.parts, { "": { geometry } });
  assert.equal(g.manual.size, 4);
  assert.ok([...g.manual].every((p) => !p.hardware && !p.milling));
  const model = resizeModel(boxes, g.changes).filter((b) =>
    b.info?.name.startsWith(source.title),
  );
  assert.deepEqual(
    model.map((b) => [b.x + b.matrix[3], b.y + b.matrix[7], b.sizeX, b.sizeY]),
    [
      [301, 6, 146, 250],
      [450, 6, 146, 250],
      [301, 259, 146, 456],
      [450, 259, 146, 456],
    ],
  );
  assert.equal(
    geometryFor(buildCabinet({ ...spec, width: 700 }, 16).parts, {
      "": { geometry },
    }).stale.length,
    1,
  );
});
test("Only second shelf changes in parts and scene", () => {
  const s = geometryFor(r.parts, {}).sources.find(
    (x) => x.name === "полка" && x.copy === 2,
  )!;
  const geo = geometryFor(r.parts, {
    "": {
      geometry: {
        [s.key]: { length: 490, width: 420, rows: "", columns: "", gap: 3 },
      },
    },
  });
  assert.equal(geo.manual.size, 1);
  assert.deepEqual(
    resizeModel(boxes, geo.changes)
      .filter((b) => b.info?.name.startsWith(s.title))
      .map((b) => b.sizeX),
    [s.length, 490],
  );
});
test("Kitchen drawer heights survive project save and reposition runners and fronts", () => {
  const k = structuredClone(KITCHEN_DEFAULTS);
  const item = k.walls[0].base[0];
  item.drawerRows = "300 210 *";
  item.gaps = { ...defaults, top: 4, bottom: 6, between: 5 };
  const payload = parseProjectPayload(
    JSON.parse(
      JSON.stringify({ product: "kitchen", spec: k, bodyId: "", facadeId: "" }),
    ),
  );
  assert.ok(payload?.product === "kitchen");
  const kitchen = buildKitchen(payload.spec, 16);
  assert.deepEqual(kitchen.problems, []);
  const d = kitchen.modules[0].result!.drawers!;
  assert.deepEqual(d.heights, [300, 210, 190]);
  assert.deepEqual(d.frontsAt, [6, 311, 526]);
  assert.equal(d.boxesAt[2] - d.boxesAt[1], 215);
  const work = kitchenPieces(k, kitchen, 16, 16);
  assert.deepEqual(
    work.parts
      .filter((p) => p.title.includes("фасад ящика (ряд"))
      .map((p) => p.length),
    d.heights,
  );
  assert.deepEqual(
    buildKitchenModel(k, 16, kitchen, pose)
      .filter((b) => b.info?.name.includes("фасад ящика (ряд"))
      .map((b) => b.sizeY),
    d.heights,
  );
  item.drawerRows = "500 300 *";
  assert.ok(buildKitchen(k, 16).problems.length);
});

test("No cut if hinge side loses overlay or movable fronts touch", () => {
  for (const gaps of [
    { ...defaults, left: 16 },
    { ...defaults, right: 19 },
    { ...defaults, between: 0 },
  ])
    assert.ok(buildCabinet({ ...spec, gaps }, 16).problems.length);
});
test("GOLA overrides vertical gaps, other per-module dimensions take priority", () => {
  const k = structuredClone(KITCHEN_DEFAULTS);
  k.gaps = { ...defaults, left: 1 };
  k.extras = { gola: true, upper: 32, middle: 38, recess: 27 };
  k.walls[0].base[0].gaps = { ...defaults, left: 7, top: 5, between: 4 };
  const r = buildKitchen(k, 16);
  assert.deepEqual(r.modules[0].result?.gaps, {
    ...defaults,
    left: 7,
    top: 32,
    between: 4,
    stack: 38,
  });
});

test("GOLA: two doors side by side keep the normal gap, not the S profile gap", () => {
  const k = structuredClone(KITCHEN_DEFAULTS);
  k.extras = { gola: true, upper: 30, middle: 35, recess: 24 };
  const r = buildKitchen(k, 16);
  for (const m of r.modules.filter((m) => m.spec?.doors === 2)) {
    const res = m.result!;
    assert.equal(res.gaps?.between, 3);
    assert.equal(
      Math.round(
        (2 * res.doorWidth + 3 + res.gaps!.left + res.gaps!.right) * 10,
      ) / 10,
      m.width,
    );
  }
  const dw = r.modules.find((m) => m.type === "dishwasher")!;
  assert.equal(dw.facade?.height, 720 - 3 - 30);
  assert.ok(r.runs.some((x) => x.code === dw.code && x.zone === "L"));
  assert.ok(!kitchenFittings(r, 16, dw.code).some((l) => l.key === "handle"));
});

test("Opening a single split door leaves its siblings fixed, including after open all", () => {
  const s = geometryFor(r.parts, {}).sources.filter((x) => x.facade)[1];
  const g = geometryFor(r.parts, {
    "": {
      geometry: {
        [s.key]: {
          width: s.width,
          length: s.length,
          rows: "* *",
          columns: "* *",
          gap: 3,
        },
      },
    },
  });
  const leaves = (all: number, parts: Record<string, number>) =>
    resizeModel(
      buildCabinetModel(spec, 16, r, {
        ...pose,
        doorOpen: all,
        frontOpen: parts,
      }),
      g.changes,
      { all, parts },
    ).filter((b) => b.info?.name.startsWith(s.title));
  const closed = leaves(0, {});
  assert.equal(new Set(closed.map((b) => b.motionKey)).size, 4);
  const key = closed[1].motionKey!;
  const one = leaves(0, { [key]: 1 });
  assert.deepEqual(one[0], closed[0]);
  assert.deepEqual(one[2], closed[2]);
  assert.ok(one[1].matrix[0] < 0);
  // The outside corner now travels with the linkage. Verify the two fixed
  // pin distances in module coordinates instead of a fixed outside axis.
  const leaf = one[1],
    origin = closed[1].matrix[3];
  assert.equal(origin, 596);
  assert.ok(leaf.hinge?.right);
  const mount = leaf.hinge.mount!;
  for (const [u, v, b] of [
    [7, 2.5, -15],
    [10, 5.5, -2],
  ]) {
    const a = 36 + mount.overlay - 17.5 + mount.plateHeight;
    const x = leaf.matrix[3] - u * leaf.matrix[0] + v * leaf.matrix[2];
    const z = leaf.matrix[11] - u * leaf.matrix[8] + v * leaf.matrix[10];
    assert.ok(
      Math.abs(
        Math.hypot(x - origin + a, z - closed[1].matrix[11] - b) -
          Math.hypot(a - u, b - v),
      ) < 1e-7,
    );
  }
  const except = leaves(1, { [key]: 0 });
  assert.ok(Math.abs(except[1].matrix[0] - 1) < 1e-8);
  assert.equal(
    except[1].matrix[3] + except[1].x,
    closed[1].matrix[3] + closed[1].x,
  );
  assert.ok(except[0].matrix[0] < 0);
});
test("Lift doors open by leaf around the upper edge while drawer fronts stay with a single box", () => {
  for (const lift of [true, false]) {
    const cabinet: CabinetSpec = {
      ...spec,
      doors: lift ? 1 : 0,
      lift,
      drawers: lift ? 0 : 2,
      shelves: 0,
    };
    const result = buildCabinet(cabinet, 16);
    const s = geometryFor(result.parts, {}).sources.find((x) => x.facade)!;
    const g = geometryFor(result.parts, {
      "": {
        geometry: {
          [s.key]: {
            width: s.width,
            length: s.length,
            rows: "* *",
            columns: "",
            gap: 3,
          },
        },
      },
    });
    const model = buildCabinetModel(cabinet, 16, result, pose);
    const leaves = resizeModel(model, g.changes).filter((b) =>
      b.info?.name.startsWith(s.title + " · №1"),
    );
    assert.equal(leaves.length, 2);
    assert.equal(leaves[0].motionKey !== leaves[1].motionKey, lift);
    if (lift) {
      const open = resizeModel(model, g.changes, {
        all: 0,
        parts: { [leaves[0].motionKey!]: 1 },
      }).filter((b) => b.info?.name.startsWith(s.title));
      assert.deepEqual(open[1], leaves[1]);
      assert.ok(open[0].matrix[6] > 0.9);
      assert.equal(
        open[0].matrix[7] + open[0].thickness * open[0].matrix[6],
        leaves[0].matrix[7],
      );
    }
  }
});
test("Reverse calculation from shelf and door follows the actual cabinet builder", () => {
  const block = { code: "A", spec, result: r };
  const shelf = linkedPart(block, "A: полка", 16)!;
  assert.deepEqual(
    shelf.links.map((l) => l.axis),
    ["width", "depth"],
  );
  const door = linkedPart(block, "A: дверь левая", 16)!;
  assert.deepEqual(
    door.links.map((l) => l.scale),
    [1, 2],
  );
  const next = door.probe({ ...spec, width: 700, height: 800 })!;
  assert.equal(next.width, 345);
  assert.equal(next.length, 789);
});
test("Changing a wardrobe module reflows a split front, adjacent modules, backs and shelves", () => {
  const w: CabinetSpec = {
    ...spec,
    kind: "wardrobe",
    width: 1200,
    height: 2100,
    modules: [
      { ...DEFAULT_MODULE, width: 600, doors: 2 },
      { ...DEFAULT_MODULE, width: 600 },
    ],
  };
  const before = buildWardrobe(w, 16);
  const s = geometryFor(before.parts, {}).sources.find((s) => s.facade)!;
  w.geometry = {
    [s.key]: {
      length: s.length,
      width: s.width,
      rows: "300 *",
      columns: "* *",
      gap: 3,
    },
  };
  const sources = geometryFor(before.parts, { "": w }).sources;
  const next = resizeWardrobeModule(
    w,
    "М1",
    { width: 700, height: 2200, depth: 600 },
    16,
    sources,
  );
  assert.equal(next.width, 1300);
  const updated = buildWardrobe(next, 16);
  assert.equal(updated.set?.modules[1].at, 700);
  assert.equal(updated.set?.modules[1].spec.width, 600);
  assert.equal(
    updated.set?.modules[1].result.back!.length,
    before.set!.modules[1].result.back!.length + 100,
  );
  const g = geometryFor(updated.parts, { "": next });
  assert.equal(g.stale.length, 0);
  assert.equal(g.changes[0].cells.length, 4);
  assert.equal(g.changes[0].width, s.width + 50);
  assert.equal(g.changes[0].cells[0].length, 300);
});
test("Kitchen resize updates drawer rows, worktop, back panels, adjacent modules and hardware", () => {
  const k = structuredClone(KITCHEN_DEFAULTS);
  k.walls[0].base[0].drawerRows = "300 200 *";
  const original = buildKitchen(k, 16, 18);
  const m = original.modules[0];
  const next = resizeKitchenModule(
    k,
    m,
    { width: m.width + 100, height: m.height + 50, depth: m.depth + 40 },
    16,
    18,
    [],
  );
  assert.equal(k.walls[0].base[0].width, m.width);
  assert.equal(next.countertopDepth, k.countertopDepth + 40);
  const after = buildKitchen(next, 16, 18);
  assert.equal(after.modules[1].at, original.modules[1].at + 100);
  const a = after.modules[0].result!,
    b = m.result!;
  assert.equal(a.back!.width, b.back!.width + 100);
  assert.equal(a.drawers!.frontWidth, b.drawers!.frontWidth + 100);
  assert.equal(a.drawers!.heights![2], b.drawers!.heights![2] + 50);
  assert.equal(a.drawers!.boxWidth, b.drawers!.boxWidth + 100);
  assert.equal(
    a.parts.find((p) => p.title.endsWith(": дно"))!.width,
    m.depth + 40,
  );
});

test("Kitchen split grids follow the same door after resize, incompatible fixed grids stop the change", () => {
  const k = structuredClone(KITCHEN_DEFAULTS);
  const initial = buildKitchen(k, 16, 18);
  const m = initial.modules.find((b) => b.code === "В1")!;
  const item = k.walls[0].top[0];
  const sources = () =>
    geometryFor(
      kitchenPieces(k, initial, 16, 18).all,
      { [m.code]: item },
      (p) => p.module?.code ?? "",
    ).sources;
  const s = sources().find((x) => x.scope === m.code && x.facade)!;
  const e = {
    length: s.length,
    width: s.width,
    rows: "200 *",
    columns: "* *",
    gap: 3,
  };
  item.geometry = { [s.key]: e };
  const size = { width: 450, height: 760, depth: 330 };
  const next = resizeKitchenModule(k, m, size, 16, 18, sources());
  const edited = next.walls[0].top[0].geometry!;
  assert.deepEqual(Object.values(edited), [
    { ...e, width: s.width + 50, length: s.length + 40 },
  ]);
  assert.equal(e.width, s.width);
  e.rows = "200 " + (s.length - 203);
  assert.throws(
    () => resizeKitchenModule(k, m, size, 16, 18, sources()),
    /деление/,
  );
  assert.equal(item.geometry[s.key], e);
});
