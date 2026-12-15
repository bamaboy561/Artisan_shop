import test from "node:test";
import assert from "node:assert/strict";
import {
  buildKitchen,
  KITCHEN_DEFAULTS,
} from "../features/services/kitchen-builder";
import {
  kitchenPieces,
  changeKitchenOps,
} from "../features/constructor/kitchen-operations";
import { kitchenBatches } from "../features/constructor/kitchen-cut";
import {
  operationsOf,
  opProblem,
  readOperations,
  routeProgram,
  toolPath,
  type Route,
  type Bore,
  type Operation,
} from "../features/services/part-operations";
import {
  applyOperations,
  emptyMilling,
  mergePrograms,
  rotateMilling,
  sanitizeMilling,
  millingMeters,
  workProblem,
} from "../features/services/part-milling";
import {
  hardwareHoles,
  hardwareWorkHoles,
  buildDrillingProgram,
  buildBackDrillingProgram,
  sanitizeHardware,
} from "../features/services/drilling-hardware";
import {
  carryManualDrilling,
  isManualDrilling,
  hardwareSignature,
  millingSignature,
} from "../features/services/drilling-manual";

const hole: Bore = {
  kind: "hole",
  x: 22.75,
  y: 45,
  d: 7.25,
  depth: 0,
  back: false,
};
const punch: Bore = {
  kind: "punch",
  x: 20,
  y: 70,
  d: 2,
  depth: 1.25,
  back: true,
};
const slot: Route = {
  kind: "slot",
  x: 100,
  y: 90,
  length: 110,
  angle: 90,
  d: 10,
  depth: 6,
  back: false,
};
const oval: Route = {
  kind: "oval",
  x: 150,
  y: 210,
  length: 140,
  width: 70,
  angle: 0,
  d: 6,
  depth: 0,
  back: true,
};
const path: Route = {
  kind: "path",
  points: [
    { x: 40, y: 30 },
    { x: 120, y: 30 },
    { x: 80, y: 100 },
  ],
  closed: true,
  d: 6,
  depth: 4.5,
  back: true,
};
const ops: Operation[] = [hole, punch, slot, oval, path];

test("произвольные отверстия, кернение и траектории обеих пластей сохраняются с точностью до сотых", () => {
  const part = applyOperations({}, ops, "p");
  const restored = {
    hardware: sanitizeHardware(part.hardware),
    milling: sanitizeMilling(part.milling),
  };
  assert.deepEqual(operationsOf(restored), ops);
  assert.equal(
    hardwareSignature(restored.hardware),
    hardwareSignature(part.hardware),
  );
  assert.equal(
    millingSignature(restored.milling),
    millingSignature(part.milling),
  );
  assert.equal(workProblem(restored, 300, 400, 18), "");
  assert.deepEqual(hardwareWorkHoles(restored.hardware, 300, 400, 18), [
    { key: "markHoles", diameter: 2, holes: 1 },
  ]);
  const holes = hardwareHoles(restored.hardware, 300, 400, 18);
  const front = mergePrograms(
    buildDrillingProgram(holes, 300, 400, 18),
    routeProgram(restored.milling?.routes, 300, 400, 18),
  )!;
  const back = mergePrograms(
    buildBackDrillingProgram(holes, 300, 400, 18),
    routeProgram(restored.milling?.routes, 300, 400, 18, true),
  )!;
  assert.match(
    front,
    /<bf x="22.75" y="355" dp="throughBoreDepth" name="BoreTh7.25"/,
  );
  assert.match(
    front,
    /<ms x="100" y="360" dp="6" name="Mill10" c="0"\/><ml x="100" y="260"/,
  );
  assert.doesNotMatch(front, /Mill6|Bore2/);
  assert.match(back, /<bf x="20" y="330" dp="1.25"/);
  assert.match(back, /<ms x="217" y="190" dp="throughBoreDepth"/);
  assert.match(back, /<ml x="40" y="370"\/><\/program>/);
  assert.equal(back.match(/<tool name="Mill6"/g)?.length, 1);
  assert.equal(millingMeters(300, 400, part.milling).groove, 0.1);
  assert.ok(millingMeters(300, 400, part.milling).curve > 0.5);
});

