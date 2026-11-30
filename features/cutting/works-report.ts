// Отчёт по распилу по видам работ: за какие работы приходят деньги —
// распил, кромка, присадка, отверстия под фурнитуру, фрезеровка, пазы,
// другие работы. Строится из счёта каждой заявки (buildCuttingQuote) по
// замороженным в заявке ценам.

import type { CuttingQuote } from "@/features/cutting/quote";
import { otherWorks } from "@/features/cutting/site-prices";

export type CuttingPaymentState = "paid" | "unpaid" | "no-order";

export type CuttingReportRequest = {
  id: string;
  number: string;
  contactName: string;
  createdAt: Date;
  // Сумма, которую менеджер назвал клиенту («Итог» заявки).
  quotedTotal: number | null;
  quote: CuttingQuote | null;
  payment: CuttingPaymentState;
};

export type CuttingWorkUnit = "sheet" | "m" | "pcs" | "";

export type CuttingWorkRow = {
  key: string;
  label: string;
  unit: CuttingWorkUnit;
  quantity: number;
  amount: number;
  paid: number;
  requests: number;
  // Подстроки: присадка по диаметрам, отверстия по фурнитуре.
  parts: Array<{
    key: string;
    label: string;
    unit: CuttingWorkUnit;
    quantity: number;
    amount: number;
  }>;
};

export type CuttingWorksReport = {
  rows: CuttingWorkRow[];
  total: number;
  paid: number;
  unpaid: number;
  noOrder: number;
  requestCount: number;
  // Заявки без суммы: не рассчитаны и «Итог» не указан.
  unpricedCount: number;
  // Отверстия без цены в прайсе (сумму называет менеджер).
  unpricedHoles: number;
  requests: Array<
    CuttingReportRequest & {
      total: number;
      byWork: Record<string, number>;
    }
  >;
};

type Group = { key: string; label: string; unit: CuttingWorkUnit };

const hardwareKeys = new Set<string>(
  otherWorks.filter((work) => work.group === "hardware").map((w) => w.key),
);

// Порядок групп в отчёте — как идут работы в цеху.
export const cuttingWorkGroups: Group[] = [
  { key: "sheets", label: "Распил ЛДСП / МДФ", unit: "sheet" },
  { key: "edge", label: "Кромление", unit: "m" },
  { key: "drilling", label: "Присадка (по диаметрам)", unit: "pcs" },
  { key: "hardware", label: "Отверстия под фурнитуру", unit: "pcs" },
  { key: "curve", label: "Фрезеровка (скругления)", unit: "m" },
  { key: "bevel", label: "Пропил под углом 45°", unit: "m" },
  { key: "groove", label: "Паз в пласти", unit: "m" },
  ...otherWorks
    .filter((work) => work.group === "material")
    .map((work) => ({
      key: work.key,
      label: work.label,
      unit: work.unit as CuttingWorkUnit,
    })),
  { key: "manual", label: "Ручная правка суммы менеджером", unit: "" },
  { key: "unsplit", label: "Без разбивки (старые заявки)", unit: "" },
];

const groupByKey = new Map(cuttingWorkGroups.map((g) => [g.key, g]));

function lineGroup(lineKey: string) {
  if (lineKey.startsWith("drill-")) return "drilling";
  if (hardwareKeys.has(lineKey)) return "hardware";
  return groupByKey.has(lineKey) ? lineKey : null;
}

