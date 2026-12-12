import assert from "node:assert/strict";
import test from "node:test";

import {
  CABINET_KINDS,
  buildCabinet,
  type CabinetSpec,
} from "../features/services/cabinet-builder";
import {
  DRAWER_DEPTH_PROBLEM,
  DRAWER_SYSTEMS,
  drawerDepthAdvice,
} from "../features/services/hardware-systems";

test("ящик не входит: нужная глубина и что встанет", () => {
  const advice = drawerDepthAdvice(
    DRAWER_SYSTEMS["hettich-actro-you"],
    380,
    16,
  );
  assert.ok(advice);
  assert.match(advice, /от 403 мм, сейчас 380 мм/);
  assert.match(advice, /Шариковые, любой бренд \(направляющая 350 мм\)/);
  assert.equal(drawerDepthAdvice(DRAWER_SYSTEMS.ball, 500, 16), null);
  assert.match(
    drawerDepthAdvice(DRAWER_SYSTEMS.ball, 240, 16) ?? "",
    /Увеличьте глубину до 254 мм/,
  );
});

test("тумба с ящиками: подсказка в проблемах конструктора", () => {
  const spec = {
    kind: "base",
    ...CABINET_KINDS.base.defaults,
    drawers: 3,
    depth: 380,
    hardware: { drawers: "hettich-actro-you" },
  } as CabinetSpec;
  const problem = buildCabinet(spec, 16).problems.find((p) =>
    p.startsWith(DRAWER_DEPTH_PROBLEM),
  );
  assert.ok(problem);
  assert.match(problem, /нужна глубина шкафа от 403 мм/);
  // Шариковые встают в эту глубину — проблемы нет.
  const fixed = buildCabinet(
    { ...spec, hardware: { drawers: "ball" } },
    16,
  ).problems.filter((p) => p.startsWith(DRAWER_DEPTH_PROBLEM));
  assert.deepEqual(fixed, []);
});
