import test from "node:test";
import assert from "node:assert/strict";
import {
  travel,
  closed,
  holdStopped,
  type MotionModel,
} from "../features/constructor/front-stop";
import { volume, intersects } from "../features/constructor/motion-check";
import { buildCabinetModel } from "../features/constructor/cabinet-model";
import { buildKitchenModel } from "../features/constructor/kitchen-model";
import {
  buildKitchen,
  KITCHEN_DEFAULTS,
} from "../features/services/kitchen-builder";
import {
  CABINET_KINDS,
  buildCabinet,
  slideKupeDoor,
  type CabinetSpec,
} from "../features/services/cabinet-builder";

const all = { all: 1, parts: {} };
const box = (x: number, y: number, motionKey?: string) => ({
  x: 0,
  y: 0,
  sizeX: 10,
  sizeY: 10,
  thickness: 16,
  tone: 0,
  motionKey,
  info: {
    name: motionKey ?? "Полка",
    material: "А",
    length: 10,
    width: 10,
    thickness: 16,
  },
  matrix: [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, 0],
});
const sample: MotionModel = ({ all, parts }) => [
  box(500 * (parts.A ?? all), 0, "A"),
  box(215, 0),
  box(500 * (parts.B ?? all), 20, "B"),
  box(500 * (parts.A ?? all) + 2, 0, "A"),
];
test("One skipped frame stops a rigid assembly at contact without blocking a neighbour", () => {
  const { pose, reports } = travel(closed, all, sample)(1);
  assert.ok(Math.abs(pose.parts.A * 500 - 203) < 0.02);
  assert.equal(pose.parts.B, 1);
  const held = holdStopped(all, pose, reports);
  assert.equal(held.parts.A, pose.parts.A);
  assert.equal(held.all, 1);
  assert.deepEqual(reports[0].indices, [3, 1]);
  assert.equal(reports.length, 1);
  assert.equal(travel(pose, closed, sample)(1).reports.length, 0);
  const next = travel(closed, all, sample);
  assert.equal(next(0.1).reports.length, 0);
  assert.equal(next(0.5).reports.length, 1);
  assert.ok(Math.abs(next(1).pose.parts.A - pose.parts.A) < 0.0001);
});
const opts = {
  bodyMaterial: "A",
  facadeMaterial: "B",
  facadeThickness: 18,
  fullTravel: true,
};
const k = KITCHEN_DEFAULTS,
  r = buildKitchen(k, 16, 18);
const kitchen: MotionModel = ({ all, parts }) =>
  buildKitchenModel(k, 16, r, {
    ...opts,
    doorOpen: all,
    frontOpen: parts,
    walls: true,
  });
