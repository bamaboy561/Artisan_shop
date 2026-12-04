import assert from "node:assert/strict";
import test from "node:test";

import { presetPricePerSqM } from "../lib/calculator-preset-price";

const sheet = { width: 2800, height: 2070 }; // 5,796 м²

test("цена листа из карточки товара переводится в цену за м²", () => {
  const perSqM = presetPricePerSqM(5796, sheet, 610);
  assert.equal(Math.round(perSqM), 1000);
});

test("новая цена в карточке сразу меняет цену за м²", () => {
  const before = presetPricePerSqM(5796, sheet, 610);
  const after = presetPricePerSqM(6955, sheet, 610);
  assert.ok(after > before);
  assert.equal(Math.round(after * 5.796), 6955);
});

test("без цены в карточке остаётся общая цена материала", () => {
  assert.equal(presetPricePerSqM(null, sheet, 610), 610);
  assert.equal(presetPricePerSqM(0, sheet, 610), 610);
  assert.equal(presetPricePerSqM(5796, null, 610), 610);
});
