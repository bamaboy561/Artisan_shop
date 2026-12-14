import assert from "node:assert/strict";
import test from "node:test";

import { contourOutline } from "../lib/bazis-b3d";

test("contour outline: rounded window inside a bottom panel", () => {
  // V7.Дно из реального проекта: прямоугольник 330 × 600 и окно со
  // скруглёнными углами R6 внутри.
  const shape = contourOutline([
    { type: 1, x1: 0, y1: 600, x2: 0, y2: 0 },
    { type: 1, x1: 0, y1: 0, x2: 330, y2: 0 },
    { type: 1, x1: 330, y1: 0, x2: 330, y2: 600 },
    { type: 1, x1: 330, y1: 600, x2: 0, y2: 600 },
    { type: 1, x1: 39, y1: 549, x2: 291, y2: 549 },
    { type: 2, cx: 291, cy: 543, x1: 291, y1: 549, x2: 297, y2: 543, flag: 0 },
    { type: 1, x1: 297, y1: 543, x2: 297, y2: 57 },
    { type: 2, cx: 291, cy: 57, x1: 297, y1: 57, x2: 291, y2: 51, flag: 0 },
    { type: 1, x1: 291, y1: 51, x2: 39, y2: 51 },
    { type: 2, cx: 39, cy: 57, x1: 39, y1: 51, x2: 33, y2: 57, flag: 0 },
    { type: 1, x1: 33, y1: 57, x2: 33, y2: 543 },
    { type: 2, cx: 39, cy: 543, x1: 33, y1: 543, x2: 39, y2: 549, flag: 0 },
  ]);
  assert.ok(shape);
  assert.equal(shape.outline.length, 4);
  assert.equal(shape.cutouts.length, 1);
  const window = shape.cutouts[0];
  const xs = window.map((point) => point[0]);
  const ys = window.map((point) => point[1]);
  // Дуги не выходят за окно 33…297 × 51…549.
  assert.equal(Math.min(...xs), 33);
  assert.equal(Math.max(...xs), 297);
  assert.equal(Math.min(...ys), 51);
  assert.equal(Math.max(...ys), 549);
  assert.ok(window.length > 8);
});

test("contour outline: corner notch with an arc stays inside the box", () => {
  // «бок шкаф право»: вырез под цоколь 20 × 90 со скруглением.
  const shape = contourOutline([
    { type: 1, x1: 350, y1: 0, x2: 350, y2: 2084 },
    { type: 1, x1: 350, y1: 2084, x2: 0, y2: 2084 },
    { type: 1, x1: 0, y1: 2084, x2: 0, y2: 90 },
    { type: 1, x1: 20, y1: 70, x2: 20, y2: 0 },
    { type: 2, cx: 0, cy: 70, x1: 0, y1: 90, x2: 20, y2: 70, flag: 0 },
    { type: 1, x1: 20, y1: 0, x2: 350, y2: 0 },
  ]);
  assert.ok(shape);
  assert.equal(shape.cutouts.length, 0);
  for (const [x, y] of shape.outline) {
    assert.ok(x >= 0 && x <= 350 && y >= 0 && y <= 2084);
  }
});

test("contour outline: a lone circle is a round part", () => {
  const shape = contourOutline([{ type: 3, cx: 100, cy: 100, r: 50 }]);
  assert.ok(shape);
  assert.equal(shape.outline.length, 60);
});
