import assert from "node:assert/strict";
import test from "node:test";

import {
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