test("An open kitchen door stops a drawer and allows withdrawal", () => {
  const door = "Н2/door/0",
    drawer = "Н1/drawer/0";
  const start = { all: 0, parts: { [door]: 1 } };
  const end = { all: 0, parts: { [door]: 1, [drawer]: 1 } };
  const { pose, reports } = travel(start, end, kitchen)(1);
  assert.ok(pose.parts[drawer] > 0 && pose.parts[drawer] < 1);
  assert.equal(pose.parts[door], 1);
  assert.match(reports[0].pair, /Н1.*Н2/);
  assert.match(reports[0].advice, /ограничитель/);
  const [a, b] = reports[0].indices.map((i) => volume(kitchen(pose)[i]));
  assert.equal(intersects(a, b), false);
  assert.equal(travel(pose, start, kitchen)(1).reports.length, 0);
});
test("Opening all kitchen fronts stops conflicting pairs then closes cleanly", () => {
  const { pose, reports } = travel(closed, all, kitchen)(1);
  assert.ok(reports.length > 0);
  const boxes = kitchen(pose);
  for (const hit of reports) {
    const [a, b] = hit.indices.map((i) => volume(boxes[i]));
    assert.equal(intersects(a, b), false, hit.pair);
  }
  const back = travel(pose, closed, kitchen)(1);
  assert.deepEqual(back.reports, []);
});
test("Sliding door stops at an extended internal drawer", () => {
  const spec: CabinetSpec = { kind: "kupe", ...CABINET_KINDS.kupe.defaults };
  const result = buildCabinet(spec, 16),
    doors = result.kupe!.doors;
  assert.equal(result.drawers?.inset, 36);
  const shift = slideKupeDoor(doors, [], 0)[0];
  const model: MotionModel = ({ parts }) =>
    withFittings(
      buildCabinetModel(spec, 16, result, {
        ...opts,
        interactiveSlides: true,
        doorOpen: 0,
        frontOpen: parts,
        kupeShift: [shift * (parts["slide/0"] ?? 0), 0],
      }),
      "middle",
    );
  const key = model(closed).find((b) => b.runner)!.motionKey!;
  const open = { all: 0, parts: { "slide/0": 1 } };
  assert.deepEqual(travel(closed, open, model)(1).reports, []);
  const extended = { all: 0, parts: { ...open.parts, [key]: 1 } };
  assert.deepEqual(travel(open, extended, model)(1).reports, []);
  const hit = travel(extended, { all: 0, parts: { [key]: 1 } }, model)(1);
  assert.ok(hit.reports.length);
  assert.match(hit.reports[0].advice, /задвиньте/);
});

import { withFittings } from "../features/constructor/fitting-envelope";
import { kitchenHandlePlacement } from "../features/constructor/kitchen-model";
import { checkMotion } from "../features/constructor/motion-check";
import {
  runnerStroke,
  openingAngle,
  HINGE_SYSTEM_ORDER,
  DRAWER_SYSTEM_ORDER,
  DRAWER_SYSTEMS,
} from "../features/services/hardware-systems";
test("Each hinge selection reaches its rated or generic terminal angle, mirrored on the other side", () => {
  assert.deepEqual(
    HINGE_SYSTEM_ORDER.map(openingAngle),
    [100, 110, 110, 110, 110, 105],
  );
  for (const hinges of HINGE_SYSTEM_ORDER) {
    const spec = { ...k, hardware: { hinges } },
      res = buildKitchen(spec, 16, 18);
    const doors = buildKitchenModel(spec, 16, res, {
      ...opts,
      doorOpen: 1,
    }).filter((b) => b.hinge);
    assert.ok(
      doors.some((b) => b.hinge!.right) && doors.some((b) => !b.hinge!.right),
    );
    for (const d of doors)
      assert.ok(
        Math.abs(
          (d.hinge!.angle * 180) / Math.PI -
            (d.hinge!.right ? 1 : -1) * openingAngle(hinges),
        ) < 0.001,
      );
  }
});
test("Quadro 25 YOU and SO CLASS use catalog travel; other systems retain their nominal envelope", () => {
  for (const id of DRAWER_SYSTEM_ORDER) {
    const values = DRAWER_SYSTEMS[id].lengths.map((n) => runnerStroke(id, n));
    assert.deepEqual(
      values,
      id === "samet-so-class"
        ? [335, 385, 450, 500]
        : id === "hettich-quadro-25-you"
          ? [326, 355, 395]
          : DRAWER_SYSTEMS[id].lengths,
    );
  }
  const spec = {
      ...k,
      hardware: { drawers: "hettich-quadro-25-you" as const },
    },
    res = buildKitchen(spec, 16, 18);
  const rails = buildKitchenModel(spec, 16, res, {
    ...opts,
    doorOpen: 1,
  }).filter((b) => b.runner);
  assert.ok(rails.length);
  for (const b of rails) assert.equal(b.runner!.out, 395);
});
test("Handle touches before front, maps to owner, leaves space between posts and disappears on plain fronts", () => {
  const model: MotionModel = ({ all, parts }) =>
    withFittings(
      [
        {
          ...box(0, 0, "A"),
          sizeX: 400,
          sizeY: 200,
          tone: 1,
          matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 100 * (parts.A ?? all)],
        },
        { ...box(195, 95), matrix: [1, 0, 0, 195, 0, 1, 0, 95, 0, 0, 1, 92] },
      ],
      "top",
    );
  const m = model(closed);
  assert.equal(m.length, 5);
  assert.equal(withFittings([{ ...m[0], tone: 8 }], "top").length, 1);
  const stop = travel(closed, all, model)(1);
  assert.ok(Math.abs(stop.pose.parts.A - 0.4) < 0.001);
  assert.deepEqual(stop.reports[0].indices, [0, 1]);
  assert.match(stop.reports[0].advice, /ручки/);
  assert.match(
    checkMotion((all) => model({ all, parts: {} }))[0].text,
    /ручка/,
  );
  assert.deepEqual(travel(stop.pose, closed, model)(1).reports, []);
});
test("Kitchen fittings do not jam on their mounts, handle collisions stop and release", () => {
  const model: MotionModel = (p) =>
    withFittings(kitchen(p), kitchenHandlePlacement);
  const b = model(closed);
  for (const kind of ["handle", "hinge", "runner"])
    assert.ok(b.some((x) => x.projection === kind));
  assert.deepEqual(
    checkMotion((all) => model({ all, parts: {} })).filter(
      (x) => !x.simultaneous && !x.review,
    ),
    [],
  );
  const stop = travel(closed, all, model)(1);
  assert.ok(stop.reports.some((x) => x.pair.includes("ручка")));
  assert.ok(
    stop.reports.every(
      (x) => x.at > 0 && x.indices.every((i) => i < kitchen(closed).length),
    ),
  );
  assert.deepEqual(travel(stop.pose, closed, model)(1).reports, []);
});

