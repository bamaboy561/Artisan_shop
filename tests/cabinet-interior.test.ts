import assert from "node:assert/strict";
import test from "node:test";

import { buildCabinetModel } from "../features/constructor/cabinet-model";
import {
  buildCabinet,
  type CabinetSpec,
} from "../features/services/cabinet-builder";
import {
  buildKitchen,
  KITCHEN_DEFAULTS,
} from "../features/services/kitchen-builder";

const wall: CabinetSpec = {
  kind: "wall",
  name: "В1",
  width: 800,
  height: 720,
  depth: 300,
  plinth: 0,
  shelves: 2,
  doors: 2,
  joint: "confirmat",
};

test("свои высоты полок: полки на своих местах, полкодержатели за ними", () => {
  const even = buildCabinet(wall, 16);
  const own = buildCabinet({ ...wall, shelfHeights: [400, 150] }, 16);
  assert.notDeepEqual(own.shelvesAt, even.shelvesAt);
  assert.deepEqual(own.shelvesAt, [150, 400]);
  const side = own.parts.find((p) => p.title.endsWith("боковина левая"))!;
  const pins = side.hardware!.filter((h) => h.kind === "shelfPins").map((h) => h.offset);
  assert.ok(pins.some((o) => Math.abs(o - (150 - 6)) < 10), String(pins));
  assert.deepEqual(own.shelfSpace, [16, 704]);
  // Слишком близко к крыше и друг к другу — раздвигаются.
  const tight = buildCabinet({ ...wall, shelfHeights: [700, 700] }, 16);
  assert.ok(tight.shelvesAt[1] + 16 <= 704 - 60);
  assert.ok(tight.shelvesAt[1] - tight.shelvesAt[0] >= 16 + 60);
  // Число не совпало с полками — делим поровну.
  assert.deepEqual(buildCabinet({ ...wall, shelfHeights: [300] }, 16).shelvesAt, even.shelvesAt);
});

test("перегородка: деталь на конфирматах, сквозные Ø5, полки в двух секциях", () => {
  const result = buildCabinet({ ...wall, partition: 300 }, 16);
  assert.equal(result.partitionAt, 300);
  const partition = result.parts.find((p) => p.title.endsWith(": перегородка"))!;
  assert.equal(partition.length, 720 - 32);
  assert.equal(partition.width, 300);
  const through = partition.hardware!.filter((h) => h.kind === "shelfPins");
  assert.equal(through.length, 2);
  assert.ok(through.every((h) => h.holes[0].depth === 0));
  for (const title of ["крыша", "дно"]) {
    const part = result.parts.find((p) => p.title.endsWith(`: ${title}`))!;
    assert.ok(
      part.hardware!.some((h) => h.kind === "faceRow" && h.indent === 300 + 8 - 16),
      title,
    );
  }
  const left = result.parts.find((p) => p.title.endsWith(": полка"))!;
  const right = result.parts.find((p) => p.title.endsWith(": полка, секция 2"))!;
  assert.equal(left.quantity, 2);
  assert.equal(right.quantity, 2);
  assert.ok(left.length < right.length);
  // По центру — одна строка на обе секции.
  const centre = buildCabinet({ ...wall, partition: (800 - 16) / 2 }, 16);
  const shelves = centre.parts.filter((p) => /: полка/.test(p.title));
  assert.equal(shelves.length, 1);
  assert.equal(shelves[0].quantity, 4);
  // Не ближе 150 мм к боковине.
  assert.equal(buildCabinet({ ...wall, partition: 20 }, 16).partitionAt, 16 + 150);
  // В тумбе с царгами: сверху по конфирмату в каждую царгу.
  const rails = buildCabinet({ ...wall, kind: "base", rails: true, partition: 300 }, 16);
  assert.equal(rails.partitionAt, 300);
  const rail = rails.parts.find((p) => p.title.endsWith(": царга"))!;
  assert.ok(rail.hardware!.some((h) => h.kind === "faceRow" && h.indent === 292));
  const railPartition = rails.parts.find((p) => p.title.endsWith(": перегородка"))!;
  assert.ok(railPartition.hardware!.some((h) => h.kind === "confirmatEdge" && h.side === "right" && h.offset === 50));
  // С ящиками — нельзя, говорим об этом.
  const drawers = buildCabinet({ ...wall, kind: "base", drawers: 2, partition: 300 }, 16);
  assert.equal(drawers.partitionAt, undefined);
  assert.ok(drawers.problems.some((p) => p.includes("Перегородку")));
});

test("в 3D полки и перегородку можно взять пальцем", () => {
  const spec = { ...wall, partition: 300 };
  const boxes = buildCabinetModel(spec, 16, buildCabinet(spec, 16), {
    doorOpen: 0,
    bodyMaterial: "Дуб",
    facadeMaterial: "Белый",
  });
  const shelves = boxes.filter((b) => b.handle?.kind === "shelf");
  assert.equal(shelves.length, 4);
  assert.ok(shelves.every((b) => b.handle!.axis === "y"));
  const partition = boxes.filter((b) => b.handle?.kind === "partition");
  assert.equal(partition.length, 1);
  assert.equal(partition[0].handle!.axis, "x");
});

test("кухня: у блока свои полки, высоты и перегородка", () => {
  const spec = {
    ...KITCHEN_DEFAULTS,
    walls: [
      {
        ...KITCHEN_DEFAULTS.walls[0],
        top: [
          { type: "doors" as const, width: 800, shelves: 2, shelfHeights: [200, 450], partition: 300 },
          ...KITCHEN_DEFAULTS.walls[0].top.slice(1),
        ],
      },
    ],
  };
  const block = buildKitchen(spec, 16).modules.find((m) => m.code === "В1")!;
  assert.deepEqual(block.result!.shelvesAt, [200, 450]);
  assert.equal(block.result!.partitionAt, 300);
  // Тумба с ящиками: перегородка не ставится.
  const base = buildKitchen(
    {
      ...KITCHEN_DEFAULTS,
      walls: [
        {
          ...KITCHEN_DEFAULTS.walls[0],
          base: [
            { type: "drawers" as const, width: 600, partition: 250 },
            ...KITCHEN_DEFAULTS.walls[0].base.slice(1),
          ],
        },
      ],
    },
    16,
  );
  assert.ok(base.problems.some((p) => p.startsWith("Н1") && p.includes("Перегородку")));
});
