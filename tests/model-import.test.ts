import assert from "node:assert/strict";
import test from "node:test";

import {
  modelProjectDetails,
  readModelProject,
} from "../features/bazis/model-import";

// Брусок в .obj: начало (x, y, z) и размеры (dx, dy, dz) в единицах модели.
function box(
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
  offset: number,
) {
  const corners = [
    [x, y, z],
    [x + dx, y, z],
    [x + dx, y + dy, z],
    [x, y + dy, z],
    [x, y, z + dz],
    [x + dx, y, z + dz],
    [x + dx, y + dy, z + dz],
    [x, y + dy, z + dz],
  ];
  const faces = [
    [1, 2, 3, 4],
    [5, 8, 7, 6],
    [1, 5, 6, 2],
    [2, 6, 7, 3],
    [3, 7, 8, 4],
    [4, 8, 5, 1],
  ];
  return [
    ...corners.map((c) => `v ${c.join(" ")}`),
    ...faces.map((f) => `f ${f.map((i) => i + offset).join(" ")}`),
  ].join("\n");
}

// Простой шкаф 600 × 720 × 560 из 16-мм плиты: две боковины, дно, крышка,
// задняя стенка 3 мм. Все доски в одном объекте и касаются друг друга.
function cabinet(unit: number) {
  const u = (mm: number) => mm / unit;
  const boards = [
    [0, 0, 0, 16, 720, 560],
    [584, 0, 0, 16, 720, 560],
    [16, 0, 0, 568, 16, 560],
    [16, 704, 0, 568, 16, 560],
    [0, 0, -3, 600, 720, 3],
  ];
  return [
    "o Шкаф",
    "usemtl ЛДСП_Белый",
    ...boards.map((b, i) =>
      box(
        ...(b.map(u) as [number, number, number, number, number, number]),
        i * 8,
      ),
    ),
  ].join("\n");
}

for (const [name, unit] of [
  ["мм", 1],
  ["см", 10],
  ["м", 1000],
  ["дюймы", 25.4],
] as const) {
  test(`reads every board of a merged cabinet in ${name}`, async () => {
    const file = new File([cabinet(unit)], "shkaf.obj");
    const project = await readModelProject(file);
    const sizes = project.panels
      .map(
        (panel) =>
          `${panel.name} ${Math.round(panel.length)}×${Math.round(panel.width)}×${Math.round(panel.thickness)}`,
      )
      .sort();

    assert.deepEqual(sizes, [
      "Боковина 720×560×16",
      "Боковина 720×560×16",
      "Дно 568×560×16",
      "Задняя стенка 720×600×3",
      "Крышка 568×560×16",
    ]);
    assert.equal(project.panels[0].block, "Шкаф");
  });
}

test("same boards become one cut-list row", async () => {
  const project = await readModelProject(new File([cabinet(1)], "shkaf.obj"));
  const sides = modelProjectDetails(project).find(
    (row) => row.title === "Боковина",
  );

  assert.equal(sides?.quantity, 2);
  assert.equal(sides?.material, "ЛДСП Белый 16 мм");
});