import {
  hingeFrame,
  hingeArticles,
  hingeDocs,
  runnerMotion,
} from "../features/services/motion-profiles";
import { composeMatrix } from "../features/constructor/cabinet-model";
test("Intermat DXF reference, mirrored motion and stationary plate through the swing", () => {
  for (const right of [false, true]) {
    const sign = right ? 1 : -1;
    const m = hingeFrame(
      "9005604",
      right,
      sign * Math.atan2(17.9805, -6.1401),
      19,
    );
    assert.ok(
      Math.abs(m[3] + sign * 23.0905) < 1e-6 && Math.abs(m[11] - 5.4013) < 1e-6,
    );
    for (let i = 0; i <= 110; i++) {
      const angle = (sign * i * Math.PI) / 180;
      const a = hingeFrame("9005604", right, angle, 19);
      assert.ok(a[11] >= 0);
      const fixed = composeMatrix(a, hingeFrame("9005604", right, -angle, 19));
      fixed.forEach((v, j) =>
        assert.ok(Math.abs(v - (j % 5 === 0 ? 1 : 0)) < 1e-8),
      );
    }
  }
});
test("Every supported branded length resolves its own articles and evidence", () => {
  const codes = new Set<string>();
  for (const id of DRAWER_SYSTEM_ORDER) {
    if (id === "ball") continue;
    for (const n of DRAWER_SYSTEMS[id].lengths) {
      const p = runnerMotion(id, n);
      assert.ok(p.skus.length && p.source);
      for (const sku of p.skus) {
        assert.ok(!codes.has(sku));
        codes.add(sku);
      }
      assert.equal(!!p.profile, id.startsWith("hettich-"));
      assert.equal(
        p.measured,
        id === "samet-so-class" || id === "hettich-quadro-25-you",
      );
    }
  }
  assert.equal(codes.size, 42);
  assert.equal(runnerMotion("hettich-quadro-25-you", 350).measured, false);
  for (const sku of Object.values(hingeArticles).flat())
    assert.ok(hingeDocs[sku]);
});
test("Selected variant reaches the door and Hettich rail plates remain stationary", () => {
  for (const drawers of [
    "hettich-actro-you",
    "hettich-quadro-25-you",
    "hettich-quadro-v6-you",
  ] as const) {
    const spec = {
      ...k,
      hardware: {
        drawers,
        hinges: "hettich-sensys" as const,
        hingeSku: "9117734",
      },
    };
    const res = buildKitchen(spec, 16, 18);
    const pose = (doorOpen: number) =>
      withFittings(
        buildKitchenModel(spec, 16, res, { ...opts, doorOpen }),
        kitchenHandlePlacement,
      );
    const start = pose(0),
      end = pose(1);
    assert.ok(start.some((b) => b.hinge?.sku === "9117734"));
    const rails = (boxes: typeof start) =>
      boxes.filter((b) => b.projection === "runner");
    const a = rails(start),
      b = rails(end);
    assert.ok(a.length);
    assert.deepEqual(a[0].matrix, b[0].matrix);
    assert.equal(
      a.length,
      start.filter((v) => v.runner).length *
        (drawers === "hettich-quadro-25-you" ? 5 : 6),
    );
  }
});

