import assert from "node:assert/strict";
import test from "node:test";

import { planAssemblySteps, toolsFor } from "../features/bazis/assembly/steps";
import type {
  BazisViewPanel,
  BazisViewProject,
} from "../features/bazis/project-view";

// Деталь-прямоугольник: name, блок, сдвиг по X и Y (мм), толщина.
const panel = (
  name: string,
  block: string,
  x: number,
  y: number,
  thickness = 16,
): BazisViewPanel => ({
  name,
  position: "",
  material: 0,
  thickness,
  length: 700,
  width: 500,
  edgedLengthSides: 0,
  edgedWidthSides: 0,
  edgeMaterial: "",
  complexContour: false,
  textured: false,
  block,
  blockId: block,
  box: {
    x: 0,
    y: 0,
    sizeX: 500,
    sizeY: 700,
    lengthAlongX: false,
    matrix: [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, 0],
  },
});

const project = (
  panels: BazisViewPanel[],
  fastenings: BazisViewProject["fastenings"] = [],
  joints: number[][] = [],
): BazisViewProject => ({
  orderName: "",
  materials: ["ЛДСП"],
  panels,
  hardware: [],
  fastenings,
  joints,
});

test("lower modules come first, left to right, then upper ones", () => {
  const { steps, blocks } = planAssemblySteps(
    project([
      panel("Боковина", "Верх 1", 0, 1400),
      panel("Боковина", "Низ 2", 600, 100),
      panel("Боковина", "Низ 1", 0, 100),
    ]),
  );

  assert.deepEqual(
    blocks.map((block) => block.label),
    ["Низ 1", "Низ 2", "Верх 1"],
  );
  assert.deepEqual(
    steps.map((step) => step.panel),
    [2, 1, 0],
  );
});

test("carcass goes before back panel and fronts inside a block", () => {
  const { steps } = planAssemblySteps(
    project([
      panel("Фасад", "Низ 1", 0, 100),
      panel("Задняя стенка", "Низ 1", 0, 100, 4),
      panel("Боковина", "Низ 1", 0, 100),
    ]),
  );

  assert.deepEqual(
    steps.map((step) => step.panel),
    [2, 1, 0],
  );
});

test("each fastener is counted once, when its last part is placed", () => {
  const { steps } = planAssemblySteps(
    project(
      [
        panel("Дно", "Низ 1", 0, 100),
        panel("Боковина", "Низ 1", 0, 116),
        panel("Боковина", "Низ 1", 584, 116),
      ],
      [
        { name: "Евровинт 7×50", panels: [0, 1] },
        { name: "Евровинт 7×50", panels: [0, 1] },
        { name: "Евровинт 7×50", panels: [0, 2] },
      ],
      [
        [0, 1],
        [0, 2],
      ],
    ),
  );
  const total = steps
    .flatMap((step) => step.fasteners)
    .reduce((sum, item) => sum + item.count, 0);

  assert.equal(total, 3);
  assert.deepEqual(steps[0].fasteners, []);
  assert.ok(steps.some((step) => step.tools.includes("Шестигранник 4 мм")));
});

test("tools follow fastener names", () => {
  assert.deepEqual(toolsFor(["Петля накладная", "Гвоздь 1,6"]), [
    "Шуруповёрт",
    "Молоток",
  ]);
});

test("nested blocks stay right after their own module", () => {
  const { blocks } = planAssemblySteps(
    project([
      panel("Боковина", "1/4", 600, 100),
      panel("Дно ящика", "1/2/3", 0, 150),
      panel("Боковина", "1/2", 0, 100),
    ]),
  );

  assert.deepEqual(
    blocks.map((block) => block.key),
    ["1/2", "1/4"],
  );
});

test("drawer box and its front become one short-named block", () => {
  const drawer = (name: string, y: number) => ({
    ...panel(name, "1/2/3", 0, y),
    block: "Блок4 / АНИМАЦИЯ ЯЩИКА и ФАСАДА / Короб (Ящик) DB",
  });
  const { blocks, steps } = planAssemblySteps(
    project([
      panel("Боковина", "1", 0, 0),
      drawer("гл ящ", 100),
      { ...drawer("Фасад_Ящика", 120), blockId: "1/2/4" },
    ]),
  );

  assert.equal(blocks.length, 2);
  assert.equal(blocks[1].label, "Блок4 · ящик 1");
  assert.deepEqual(
    steps.slice(1).map((item) => item.blockKey),
    ["1/2", "1/2"],
  );
});
