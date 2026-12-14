import assert from "node:assert/strict";
import test from "node:test";

import {
  buildDrillingProgram,
  createHardware,
  hardwareHoles,
  linkSources,
  partnerRow,
  placesAlong,
  sanitizeHardware,
  syncLinkedRows,
  withPartnerRow,
} from "../features/services/drilling-hardware";
import {
  grooveMillingProgram,
  millingMeters,
  rotateMilling,
  sanitizeMilling,
  emptyMilling,
} from "../features/services/part-milling";
import { partTemplate } from "../features/services/drilling-templates";

// Полка 764 × 500, конфирматы в оба торца, боковина 2000 × 560.
const shelfConfirmats = () => ({
  ...createHardware("confirmatEdge", "left"),
  count: 2,
  offset: 50,
  mirror: true,
});

test("confirmat on a shelf puts through holes on the side at the shelf height", () => {
  const confirmat = shelfConfirmats();
  const places = placesAlong(confirmat, 764, 500);
  assert.deepEqual(places, [50, 450]);
  // Полка уже боковины на 60 и стоит вровень с передним краем.
  const row = partnerRow(
    confirmat,
    places,
    { at: "height", height: 700, shift: 60 },
    16,
  );
  assert.equal(row.kind, "faceRow");
  assert.equal(row.side, "left");
  assert.equal(row.indent, 708);
  assert.deepEqual(row.places, [110, 510]);
  assert.deepEqual(row.holes, [{ diameter: 7, depth: 0 }]);
  assert.equal(row.linkedFrom, confirmat.id);
  const holes = hardwareHoles([row], 2000, 560, 16);
  assert.deepEqual(
    holes.map((hole) => hole.kind === "face" && [hole.x, hole.y, hole.depth]),
    [
      [708, 110, 16],
      [708, 510, 16],
    ],
  );
});

test("roof link goes to the top end of the side", () => {
  const dowel = {
    ...createHardware("dowelEdge", "left"),
    count: 2,
    offset: 130,
  };
  const row = partnerRow(
    dowel,
    placesAlong(dowel, 764, 560),
    { at: "top", height: 0, shift: 0 },
    16,
  );
  assert.equal(row.side, "right");
  assert.equal(row.indent, 8);
  assert.deepEqual(row.holes, [{ diameter: 8, depth: 12 }]);
});

test("partner row replaces the template row at the same place", () => {
  const side = partTemplate("side", 2000, 560, 16);
  const minifix = { ...createHardware("minifix", "left"), mirror: true };
  const row = partnerRow(
    minifix,
    placesAlong(minifix, 764, 560),
    { at: "bottom", height: 0, shift: 0 },
    16,
  );
  const next = withPartnerRow(side, row);
  // Шаблонный ряд Ø5 у дна ушёл, шканты Ø8 остались.
  assert.equal(
    next.filter(
      (item) =>
        item.kind === "faceRow" &&
        item.side === "left" &&
        item.holes[0].diameter === 5,
    ).length,
    1,
  );
  assert.equal(next.at(-1)?.linkedFrom, minifix.id);
  assert.equal(next.length, side.length);
});

test("moving the confirmats moves the linked side holes", () => {
  const confirmat = shelfConfirmats();
  const row = partnerRow(
    confirmat,
    placesAlong(confirmat, 764, 500),
    { at: "height", height: 700, shift: 60 },
    16,
  );
  const moved = { ...confirmat, places: [80, 420] };
  const sources = linkSources([{ hardware: [moved], length: 764, width: 500 }]);
  const synced = syncLinkedRows([row], sources)!;
  assert.deepEqual(synced[0].places, [140, 480]);
  // Ничего не поменялось — тот же массив.
  assert.equal(syncLinkedRows(synced, sources), synced);
  // Связь переживает сохранение черновика.
  const restored = sanitizeHardware(JSON.parse(JSON.stringify(synced)))!;
  assert.equal(restored[0].linkedFrom, confirmat.id);
  assert.equal(restored[0].linkShift, 60);
});

test("KINTAI drills two coaxial edge holes 6 mm above the shelf bottom", () => {
  const kintai = { ...createHardware("edgeFitting", "left"), count: 2 };
  const holes = hardwareHoles([kintai], 764, 500, 16);
  assert.equal(holes.length, 8);
  const first = holes.filter(
    (hole) =>
      hole.kind === "edge" && hole.side === "left" && hole.position === 50,
  );
  assert.deepEqual(
    first.map(
      (hole) => hole.kind === "edge" && [hole.diameter, hole.depth, hole.z],
    ),
    [
      [15, 15, 10],
      [8, 37, 10],
    ],
  );
  const program = buildDrillingProgram(holes, 764, 500, 16);
  assert.match(
    program,
    /<bl ver="2" y="450" z="10" dp="15" m="false" name="Bore15"\/>/,
  );
  // В боковине — Ø5 × 9, ось на 6 мм выше низа полки.
  const row = partnerRow(
    kintai,
    placesAlong(kintai, 764, 500),
    { at: "height", height: 400, shift: 0 },
    16,
  );
  assert.equal(row.indent, 406);
  assert.deepEqual(row.holes, [{ diameter: 5, depth: 9 }]);
});

test("LIBRA slots are milled through, flipped to GibLab y and rotate with the part", () => {
  const milling = {
    ...emptyMilling(),
    slots: [
      { x: 34.5, y: 531.75, length: 54.5, width: 12, depth: 0, vertical: true },
    ],
  };
  const program = grooveMillingProgram(800, 600, 4, milling)!;
  assert.match(program, /name="throughBoreDepth"/);
  assert.match(
    program,
    /<ms x="33.5" y="90.5" dp="throughBoreDepth" name="Mill10" c="0"\/><ml x="33.5" y="46"\/>/,
  );
  assert.equal(millingMeters(800, 600, milling).groove, 0.0545);
  const rotated = rotateMilling(milling, 800);
  assert.deepEqual(rotated.slots?.[0], {
    ...milling.slots[0],
    x: 531.75,
    y: 765.5,
    vertical: false,
  });
  assert.deepEqual(sanitizeMilling(milling)?.slots, milling.slots);
});
