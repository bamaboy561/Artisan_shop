import assert from "node:assert/strict";
import test from "node:test";

import {
  decodeCutListFile,
  parseCutListText,
  parseLength,
} from "../features/services/cut-list-import";

test("размеры с единицами SketchUp переводятся в мм", () => {
  assert.equal(parseLength("720"), 720);
  assert.equal(parseLength("720 mm"), 720);
  assert.equal(parseLength("~ 720,5mm"), 720.5);
  assert.equal(parseLength("72 см"), 720);
  assert.equal(parseLength("0,72 m"), 720);
  assert.equal(parseLength("abc"), null);
});

test("выгрузка OpenCutList на русском: чистовой размер, кромка, материал", () => {
  const csv = [
    "N°;Определение;Количество;Длина - пильная;Ширина - пильная;Толщина - пильная;Пильная длина;Ширина;Толщина;Площадь - фактическая;Имя материала;Название;Маркеры;Кромка по длине 1;Кромка по длине 2;Кромка по ширине 1;Кромка по ширине 2",
    'A;Боковина;2;725 mm;565 mm;16 mm;720 mm;560 mm;16 mm;0,4 m²;ЛДСП Белый;#1;;"Кромка ПВХ (0,4 x 22)";;;',
    'B;Полка;3;569 mm;545 mm;16 mm;564 mm;540 mm;16 mm;0,3 m²;ЛДСП Белый;#2;;"Кромка ПВХ (2 x 22)";"Кромка ПВХ (2 x 22)";;',
    "C;Задняя стенка;1;700 mm;600 mm;3 mm;700 mm;600 mm;3 mm;0,4 m²;ХДФ;#3;;;;;",
  ].join("\n");
  const result = parseCutListText(csv);

  assert.equal(result.details.length, 3);
  assert.deepEqual(result.details[0], {
    title: "Боковина",
    length: 720,
    width: 560,
    quantity: 2,
    edgedSides: ["top"],
    material: "ЛДСП Белый 16 мм",
  });
  assert.deepEqual(result.details[1].edgedSides, ["top", "bottom"]);
  assert.equal(result.details[1].quantity, 3);
  assert.deepEqual(result.details[2].edgedSides, []);
  assert.equal(result.details[2].material, "ХДФ 3 мм");
});

test("выгрузка OpenCutList на английском через запятую", () => {
  const csv = [
    "No.,Designation,Quantity,Length - raw,Width - raw,Thickness - raw,Length,Width,Thickness,Material name,Edge Length 1,Edge Length 2,Edge Width 1,Edge Width 2",
    'A,Door,4,"1,985 mm",500 mm,16 mm,1982 mm,497 mm,16 mm,Kashmir,"PVC (1 x 22)","PVC (1 x 22)","PVC (1 x 22)","PVC (1 x 22)"',
  ].join("\n");
  const [door] = parseCutListText(csv).details;

  assert.equal(door.title, "Door");
  assert.equal(door.length, 1982);
  assert.equal(door.width, 497);
  assert.equal(door.quantity, 4);
  assert.deepEqual(door.edgedSides, ["top", "right", "bottom", "left"]);
});

test("свой шаблон сайта по-прежнему читается", () => {
  const result = parseCutListText(
    "Название\tДлина\tШирина\tКол-во\tД1\tД2\tШ1\tШ2\nБоковина\t720\t560\t2\t1\t0\t0\t0",
  );
  assert.deepEqual(result.details[0], {
    title: "Боковина",
    length: 720,
    width: 560,
    quantity: 2,
    edgedSides: ["top"],
  });
  assert.equal(
    parseCutListText("Полка 564 540 3 1Д").details[0].edgedSides.length,
    1,
  );
});

test("список деталей PRO100 с заголовком: толщина дописывается к материалу", () => {
  const csv = [
    "Название;Длина;Ширина;Толщина;Количество;Материал",
    "Боковина;720;560;16;2;ДСП Белый",
    "Полка;564;540;16;3;ДСП Белый 16 мм",
    "Задняя стенка;716;596;4;1;ДВП",
  ].join("\n");
  const { details, skippedLines } = parseCutListText(csv);

  assert.equal(skippedLines, 0);
  assert.deepEqual(details[0], {
    title: "Боковина",
    length: 720,
    width: 560,
    quantity: 2,
    edgedSides: [],
    material: "ДСП Белый 16 мм",
  });
  assert.equal(details[1].material, "ДСП Белый 16 мм");
  assert.equal(details[1].quantity, 3);
  assert.equal(details[2].material, "ДВП 4 мм");
});

test("список без заголовка «длина ширина толщина количество материал»", () => {
  const { details } = parseCutListText(
    ["Боковина;720;560;16;2;ДСП Белый", "Дно;564;560;16;1"].join("\n"),
  );

  assert.deepEqual(details[0], {
    title: "Боковина",
    length: 720,
    width: 560,
    quantity: 2,
    edgedSides: [],
    material: "ДСП Белый 16 мм",
  });
  assert.equal(details[1].quantity, 1);
  assert.equal(details[1].material, "Плита 16 мм");
});

test("прежний список «длина ширина количество кромка» читается как раньше", () => {
  const { details } = parseCutListText(
    ["Боковина 720 560 2 все", "Полка\t564\t540\t3\t1\t0\t0\t0"].join("\n"),
  );

  assert.equal(details[0].quantity, 2);
  assert.equal(details[0].edgedSides.length, 4);
  assert.equal(details[0].material, undefined);
  assert.equal(details[1].quantity, 3);
  assert.deepEqual(details[1].edgedSides, ["top"]);
});

test("кромка числом и текстом после количества не путается с толщиной", () => {
  const { details } = parseCutListText(
    [
      "Полка;564;540;3;4",
      "Полка 564 540 3 2 д",
      "Дно;564;540;16;0",
      "Стенка;700;500;4;2Д 1Ш",
    ].join("\n"),
  );

  assert.equal(details[0].quantity, 3);
  assert.equal(details[0].edgedSides.length, 4);
  assert.equal(details[0].material, undefined);
  assert.equal(details[1].quantity, 3);
  assert.deepEqual(details[1].edgedSides, ["top", "bottom"]);
  assert.equal(details[2].quantity, 16);
  assert.deepEqual(details[2].edgedSides, []);
  assert.equal(details[3].quantity, 4);
  assert.deepEqual(details[3].edgedSides, ["top", "right", "bottom"]);
});

test("список PRO100 в кодировке Windows-1251 читается по-русски", () => {
  // «Название;Длина;Ширина;Количество» и «Полка;564;540;3» в Windows-1251.
  const cp1251 = (text: string) =>
    Uint8Array.from([...text], (char) => {
      const code = char.charCodeAt(0);
      if (code < 128) return code;
      if (char === "ё") return 0xb8;
      if (char === "Ё") return 0xa8;
      return code - 0x410 + 0xc0;
    });
  const bytes = cp1251(
    "Название;Длина;Ширина;Количество\r\nПолка;564;540;3\r\n",
  );
  const { details } = parseCutListText(decodeCutListFile(bytes));

  assert.deepEqual(details, [
    { title: "Полка", length: 564, width: 540, quantity: 3, edgedSides: [] },
  ]);
  // Обычный UTF-8 остаётся как был.
  assert.equal(
    decodeCutListFile(new TextEncoder().encode("Полка;564;540")),
    "Полка;564;540",
  );
});