test("овал с компенсацией радиуса и поворот детали при раскрое", () => {
  const pts = toolPath(oval);
  assert.deepEqual(pts.at(-1), pts[0]);
  assert.equal(pts[(pts.length - 1) / 4].y, 242);
  const rotated = rotateMilling(
    { ...emptyMilling(), routes: [slot, path, oval] },
    300,
  ).routes!;
  for (const [i, op] of [slot, path, oval].entries())
    toolPath(rotated[i]).forEach((p, j) => {
      const q = toolPath(op)[j];
      assert.ok(Math.hypot(p.x - q.y, p.y - (300 - q.x)) < 0.0001);
    });
});

test("проверка размеров, радиуса, глухой глубины и дубликатов", () => {
  for (const op of [
    { ...hole, x: 2 },
    { ...hole, depth: 16 },
    { ...hole, depth: NaN },
    { ...punch, depth: 0 },
    { ...slot, length: 10 },
    { ...oval, width: 20 },
    { ...path, points: path.points.slice(0, 2) },
  ])
    assert.ok(opProblem(op, 300, 400, 16));
  assert.ok(workProblem(applyOperations({}, [hole, hole], "p"), 300, 400, 16));
  assert.deepEqual(
    readOperations([
      { ...slot, angle: NaN },
      { ...path, points: [null] },
    ]),
    [],
  );
  assert.throws(() => routeProgram([slot], 300, 400, 3));
});

test("выход за скруглённый и срезанный угол, середина траектории пересекает вырез", () => {
  const m = emptyMilling();
  m.corners.bottomLeft = 60;
  const check = (op: Operation) =>
    workProblem(applyOperations({ milling: m }, [op], "m"), 300, 400, 16);
  assert.ok(check({ ...hole, x: 6, y: 6 }));
  m.chamfers = [{ corner: "bottomLeft", leg: 45, edge: false }];
  assert.ok(check({ ...hole, x: 24, y: 24 }));
  m.notches = [{ corner: "bottomLeft", along: 60, across: 60, edge: false }];
  assert.ok(
    check({
      ...path,
      closed: false,
      points: [
        { x: 10, y: 90 },
        { x: 90, y: 10 },
      ],
    }),
  );
  assert.equal(
    check({
      ...path,
      closed: false,
      points: [
        { x: 10, y: 190 },
        { x: 190, y: 10 },
      ],
    }),
    "",
  );
});

test("один фасад из трёх, все днища ХДФ, перенос блока и изменение толщины", () => {
  const spec = KITCHEN_DEFAULTS;
  const pieces = (s: typeof spec, t = 18) =>
    kitchenPieces(s, buildKitchen(s, 16, t), 16, t);
  const before = pieces(spec);
  const front = before.all.find((p) => p.title.endsWith("Н1: фасад ящика"))!;
  assert.equal(front.t, 18);
  const s = { ...spec, ...changeKitchenOps(spec, front, ops, 2, "drawer") };
  const bottom = pieces(s).backs.find((p) =>
    p.title.endsWith("Н1: дно ящика"),
  )!;
  const updated = {
    ...s,
    ...changeKitchenOps(s, bottom, [punch], 0, "unused"),
  };
  const result = buildKitchen(updated, 16, 18);
  const work = pieces(JSON.parse(JSON.stringify(updated)));
  const batches = kitchenBatches(
    { ...result, parts: work.parts },
    "Кухня",
    { id: "1", label: "Кухня", note: "" },
    "body",
    "facade",
    "Н1",
    work.backs,
  );
  assert.equal(batches.length, 3);
  assert.deepEqual(batches[1].parts.map(operationsOf), [[], ops, []]);
  assert.equal(work.errors.length + work.stale.length, 0);
  const hdf = batches[2].parts.find((p) => p.title.endsWith("дно ящика"))!;
  assert.equal(hdf.quantity, 3);
  assert.deepEqual(operationsOf(hdf), [punch]);
  assert.equal(pieces(updated, 16).stale.length, 1);
  const moved = {
    ...updated,
    walls: updated.walls.map((w) => ({ ...w, base: [...w.base].reverse() })),
  };
  assert.equal(pieces(moved).stale.length, 0);
});

test("повторный расчёт сохраняет фрезеровку до изменения исходной детали", () => {
  const row = {
    title: "Дверь",
    width: "300",
    height: "400",
    drillSource: "",
    millSource: "",
  };
  const prev = { ...row, ...applyOperations({}, [slot], "r") };
  assert.ok(isManualDrilling(prev));
  assert.deepEqual(
    operationsOf(carryManualDrilling([prev], [row])[0] as typeof prev),
    [slot],
  );
  assert.ok(
    "drillConflict" in
      carryManualDrilling([prev], [{ ...row, width: "400" }])[0],
  );
});
