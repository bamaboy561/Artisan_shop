import assert from "node:assert/strict";
import test from "node:test";

import {
  offerIncludes,
  offerStatus,
  offerTotal,
  parseOfferLines,
  parseOfferMarkup,
} from "@/features/constructor/offer-data";

test("цена клиенту: наша цена с наценкой, работа, сборка, доставка", () => {
  const markup = parseOfferMarkup({
    percent: "30",
    work: "5 000",
    assembly: 3000,
    delivery: -10,
  });
  assert.deepEqual(markup, {
    percent: 30,
    work: 5000,
    assembly: 3000,
    delivery: 0,
  });
  // 12 345 × 1,3 = 16 048,5 + 8 000 = 24 048,5 → до 10 вверх.
  assert.equal(offerTotal(12345, markup), 24050);
  assert.equal(offerTotal(0, parseOfferMarkup({})), 0);
  assert.equal(parseOfferMarkup({ percent: 9999 }).percent, 500);
});

test("клиент видит, что входит, без сумм", () => {
  assert.deepEqual(
    offerIncludes({ percent: 10, work: 0, assembly: 1, delivery: 1 }),
    ["материалы и изготовление деталей", "сборка и установка", "доставка"],
  );
});

test("статус предложения: отозвано, согласовано, истекло, замечания", () => {
  const now = new Date("2026-12-12T10:00:00Z");
  const future = "2026-12-20T00:00:00Z";
  const past = "2026-12-01T00:00:00Z";
  assert.equal(offerStatus({ expiresAt: future }, now), "active");
  assert.equal(offerStatus({ expiresAt: past }, now), "expired");
  assert.equal(
    offerStatus(
      { expiresAt: future, revokedAt: past, decision: "approved" },
      now,
    ),
    "revoked",
  );
  assert.equal(
    offerStatus({ expiresAt: past, decision: "approved" }, now),
    "approved",
  );
  assert.equal(
    offerStatus({ expiresAt: future, decision: "changes" }, now),
    "changes",
  );
});

test("строки предложения: только пары текста", () => {
  assert.deepEqual(
    parseOfferLines([
      { label: "Размеры", value: "1000 × 2000" },
      { label: "x", value: 5 },
      "мусор",
    ]),
    [{ label: "Размеры", value: "1000 × 2000" }],
  );
});
