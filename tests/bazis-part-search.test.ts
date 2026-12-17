import assert from "node:assert/strict";
import test from "node:test";

import {
  findPartsByLabelPosition,
  parsePartQuery,
  partMatchesQuery,
} from "../features/bazis/part-search";

const side = {
  name: "Бок левый",
  position: "3",
  length: 720,
  width: 560,
  thickness: 16,
};

test("part search matches name, sizes and position from the label", () => {
  const match = (query: string) =>
    partMatchesQuery(side, parsePartQuery(query));

  assert.equal(match(""), true);
  assert.equal(match("бок"), true);
  assert.equal(match("БОК ЛЕВ"), true);
  assert.equal(match("720х560"), true);
  assert.equal(match("560 720"), true);
  assert.equal(match("бок 719,5"), true);
  assert.equal(match("№3"), true);
  assert.equal(match("поз 3"), true);
  // Номер позиции не путаем с толщиной 16 мм.
  assert.equal(match("№16"), false);
  assert.equal(match("полка"), false);
  assert.equal(match("720 720"), false);
  assert.equal(match("800"), false);
});

test("label position is searched in every Bazis file of the order", () => {
  const file1 = { panels: [{ position: "1" }, { position: "2" }] };
  const file2 = {
    panels: [{ position: "7" }, { position: "8" }, { position: "8" }],
  };

  // Старая этикетка без номера файла: позиция есть только во втором файле.
  assert.deepEqual(findPartsByLabelPosition([file1, file2], "8"), [
    { fileIndex: 1, panelIndex: 1 },
  ]);
  assert.deepEqual(findPartsByLabelPosition([file1, file2], "007"), [
    { fileIndex: 1, panelIndex: 0 },
  ]);
  // Позиция есть в обоих файлах — выбирает сборщик.
  assert.deepEqual(
    findPartsByLabelPosition([file1, { panels: [{ position: "2" }] }], "2"),
    [
      { fileIndex: 0, panelIndex: 1 },
      { fileIndex: 1, panelIndex: 0 },
    ],
  );
  // Новая этикетка «2-7»: файл 2, позиция 7.
  assert.deepEqual(findPartsByLabelPosition([file1, file2], "2-7"), [
    { fileIndex: 1, panelIndex: 0 },
  ]);
  assert.deepEqual(findPartsByLabelPosition([file1, file2], "5"), []);
  assert.deepEqual(findPartsByLabelPosition([file1, file2], ""), []);
});
