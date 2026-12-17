import assert from "node:assert/strict";
import test from "node:test";

import {
  batchKey,
  isBatchRow,
  replaceBatchRows,
} from "../features/services/import-batch";

type Row = { id: string; importBatch?: string };

const file = "import-a";
const other = "import-b";

test("повторное сопоставление заменяет пачку файла, ручные строки остаются", () => {
  const rows: Row[] = [
    { id: "ручная 1" },
    { id: "дуб 1", importBatch: batchKey(file, "дуб") },
    { id: "дуб 2", importBatch: batchKey(file, "дуб") },
    { id: "ручная 2" },
    { id: "белый 1", importBatch: batchKey(file, "белый") },
    { id: "другой файл", importBatch: batchKey(other, "дуб") },
  ];
  // «Раскроить все» того же файла: оба материала файла уходят, новые
  // строки встают на место первой прежней.
  const all = replaceBatchRows(rows, (row) => isBatchRow(row, file), [
    { id: "новый дуб", importBatch: batchKey(file, "дуб") },
    { id: "новый белый", importBatch: batchKey(file, "белый") },
  ]);
  assert.deepEqual(
    all.map((row) => row.id),
    ["ручная 1", "новый дуб", "новый белый", "ручная 2", "другой файл"],
  );
  // Один материал файла: другой материал и ручные строки не трогаем.
  const one = replaceBatchRows(rows, (row) => isBatchRow(row, file, "дуб"), [
    { id: "дуб снова", importBatch: batchKey(file, "дуб") },
  ]);
  assert.deepEqual(
    one.map((row) => row.id),
    ["ручная 1", "дуб снова", "ручная 2", "белый 1", "другой файл"],
  );
  // Ещё раз — строк столько же, без дублей.
  const twice = replaceBatchRows(one, (row) => isBatchRow(row, file, "дуб"), [
    { id: "дуб снова", importBatch: batchKey(file, "дуб") },
  ]);
  assert.deepEqual(twice, one);
});

test("первый импорт файла добавляет строки в конец", () => {
  const rows: Row[] = [{ id: "ручная" }];
  assert.deepEqual(
    replaceBatchRows(rows, (row) => isBatchRow(row, file), [
      { id: "дуб 1", importBatch: batchKey(file, "дуб") },
    ]).map((row) => row.id),
    ["ручная", "дуб 1"],
  );
  assert.equal(isBatchRow({ id: "x" } as Row, file), false);
  assert.equal(
    isBatchRow({ id: "x", importBatch: "y" } as Row, undefined),
    false,
  );
});
