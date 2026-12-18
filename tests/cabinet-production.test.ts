import test from "node:test";
import assert from "node:assert/strict";
import { checkMotion } from "../features/constructor/motion-check";
import { productionCheck } from "../features/constructor/production-check";
import {
  recalculate,
  drillingError,
} from "../features/constructor/geometry-drilling";
import { geometryFor } from "../features/services/part-geometry";
import { hardwareHoles } from "../features/services/drilling-hardware";
import {
  buildCabinet,
  type CabinetSpec,
} from "../features/services/cabinet-builder";
import { buildCabinetModel } from "../features/constructor/cabinet-model";
import { resizeModel } from "../features/constructor/geometry-model";
import {
  buildKitchen,
  KITCHEN_DEFAULTS,
} from "../features/services/kitchen-builder";
import { buildKitchenModel } from "../features/constructor/kitchen-model";
import { kitchenPieces } from "../features/constructor/kitchen-operations";
import { kitchenBatches } from "../features/constructor/kitchen-cut";
import { cabinetFittings } from "../features/constructor/assembly";
const opts = {
  bodyMaterial: "body",
  facadeMaterial: "face",
  facadeThickness: 18,
  fullTravel: true,
};
const spec: CabinetSpec = {
  kind: "base",
  name: "Т",
  width: 600,
  height: 720,
  depth: 560,
  shelves: 1,
  plinth: 0,
  doors: 1,
  hardware: { hinges: "hettich-sensys" },
};
function split(s = spec, rows = "* *", columns = "*", custom = false) {
  const result = buildCabinet(s, 16, 18);
  const src = geometryFor(result.parts, {}).sources.find((p) => p.facade)!;
  const geo = geometryFor(result.parts, {
    "": {
      geometry: {
        [src.key]: {
          length: src.length,
          width: src.width,
          rows,
          columns,
          gap: 3,
        },
      },
    },
  });
  const plan = recalculate(
    geo,
    [{ spec: s, result }],
    16,
    18,
    custom ? new Set([src.title]) : undefined,
  );
  const model = (doorOpen: number) =>
    plan.display(
      resizeModel(
        buildCabinetModel(s, 16, result, { ...opts, doorOpen }),
        geo.changes,
        { all: doorOpen, parts: {} },
      ),
    );
  return { geo, plan, result, model };
}
test("Independent movement reaches an intermediate obstacle but not a touching face", () => {
  const box = (x: number, y: number, key?: string) => ({
    x: 0,
    y: 0,
    sizeX: 8,
    sizeY: 8,
    thickness: 8,
    tone: 0,
    motionKey: key,
    matrix: [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, 0],
    info: {
      name: key ?? "Полка",
      material: "M",
      length: 8,
      width: 8,
      thickness: 8,
    },
  });
  const a = checkMotion((k) => [box(k * 200, 0, "A"), box(100, 0)]);
  assert.ok(productionCheck(a, [], 0).blocked);
  assert.deepEqual(
    checkMotion((k) => [
      box(k * 200, 0, "A"),
      box(100, 8),
      box(k * 200, 0, "A"),
    ]),
    [],
  );
  const b = checkMotion((k) => [
    box(k * 200, 0, "A"),
    box(50, k * 200 - 150, "B"),
  ]);
  assert.equal(b.length, 1);
  assert.ok(b[0].simultaneous);
  assert.ok(!productionCheck(b, [], 0).blocked);
});
test("Changing height recalculates both halves of each hinge, model and fittings", () => {
  for (const height of [720, 960, 1450]) {
    const { geo, plan, result, model } = split(
      { ...spec, height },
      "* *",
      "* *",
    );
    assert.equal(geo.review, false, plan.errors.join());
    assert.equal(geo.manual.size, 0);
    const closed = model(0);
    assert.deepEqual(checkMotion(model), []);
    const leaves = closed.filter((p) => p.motionKey);
    assert.equal(leaves.length, 4);
    for (const right of [false, true]) {
      const cups = leaves
        .filter((p) => p.motionKey!.endsWith(right ? ".2" : ".1"))
        .flatMap((p) =>
          p
            .info!.drillHoles!.filter((h) => h.diameter === 35)
            .map((h) => h.y + p.matrix[7]),
        );
      const side = geo.parts.find((p) =>
        p.title.endsWith(right ? "правая" : "левая"),
      )!;
      const axes = side
        .hardware!.filter((h) => h.kind === "hingePlate")
        .map((h) => h.offset);
      assert.equal(axes.length, 4);
      assert.deepEqual(cups, axes);
      assert.equal(
        closed.find((p) => p.info?.name === side.title)?.info?.holes,
        hardwareHoles(side.hardware, side.length, side.width, 16).length,
      );
    }
    assert.equal(
      cabinetFittings(spec, plan.forFittings(result), 16).find(
        (l) => l.key === "hinge",
      )?.count,
      8,
    );
  }
});
test("Short leaves, unknown hinges, missing support and manual machining cannot silently pass", () => {
  for (const { geo, plan } of [
    split(spec, "120 *"),
    split({ ...spec, hardware: undefined }),
    split(spec, "*", "* * *"),
    split(spec, "* *", "*", true),
  ]) {
    assert.equal(geo.review, true);
    assert.ok(plan.errors.length);
    assert.equal(plan.updated.size, 0);
  }
});
test("Kitchen cut batches keep new mounting plates and leaf drilling on different materials", () => {
  const k = { ...structuredClone(KITCHEN_DEFAULTS), hardware: spec.hardware };
  const r = buildKitchen(k, 16, 18);
  const work = kitchenPieces(k, r, 16, 18);
  const scope = (p: (typeof work.all)[number]) => p.module?.code ?? "";
  const s = geometryFor(work.all, {}, scope).sources.find(
    (p) => p.scope === "В1" && p.facade,
  )!;
  const g = geometryFor(
    work.all,
    {
      В1: {
        geometry: {
          [s.key]: {
            length: s.length,
            width: s.width,
            gap: 3,
            rows: "* *",
            columns: "*",
          },
        },
      },
    },
    scope,
  );
  const d = recalculate(g, r.modules, 16, 18);
  assert.equal(g.review, false, d.errors.join());
  const batches = kitchenBatches(
    { ...r, parts: g.parts.filter((p) => !p.hdf) },
    k.name,
    { id: "1", label: "K" },
    "body",
    "front",
    "В1",
  );
  const leaves = batches.find((b) => b.presetId === "front")!.parts;
  assert.equal(leaves.length, 2);
  for (const leaf of leaves)
    assert.equal(
      hardwareHoles(leaf.hardware, leaf.length, leaf.width, 18).length,
      6,
    );
  const side = batches
    .find((b) => b.presetId === "body")!
    .parts.find((p) => p.title.endsWith("левая"))!;
  assert.equal(side.hardware!.filter((h) => h.kind === "hingePlate").length, 4);
  assert.ok(
    drillingError(
      { ...side, hardware: [...side.hardware!, ...side.hardware!] },
      16,
    ),
  );
  const motion = checkMotion((doorOpen) =>
    buildKitchenModel(k, 16, r, { ...opts, doorOpen, walls: true }),
  );
  assert.ok(!productionCheck(motion, [], 0).blocked);
  assert.ok(
    motion.some((x) => x.text.includes("ящика") && x.text.includes("дверь")),
  );
});