// Количество из строки счёта: «4 листа × 350 сом», «12,5 м × 30 сом».
export function lineQuantity(detail: string) {
  const match = /^([\d\s\u00a0\u202f]+(?:,\d+)?)/.exec(detail);
  if (!match) return 0;
  const value = Number(
    match[1].replace(/[\s\u00a0\u202f]/g, "").replace(",", "."),
  );
  return Number.isFinite(value) ? value : 0;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

// Сумма заявки по видам работ. Строки счёта округляются вместе только в
// «Итоге», поэтому копейки и ручная правка менеджера идут отдельной
// строкой: сумма по видам работ всегда равна «Итогу» заявки.
export function splitRequestByWork(request: CuttingReportRequest) {
  const byWork: Record<string, number> = {};
  const parts: Record<string, Record<string, CuttingWorkRow["parts"][0]>> = {};
  const quantities: Record<string, number> = {};
  const lines = request.quote?.lines ?? [];
  let linesSum = 0;
  for (const line of lines) {
    if (line.amount === null) continue;
    const group = lineGroup(line.key);
    if (!group) continue;
    const quantity = lineQuantity(line.detail);
    byWork[group] = round2((byWork[group] ?? 0) + line.amount);
    quantities[group] = round2((quantities[group] ?? 0) + quantity);
    linesSum += line.amount;
    if (group === "drilling" || group === "hardware") {
      const groupParts = (parts[group] ??= {});
      const part = (groupParts[line.key] ??= {
        key: line.key,
        label: line.label,
        unit: "pcs",
        quantity: 0,
        amount: 0,
      });
      part.quantity += quantity;
      part.amount = round2(part.amount + line.amount);
    }
  }
  const quoteTotal = request.quote ? request.quote.total : null;
  const total = request.quotedTotal ?? quoteTotal ?? 0;
  if (request.quote) {
    const diff = round2(total - linesSum);
    if (Math.abs(diff) >= 1) byWork.manual = diff;
    else if (diff !== 0) {
      // Округление «Итога» до сома — к самой крупной строке.
      const biggest = Object.entries(byWork).sort((a, b) => b[1] - a[1])[0];
      if (biggest) byWork[biggest[0]] = round2(biggest[1] + diff);
    }
  } else if (total > 0) {
    byWork.unsplit = total;
  }
  return { byWork, parts, quantities, total };
}

export function buildCuttingWorksReport(
  requests: CuttingReportRequest[],
): CuttingWorksReport {
  const rows = new Map<string, CuttingWorkRow>();
  const report: CuttingWorksReport = {
    rows: [],
    total: 0,
    paid: 0,
    unpaid: 0,
    noOrder: 0,
    requestCount: requests.length,
    unpricedCount: 0,
    unpricedHoles: 0,
    requests: [],
  };

  for (const request of requests) {
    const { byWork, parts, quantities, total } = splitRequestByWork(request);
    report.unpricedHoles += request.quote?.unpricedHoles ?? 0;
    if (!(total > 0)) report.unpricedCount += 1;
    report.total += total;
    if (request.payment === "paid") report.paid += total;
    else if (request.payment === "unpaid") report.unpaid += total;
    else report.noOrder += total;
    report.requests.push({ ...request, total, byWork });

    for (const [key, amount] of Object.entries(byWork)) {
      const group = groupByKey.get(key);
      if (!group) continue;
      const row = rows.get(key) ?? {
        ...group,
        quantity: 0,
        amount: 0,
        paid: 0,
        requests: 0,
        parts: [],
      };
      row.amount = round2(row.amount + amount);
      row.quantity = round2(row.quantity + (quantities[key] ?? 0));
      if (request.payment === "paid") row.paid = round2(row.paid + amount);
      row.requests += 1;
      for (const part of Object.values(parts[key] ?? {})) {
        const existing = row.parts.find((item) => item.key === part.key);
        if (existing) {
          existing.quantity += part.quantity;
          existing.amount = round2(existing.amount + part.amount);
        } else row.parts.push({ ...part });
      }
      rows.set(key, row);
    }
  }

  report.rows = cuttingWorkGroups
    .map((group) => rows.get(group.key))
    .filter((row): row is CuttingWorkRow => Boolean(row))
    .map((row) => ({
      ...row,
      parts: row.parts.sort((a, b) => b.amount - a.amount),
    }));
  report.total = round2(report.total);
  report.paid = round2(report.paid);
  report.unpaid = round2(report.unpaid);
  report.noOrder = round2(report.noOrder);
  return report;
}

const unitLabels: Record<CuttingWorkUnit, string> = {
  sheet: "лист.",
  m: "м",
  pcs: "отв.",
  "": "",
};

export function formatWorkQuantity(quantity: number, unit: CuttingWorkUnit) {
  if (!unit || !quantity) return "—";
  return `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(quantity)} ${unitLabels[unit]}`;
}

// Дата заявки по Бишкеку — как фильтр периода и даты на странице.
const bishkekDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Bishkek",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function csvCell(value: string | number) {
  const text = String(value);
  return /[";\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// Таблица для Excel: строка на заявку, столбец на вид работ.
export function cuttingWorksReportCsv(report: CuttingWorksReport) {
  const groups = report.rows.map((row) => row.key);
  const paymentLabels: Record<CuttingPaymentState, string> = {
    paid: "Оплачено",
    unpaid: "Не оплачено",
    "no-order": "Нет заказа",
  };
  const header = [
    "Заявка",
    "Дата",
    "Клиент",
    "Оплата",
    ...report.rows.map((row) => row.label),
    "Итого",
  ];
  const lines = report.requests.map((request) => [
    request.number,
    bishkekDate.format(request.createdAt),
    request.contactName,
    paymentLabels[request.payment],
    ...groups.map((key) => request.byWork[key] ?? 0),
    request.total,
  ]);
  const totals = [
    "Итого",
    "",
    "",
    "",
    ...report.rows.map((row) => row.amount),
    report.total,
  ];
  return [header, ...lines, totals]
    .map((line) => line.map(csvCell).join(";"))
    .join("\n");
}
