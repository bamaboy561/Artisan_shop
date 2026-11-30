import assert from "node:assert/strict";
import test from "node:test";

import {
  buildCuttingQuote,
  parseCuttingExtras,
  parseCuttingExtrasPrice,
} from "../features/cutting/quote";
import {
  buildCuttingWorksReport,
  cuttingWorksReportCsv,
  lineQuantity,
} from "../features/cutting/works-report";

const price = {
  sheetRate: 350,
  edgeRate: 30,
  ...parseCuttingExtrasPrice({
    drilling: { 5: 5, 8: 8, 35: 50 },
    milling: 200,
    bevel: 250,
    groove: 150,
  }),
};

function request(
  id: string,
  sheets: number,
  edge: number,
  extras: Record<string, unknown> | null,
  payment: "paid" | "unpaid" | "no-order",
  quotedTotal?: number | null,
) {
  const parsed = extras
    ? parseCuttingExtras({
        drilling: {},
        curveMeters: 0,
        bevelMeters: 0,
        source: "manager",
        ...extras,
      })
    : null;
  const quote = buildCuttingQuote(
    price,
    { cuttingSheetCount: sheets, cuttingEdgeMeters: edge },
    parsed,
  );
  return {
    id,
    number: id,
    contactName: "Клиент",
    createdAt: new Date("2026-11-20T06:00:00Z"),
    quotedTotal:
      quotedTotal === undefined ? (quote?.total ?? null) : quotedTotal,
    quote,
    payment,
  };
}

test("quantity is read from quote line detail", () => {
  assert.equal(lineQuantity("4 листа × 350 сом"), 4);
  assert.equal(lineQuantity("12,5 м × 30 сом"), 12.5);
  assert.equal(lineQuantity("1 200 отверстий × 5 сом"), 1200);
});

test("money is split by kind of work and matches totals", () => {
  const report = buildCuttingWorksReport([
    request(
      "A",
      4,
      20,
      {
        drilling: { 5: 10, 35: 4 },
        grooveMeters: 3,
        minifixHoles: 8,
        hdfSheets: 2,
      },
      "paid",
    ),
    request("B", 2, 10.5, { bevelMeters: 1.2, curveMeters: 2 }, "unpaid"),
    // Менеджер поставил «Итог» руками больше счёта.
    request("C", 1, 0, null, "no-order", 500),
    // Старая заявка: сумма без снимка прайса.
    { ...request("D", 1, 0, null, "paid"), quote: null, quotedTotal: 900 },
  ]);
  const amount = (key: string) =>
    report.rows.find((row) => row.key === key)?.amount;

  assert.equal(amount("sheets"), (4 + 2 + 1) * 350);
  assert.equal(amount("edge"), 30.5 * 30);
  assert.equal(amount("drilling"), 10 * 5 + 4 * 50);
  assert.equal(amount("hardware"), 8 * 25);
  assert.equal(amount("groove"), 3 * 150);
  assert.equal(amount("bevel"), 1.2 * 250);
  assert.equal(amount("curve"), 2 * 200);
  assert.equal(amount("hdfSheets"), 2 * 100);
  assert.equal(amount("manual"), 150);
  assert.equal(amount("unsplit"), 900);

  const sum = report.rows.reduce((total, row) => total + row.amount, 0);
  assert.equal(Math.round(sum), report.total);
  assert.equal(report.paid + report.unpaid + report.noOrder, report.total);
  for (const item of report.requests) {
    const parts = Object.values(item.byWork).reduce((a, b) => a + b, 0);
    assert.equal(Math.round(parts * 100) / 100, item.total);
  }

  const drilling = report.rows.find((row) => row.key === "drilling")!;
  assert.equal(drilling.quantity, 14);
  assert.equal(drilling.parts.length, 2);
  assert.equal(report.rows.find((row) => row.key === "edge")!.quantity, 30.5);
  assert.equal(report.rows.find((row) => row.key === "sheets")!.paid, 4 * 350);

  const csv = cuttingWorksReportCsv(report);
  assert.match(csv.split("\n")[0], /^Заявка;Дата;Клиент;Оплата;Распил ЛДСП/);
  assert.equal(csv.split("\n").length, 6);
});

test("requests without a sum are counted, not silently dropped", () => {
  const report = buildCuttingWorksReport([
    { ...request("E", 1, 0, null, "no-order"), quote: null, quotedTotal: null },
  ]);
  assert.equal(report.unpricedCount, 1);
  assert.equal(report.total, 0);
  assert.equal(report.rows.length, 0);
});

test("manual corrections that cancel out still show per request", () => {
  const up = request("F", 1, 0, null, "paid", 450);
  const down = request("G", 1, 0, null, "paid", 250);
  const report = buildCuttingWorksReport([up, down]);
  const manual = report.rows.find((row) => row.key === "manual");
  assert.ok(manual);
  assert.equal(manual.amount, 0);
  const csv = cuttingWorksReportCsv(report).split("\n");
  assert.match(csv[0], /Ручная правка/);
});

test("csv dates use Bishkek time", () => {
  const late = {
    ...request("H", 1, 0, null, "paid"),
    createdAt: new Date("2026-11-29T19:00:00Z"),
  };
  const csv = cuttingWorksReportCsv(buildCuttingWorksReport([late]));
  assert.match(csv.split("\n")[1], /;2026-11-30;/);
});
