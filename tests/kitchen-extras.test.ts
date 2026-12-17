import assert from "node:assert/strict";
import test from "node:test";
import {
  buildKitchen,
  KITCHEN_DEFAULTS as k,
  type KitchenSpec,
} from "../features/services/kitchen-builder";
import { extrasSummary } from "../features/services/kitchen-extras";
import {
  buildKitchenModel,
  TONE_GOLA,
} from "../features/constructor/kitchen-model";
import { TONE_LED } from "../features/constructor/cabinet-model";
import { kitchenFittings } from "../features/constructor/assembly";
import { moduleCode } from "../features/constructor/kitchen-cut";
import { parseProjectPayload } from "../features/constructor/project-data";
const spec: KitchenSpec = {
  ...k,
  topLed: true,
  extras: {
    gola: true,
    upper: 32,
    middle: 38,
    recess: 27,
    insideLed: true,
    plinthLed: true,
    slotWidth: 14,
    slotDepth: 8,
    indent: 42,
    watts: 12,
  },
};
const r = buildKitchen(spec, 16, 18);
const model = buildKitchenModel(spec, 16, r, {
  doorOpen: 0,
  bodyMaterial: "Дуб",
  facadeMaterial: "Белый",
  facadeThickness: 18,
});
test("GOLA: gaps, part lengths, fittings and 3D follow the same module", () => {
  assert.deepEqual(r.problems, []);
  const m = r.modules[0],
    d = m.result!.drawers!;
  assert.equal(d.count, 3);
  assert.equal(d.frontHeight, 203);
  assert.deepEqual(d.frontsAt, [3, 244, 485]);
  assert.equal(d.frontsAt[2] + d.frontHeight, 720 - 32);
  assert.equal(
    m.result!.parts.find((p) => p.title.endsWith(": фасад ящика"))!.length,
    203,
  );
  assert.equal(r.modules[1].result!.doorHeight, 685);
  const lines = kitchenFittings(r, 16, m.code);
  assert.ok(!lines.some((l) => l.key === "handle" || l.key === "handleScrew"));
  assert.equal(lines.find((l) => l.key === "golaL")?.count, 0.4);
  assert.equal(lines.find((l) => l.key === "golaS")?.count, 0.8);
  assert.ok(
    model.some(
      (b) => b.tone === TONE_GOLA && moduleCode(b.info?.name ?? "") === m.code,
    ),
  );
  assert.equal(r.modules.find((m) => m.type === "dishwasher")!.spec, null);
});
test("LED: actual groove, inside and plinth, exact length without rounding per module", () => {
  const totals = extrasSummary(r.runs, r.extras);
  assert.equal(totals.inset, 2.272);
  assert.equal(totals.surface, 4.504);
  assert.equal(totals.power, 98);
  assert.equal(
    kitchenFittings(r, 16).find((l) => l.key === "ledStrip")?.count,
    6.776,
  );
  assert.equal(model.filter((b) => b.tone === TONE_LED).length, 8);
  const top = r.modules.find((m) => m.row === "top")!;
  assert.deepEqual(
    top.result!.parts.find((p) => p.title.endsWith(": дно"))?.milling
      ?.grooves?.[0],
    { side: "top", indent: 42, width: 14, depth: 8 },
  );
  assert.ok(
    !r.runs.some(
      (run) => run.code === r.modules.find((m) => m.type === "hood")!.code,
    ),
  );
});
test("individual exceptions survive saving and leave standard hardware intact", () => {
  const mixed = structuredClone(spec);
  mixed.walls[0].base[0].gola = false;
  const payload = parseProjectPayload(
    JSON.parse(
      JSON.stringify({
        product: "kitchen",
        spec: mixed,
        bodyId: "",
        facadeId: "",
      }),
    ),
  );
  assert.ok(payload?.product === "kitchen");
  const result = buildKitchen(payload.spec, 16);
  assert.equal(
    kitchenFittings(result, 16, "Н1").find((l) => l.key === "handle")?.count,
    3,
  );
  assert.ok(!result.runs.some((run) => run.code === "Н1"));
  assert.ok(result.runs.some((run) => run.code === "Н2"));
  assert.deepEqual(buildKitchen(k, 16).runs, []);
});
test("unsafe dimensions are reported and never produce invalid machining", () => {
  const bad = buildKitchen(
    {
      ...spec,
      legs: 0,
      extras: { ...spec.extras, upper: -20, indent: 500, slotDepth: 15 },
    },
    16,
  );
  assert.ok(bad.problems.length >= 4);
  assert.ok(
    bad.modules.every(
      (m) =>
        m.result?.parts.every(
          (p) => !p.milling?.grooves?.some((g) => g.depth > 12),
        ) ?? true,
    ),
  );
});
