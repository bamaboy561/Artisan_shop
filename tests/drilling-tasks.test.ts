import assert from "node:assert/strict";
import test from "node:test";

import { hardwareHoles } from "../features/services/drilling-hardware";
import { drillingWarnings } from "../features/services/drilling-insights";
import {
  doorHinges,
  drawerSlides,
  fixedShelf,
  handleCentered,
  shelfPinsOnSide,
} from "../features/services/drilling-tasks";

const clean = (items: ReturnType<typeof fixedShelf>, l: number, w: number) =>
  drillingWarnings(
    items,
    (id) =>
      hardwareHoles(
        items.filter((item) => item.id === id),
        l,
        w,
        16,
      ),
    l,
    w,
    () => "",
    16,
  );

test("дверь: петли по высоте, модель задаёт глубину и отступ", () => {
  const tall = doorHinges(1800, 400, true, "sensys-8645-overlay");
  assert.equal(tall.side, "bottom");
  assert.equal(tall.count, 4);
  assert.equal(tall.holes[0].depth, 13);
  assert.ok(tall.indent >= 20.5 && tall.indent <= 24.5);
  const flap = doorHinges(800, 350, false);
  assert.equal(flap.side, "left");
  assert.equal(flap.count, 2);
  assert.equal(flap.model, undefined);
});

test("задачи дают присадку без ошибок на обычных деталях", () => {
  assert.deepEqual(clean([shelfPinsOnSide(720)], 720, 560), []);
  assert.deepEqual(clean(fixedShelf("side", 720, 560, 16), 720, 560), []);
  assert.deepEqual(clean(fixedShelf("shelf", 764, 540, 16), 764, 540), []);
  assert.deepEqual(clean([drawerSlides(560)], 720, 560), []);
  assert.deepEqual(
    clean([handleCentered(396, 180, "drawerFront")], 396, 180),
    [],
  );
  assert.equal(drawerSlides(560).spacing, 500);
});