import {
  canSwing,
  linkage,
  mountFor,
} from "../features/services/hinge-linkage";
test("Both link lengths remain constant across mounting settings and all angles", () => {
  for (const sku of ["9005604", "9071205", undefined])
    for (const cupGap of [3, 5, 7])
      for (const plateHeight of [0, 3, 6])
        for (const overlay of [9.5, 13, 17.5, 22]) {
          const m = { cupGap, plateHeight, overlay };
          const lengths = (a: number) =>
            linkage(a, 18, m, sku).links.map((l) =>
              Math.hypot(l.a - l.endX, l.b - l.endZ),
            );
          const base = lengths(0);
          for (let i = 0; i <= 110; i++)
            lengths((i * Math.PI) / 180).forEach((l, j) =>
              assert.ok(Math.abs(l - base[j]) < 1e-7),
            );
        }
  const m = mountFor(undefined, 13);
  const a = linkage(Math.PI / 2, 16, m);
  assert.equal(a.outerX - linkage(Math.PI / 2, 20, m).outerX, 4);
  for (const p of [{ plateHeight: 3 }, { overlay: 16 }, { cupGap: 4 }])
    assert.notEqual(linkage(Math.PI / 2, 16, { ...m, ...p }).x, a.x);
  assert.equal(canSwing({ ...m, overlay: 3 }), false);
});
test("Unequal reveals and a changed cup setback propagate to both hands including screw drilling", () => {
  const spec: CabinetSpec = {
    kind: "wall",
    ...CABINET_KINDS.wall.defaults,
    doors: 2,
    width: 800,
    gaps: { left: 2, right: 4, top: 3, bottom: 3, between: 3 },
    hardware: { hinges: "hettich-sensys", cupGap: 4, plateHeight: 2 },
  };
  const res = buildCabinet(spec, 16, 18);
  const doors = buildCabinetModel(spec, 16, res, {
    ...opts,
    facadeThickness: 18,
    doorOpen: 0,
  }).filter((b) => b.hinge);
  assert.deepEqual(
    doors.map((b) => b.hinge?.mount?.overlay),
    [14, 12],
  );
  for (const b of doors) {
    assert.equal(b.hinge?.mount?.plateHeight, 2);
    const holes = b.info!.drillHoles!.filter((h) => h.kind === "face");
    assert.ok(holes.some((h) => h.diameter === 35));
    for (const h of holes)
      assert.equal(Math.abs(h.x), h.diameter === 35 ? 21.5 : 27);
  }
  const bad = buildCabinet(
    { ...spec, gaps: { ...spec.gaps!, left: 14 } },
    16,
    18,
  );
  assert.ok(bad.problems.some((x) => x.includes("наложения")));
});
