import assert from "node:assert/strict";
import test from "node:test";

import { create as createSkp } from "openskp";

import {
  originalOf,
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
  assert.equal(sides?.thicknessMm, 16);
  assert.equal(modelProjectDetails(project).find((row) => row.title === "Задняя стенка")?.thicknessMm, 3);
  assert.equal(sides?.material, "ЛДСП Белый 16 мм");
});

// Шкаф в рабочем файле SketchUp: детали — компоненты, размеры в дюймах,
// как хранит SketchUp. Файл собирает та же библиотека, что его читает.
function sketchUpWardrobe() {
  const mm = (value: number) => value / 25.4;
  const builder = createSkp();
  const oak = builder.addMaterial("Дуб Сонома", [196, 164, 120]);
  const board = (
    name: string,
    dx: number,
    dy: number,
    dz: number,
    places: Array<[number, number, number]>,
  ) => {
    const [x, y, z] = [mm(dx), mm(dy), mm(dz)];
    const quad = (points: number[][]) =>
      points.map(
        ([a, b, c]) => [a * x, b * y, c * z] as [number, number, number],
      );
    const definition = builder.addComponentDefinition(name, (def) => {
      for (const face of [
        [
          [0, 0, 0],
          [0, 1, 0],
          [1, 1, 0],
          [1, 0, 0],
        ],
        [
          [0, 0, 1],
          [1, 0, 1],
          [1, 1, 1],
          [0, 1, 1],
        ],
        [
          [0, 0, 0],
          [1, 0, 0],
          [1, 0, 1],
          [0, 0, 1],
        ],
        [
          [1, 0, 0],
          [1, 1, 0],
          [1, 1, 1],
          [1, 0, 1],
        ],
        [
          [1, 1, 0],
          [0, 1, 0],
          [0, 1, 1],
          [1, 1, 1],
        ],
        [
          [0, 1, 0],
          [0, 0, 0],
          [0, 0, 1],
          [0, 1, 1],
        ],
      ]) {
        def.addFace(quad(face), { material: oak });
      }
    });

    return () =>
      places.forEach(([px, py, pz]) =>
        builder.addInstance(definition, {
          translation: [mm(px), mm(py), mm(pz)],
        }),
      );
  };
  // SketchUp: X — ширина, Y — глубина, Z — высота.
  const place = [
    board("Боковина", 16, 560, 2000, [
      [0, 0, 0],
      [1184, 0, 0],
    ]),
    board("Полка", 1168, 540, 16, [
      [16, 0, 400],
      [16, 0, 800],
      [16, 0, 1200],
    ]),
    board("Крышка", 1168, 560, 16, [[16, 0, 1984]]),
  ];
  place.forEach((run) => run());

  return builder.toBytes();
}

test("рабочий файл SketchUp .skp: детали, размеры в мм, материал", async () => {
  const file = new File([Uint8Array.from(sketchUpWardrobe())], "Шкаф.skp");
  const project = await readModelProject(file);
  const details = modelProjectDetails(project);
  const row = (title: string) => details.find((item) => item.title === title);

  assert.equal(project.orderName, "Шкаф");
  assert.equal(project.panels.length, 6);
  assert.deepEqual(project.materials, ["Дуб Сонома 16 мм"]);
  assert.deepEqual(
    [
      row("Боковина")?.length,
      row("Боковина")?.width,
      row("Боковина")?.quantity,
    ],
    [2000, 560, 2],
  );
  assert.deepEqual(
    [row("Полка")?.length, row("Полка")?.width, row("Полка")?.quantity],
    [1168, 540, 3],
  );
  assert.equal(row("Крышка")?.quantity, 1);
});

test("original geometry stays out of the cutting list and project JSON", async () => {
  const file = new File([
    cabinet(1), "\no Handle\n", box(100, 100, 560, 8, 8, 120, 40),
  ], "with-handle.obj");
  const [project, preview] = await Promise.all([
    readModelProject(file), readModelProject(file),
  ]);
  assert.equal(project, preview);
  const source = originalOf(project);
  assert.ok(source);
  assert.equal(source.scale.x, 0.001);
  assert.ok(source.getObjectByName("Handle"));
  assert.equal(project.panels.length, 5);
  assert.equal(JSON.stringify(project).includes("Handle"), false);
  const plain = await readModelProject(new File([cabinet(1)], "cabinet.obj"));
  assert.deepEqual(modelProjectDetails(project), modelProjectDetails(plain));
});
