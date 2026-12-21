import assert from "node:assert/strict";
import test from "node:test";

import {
  matchEdgeTapes,
  prepareEdgeTapes,
  parseEdgeTapeThickness,
  pickEdgeTape,
} from "../lib/calculator-edge-tape";

const edges = [
  {
    name: "Дуб Вотан 1*19мм",
    sku: "SWISSKRONOKROMKADU",
    price: 12,
    brand: "Swiss Krono",
    inStock: true,
  },
  {
    name: "Дуб Вотан 2х22",
    sku: "DV-2",
    price: 30,
    brand: "Swiss Krono",
    inStock: true,
  },
  {
    name: "Дуб Вотан 0,4x19",
    sku: "EG-04",
    price: 6,
    brand: "Egger",
    inStock: true,
  },
  {
    name: "Белый 1*19мм",
    sku: "W-1",
    price: 10,
    brand: "Swiss Krono",
    inStock: true,
  },
  { name: "Дуб Вотан 1*22", sku: "NP", price: null, brand: "", inStock: true },
];

test("толщина ленты читается из названия", () => {
  assert.equal(parseEdgeTapeThickness("Дуб Вотан 1*19мм"), 1);
  assert.equal(parseEdgeTapeThickness("Кромка 0,4х19"), 0.4);
  assert.equal(parseEdgeTapeThickness("ПВХ 2 x 22 мм"), 2);
  assert.equal(parseEdgeTapeThickness("Кромка ПВХ Кашемир шагрень 19/1"), 1);
  assert.equal(parseEdgeTapeThickness("Кромка ПВХ Белый/22/1.0"), 1);
  assert.equal(parseEdgeTapeThickness("Дуб Вотан"), null);
});

test("к плите подбираются ленты того же декора, без цены — нет", () => {
  const tapes = matchEdgeTapes(
    { name: "Дуб Вотан", brand: "Swiss Krono" },
    edges,
  );
  assert.deepEqual(
    tapes.map((tape) => tape.sku),
    ["SWISSKRONOKROMKADU", "DV-2", "EG-04"],
  );
});

test("R-2460: 1 мм — лента Дуб Вотан 1*19 по 12 сом", () => {
  const tapes = matchEdgeTapes(
    { name: "Дуб Вотан", brand: "Swiss Krono" },
    edges,
  );
  const tape = pickEdgeTape(tapes, 1);
  assert.equal(tape?.sku, "SWISSKRONOKROMKADU");
  assert.equal(Math.round(129.36 * (tape?.price ?? 0)), 1552);
  assert.equal(pickEdgeTape(tapes, 2)?.sku, "DV-2");
  assert.equal(pickEdgeTape(tapes, 0.4)?.sku, "EG-04");
});

test("нет такой толщины — ближайшая; нет ленты — null", () => {
  const tapes = matchEdgeTapes(
    { name: "Дуб Вотан", brand: "Swiss Krono" },
    edges,
  );
  assert.equal(pickEdgeTape(tapes, 0.8)?.sku, "SWISSKRONOKROMKADU");
  assert.equal(pickEdgeTape([], 1), null);
  assert.equal(
    pickEdgeTape(matchEdgeTapes({ name: "Орех Пацифик", brand: "" }, edges), 1),
    null,
  );
});

test("ширина: лента не уже нужной, из подходящих самая узкая", () => {
  const tapes = matchEdgeTapes({ name: "Кашемир", brand: "" }, [
    { name: "Кашемир 19/1", sku: "K19", price: 12, brand: "", inStock: true },
    { name: "Кашемир 22/1.0", sku: "K22", price: 14, brand: "", inStock: true },
    { name: "Кашемир 2х22", sku: "K22-2", price: 30, brand: "", inStock: true },
  ]);
  assert.deepEqual(
    tapes.map((tape) => [tape.thicknessMm, tape.widthMm]),
    [
      [1, 19],
      [1, 22],
      [2, 22],
    ],
  );
  assert.equal(pickEdgeTape(tapes, 1, 19)?.sku, "K19");
  assert.equal(pickEdgeTape(tapes, 1, 21)?.sku, "K22");
  assert.equal(pickEdgeTape(tapes, 2, 19)?.sku, "K22-2");
  assert.equal(pickEdgeTape(tapes, 1, 28), null);
});

test("prepared edge list gives the same tapes as the raw list", () => {
  const edges = [
    {
      name: "Кромка ПВХ Дуб Вотан 1*19мм",
      sku: "E1",
      price: 30,
      brand: "Rehau",
      inStock: true,
    },
    {
      name: "Кромка ПВХ Дуб Вотан светлый 0,4*19",
      sku: "E2",
      price: 12,
      brand: "Swiss Krono",
      inStock: true,
    },
    {
      name: "Кромка ПВХ Белый 1*19",
      sku: "E3",
      price: 20,
      brand: "Swiss Krono",
      inStock: true,
    },
    {
      name: "Кромка Дуб Вотан без цены",
      sku: "E4",
      price: null,
      brand: "",
      inStock: true,
    },
  ];
  const plate = { name: "Дуб Вотан 2.75*1.83", brand: "Swiss Krono" };
  assert.deepEqual(
    matchEdgeTapes(plate, prepareEdgeTapes(edges)),
    matchEdgeTapes(plate, edges),
  );
  assert.deepEqual(
    matchEdgeTapes(plate, edges).map((tape) => tape.sku),
    ["E2", "E1"],
  );
});
