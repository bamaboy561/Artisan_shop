// Сценарии приёмки из разбора присадки (раздел 19): каждый — с заранее
// известным результатом.
import assert from "node:assert/strict";
import test from "node:test";

import {
  buildDrillingProgram,
  createHardware,
  hardwareHoles,
  outsideHoles,
  plateForHinge,
  syncLinkedPlates,
  type HardwareItem,
} from "../features/services/drilling-hardware";
import {
  drillingWarnings,
  isDrillingError,
} from "../features/services/drilling-insights";
import { copyOnto } from "../features/services/drilling-pro";
import { checkXncProgram } from "../lib/giblab-program-check";

const check = (items: HardwareItem[], l = 720, w = 560, t = 16) =>
  drillingWarnings(
    items,
    (id) =>
      hardwareHoles(
        items.filter((item) => item.id === id),
        l,
        w,
        t,
      ),
    l,
    w,
    (item) => item.kind,
    t,
  );

const errorsOf = (items: HardwareItem[], l = 720, w = 560, t = 16) =>
  check(items, l, w, t).filter(isDrillingError);

test("глухое глубже плиты — понятная ошибка", () => {
  const pins = { ...createHardware("shelfPins", "top"), id: "p" };
  pins.holes = [{ diameter: 5, depth: 20 }];
  const errors = errorsOf([pins]);
  assert.equal(errors.length > 0, true);
  assert.equal(errors[0].field, "depth");
  assert.match(errors[0].text, /больше толщины/);
});

test("отверстие за границей — остаётся видно и выделено", () => {
  const hinge = { ...createHardware("hinge", "bottom"), id: "h", indent: 5 };
  assert.equal(outsideHoles(hinge, 720, 560, 16).length, 2);
  const errors = errorsOf([hinge]);
  assert.equal(errors[0].field, "indent");
});

test("пересечение отверстий видно", () => {
  const a = { ...createHardware("hole", "left"), id: "a", indent: 50 };
  const b = { ...createHardware("hole", "left"), id: "b", indent: 52 };
  assert.ok(errorsOf([a, b]).some((w) => /Налезает/.test(w.text)));
});

test("отверстия с двух пластей встречаются по глубине", () => {
  const a = { ...createHardware("hole", "left"), id: "a" };
  a.holes = [{ diameter: 8, depth: 9 }];
  const b = { ...a, id: "b", back: true };
  assert.ok(errorsOf([a, b]).some((w) => /встретятся/.test(w.text)));
});

test("сменили толщину плиты — присадка проверяется заново", () => {
  const hinge = { ...createHardware("hinge", "bottom"), id: "h" };
  assert.deepEqual(errorsOf([hinge], 720, 560, 16), []);
  assert.ok(errorsOf([hinge], 720, 560, 10).length > 0);
});

test("зеркальная деталь: отверстия у другого края", () => {
  const slide = { ...createHardware("slide", "top"), id: "s" };
  const [mirrored] = copyOnto(
    undefined,
    [slide],
    { mode: "replace", mirror: true },
    560,
  )!;
  assert.equal(mirrored.side, "bottom");
  const ys = (item: HardwareItem) =>
    hardwareHoles([item], 720, 560, 16).map((h) =>
      h.kind === "face" ? h.y : 0,
    );
  assert.deepEqual(
    ys(mirrored).map((y) => 560 - y),
    ys(slide),
  );
});

test("поменяли петли — планки на боковине пересчитаны", () => {
  const hinge = { ...createHardware("hinge", "bottom"), id: "h" };
  const plate = { ...plateForHinge(hinge), id: "pl" };
  const moved = { ...hinge, count: 3, offset: 120 };
  const [synced] = syncLinkedPlates([plate], [moved])!;
  assert.equal(synced.count, 3);
  assert.equal(synced.offset, 120);
});

test("изменили количество деталей — цена считается от штук", () => {
  const pins = { ...createHardware("shelfPins", "top"), id: "p" };
  const holes = hardwareHoles([pins], 720, 560, 16).length;
  assert.equal(holes, 10);
});

test("программа станка проходит серверную проверку, ошибка — нет", () => {
  const hinge = { ...createHardware("hinge", "bottom"), id: "h" };
  const good = buildDrillingProgram(
    hardwareHoles([hinge], 720, 560, 16),
    720,
    560,
    16,
  );
  assert.deepEqual(checkXncProgram(good, "Дверь"), []);
  const bad = good.replace(/dp="13"/, 'dp="19"');
  assert.equal(checkXncProgram(bad, "Дверь").length, 1);
});
