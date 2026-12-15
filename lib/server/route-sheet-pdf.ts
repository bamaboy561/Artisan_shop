import "server-only";

import path from "node:path";
import PDFDocument from "pdfkit";

import { RequestType } from "@/generated/prisma";
import {
  ARTISAN_LOGO_COLOR,
  artisanLogoLayout,
} from "@/lib/brand/artisan-logo-paths";
import { formatPrice } from "@/lib/commerce";
import { companyContacts } from "@/lib/site-config";
import { cuttingStageLabels } from "@/features/cutting/progress";
import {
  materialLineQuantityText,
  materialLineSizeText,
  materialSourceLabels,
  type MaterialLine,
} from "@/features/cutting/material-lines";
import type { CuttingQuote } from "@/features/cutting/quote";
import { parseRouteMessage } from "@/features/cutting/route-message";
import { getCuttingRequestQuote } from "@/lib/server/cutting-pricing";
import {
  getProductionPlans,
  productionPlanningAvailable,
} from "@/lib/server/production-planning";
import { getRequestMaterialLines } from "@/lib/server/request-material-lines";
import { getRequestDetailById } from "@/lib/server/request-inbox";

// Маршрутный лист распила для клиента в PDF: его можно отправить в
// WhatsApp или Telegram файлом. Внутреннее для цеха (QR админки, менеджер,
// графы «Распил ✓ / Кромка ✓», подписи) сюда не входит.

export type ClientRouteSheet = {
  number: string;
  fileName: string;
  contactName: string;
  contactPhone: string;
  createdAt: Date;
  dueDate: string | null;
  stage: string;
  pickupCell: string | null;
  sheetCount: number | null;
  edgeMeters: number | null;
  material: string | null;
  edgeOption: string | null;
  total: number | null;
  materialLines: MaterialLine[];
  quote: CuttingQuote | null;
  summary: string;
  parts: ReturnType<typeof parseRouteMessage>;
  rawMessage: string;
  productionComment: string | null;
};

export async function getClientRouteSheet(
  requestId: string,
): Promise<ClientRouteSheet | null> {
  const request = await getRequestDetailById(requestId);

  if (!request || request.type !== RequestType.CUTTING_SERVICE) {
    return null;
  }

  const number = request.number ?? request.id.slice(0, 8).toUpperCase();
  const [materialLines, quoteResult, plan] = await Promise.all([
    getRequestMaterialLines(request.id).catch(() => []),
    getCuttingRequestQuote(request).catch(() => null),
    productionPlanningAvailable()
      .then((ok) =>
        ok
          ? getProductionPlans([request.id]).then((m) => m.get(request.id))
          : undefined,
      )
      .catch(() => undefined),
  ]);
  const parts = parseRouteMessage(request.message);

  return {
    number,
    fileName: `Маршрутный лист ${number}.pdf`,
    contactName: request.contactName,
    contactPhone: request.contactPhone,
    createdAt: new Date(request.createdAt),
    dueDate: plan?.dueDate ?? null,
    stage: request.cuttingStage
      ? cuttingStageLabels[request.cuttingStage]
      : "Принята",
    pickupCell: request.cuttingPickupCell ?? null,
    sheetCount: request.cuttingSheetCount ?? null,
    edgeMeters: request.cuttingEdgeMeters ?? null,
    material: request.material ?? request.product?.name ?? null,
    edgeOption: request.edgeOption ?? null,
    total: request.quotedTotal ?? quoteResult?.quote?.total ?? null,
    materialLines,
    quote: quoteResult?.quote ?? null,
    summary: parts?.summary ?? "",
    parts,
    rawMessage: request.message || request.subject || "",
    productionComment: request.productionComment ?? null,
  };
}

const PAGE = { width: 595.28, height: 841.89, margin: 40 };
const INK = "#1f1d1a";
const MUTED = "#6b665e";
const LINE = "#c9c3b8";
const FILL = "#f2efe9";

function formatDate(value: Date) {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Asia/Bishkek",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(value);
}

function formatDueDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-");

  return year && month && day ? `${day}.${month}.${year}` : value;
}

export async function renderClientRouteSheetPdf(sheet: ClientRouteSheet) {
  const doc = new PDFDocument({
    size: "A4",
    margin: PAGE.margin,
    bufferPages: true,
    info: {
      Title: `Маршрутный лист распила ${sheet.number}`,
      Author: "Artisan",
    },
  });
  const fonts = path.join(process.cwd(), "public/fonts");
  doc.registerFont("regular", path.join(fonts, "NotoSans-Regular.ttf"));
  doc.registerFont("bold", path.join(fonts, "NotoSans-Bold.ttf"));
  doc.font("regular");
  const chunks: Buffer[] = [];
  const result = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const left = PAGE.margin;
  const width = PAGE.width - PAGE.margin * 2;
  const bottom = PAGE.height - PAGE.margin - 24;
  let y = PAGE.margin;

  const ensure = (height: number) => {
    if (y + height > bottom) {
      doc.addPage();
      y = PAGE.margin;
    }
  };

  // Шапка: логотип, заголовок, номер заявки.
  const logo = artisanLogoLayout("horizontal");
  const logoHeight = 30;
  const k = logoHeight / logo.height;
  doc.save();
  doc.translate(left, y).scale(k);
  for (const part of logo.parts) {
    doc.save();
    doc.translate(part.x, part.y).scale(part.scale);
    for (const d of part.paths) doc.path(d).fill(ARTISAN_LOGO_COLOR);
    doc.restore();
  }
  doc.restore();
  doc
    .font("regular")
    .fontSize(8)
    .fillColor(MUTED)
    .text(`Сформирован: ${formatDate(new Date())}`, left, y + 4, {
      width,
      align: "right",
    });
  y += logoHeight + 16;
  doc
    .font("bold")
    .fontSize(20)
    .fillColor(INK)
    .text("Маршрутный лист распила", left, y, { width });
  y += 28;
  doc.font("bold").fontSize(28).text(sheet.number, left, y, { width });
  y += 40;
  doc
    .moveTo(left, y)
    .lineTo(left + width, y)
    .lineWidth(1.5)
    .strokeColor(INK)
    .stroke();
  y += 12;

  // Основные поля — две колонки.
  const fields: [string, string][] = [
    ["Клиент", sheet.contactName],
    ["Телефон", sheet.contactPhone],
    ["Дата приёма", formatDate(sheet.createdAt)],
    [
      "Срок готовности",
      sheet.dueDate ? formatDueDate(sheet.dueDate) : "Уточняет менеджер",
    ],
    ["Этап", sheet.stage],
    ["Ячейка выдачи", sheet.pickupCell || "Назначается при готовности"],
    ["Количество листов", sheet.sheetCount ? `${sheet.sheetCount} шт.` : "—"],
    [
      "Кромка, пог. м",
      sheet.edgeMeters != null
        ? `${sheet.edgeMeters.toLocaleString("ru-RU", { maximumFractionDigits: 2 })} м`
        : "—",
    ],
  ];

  if (!sheet.materialLines.some((line) => line.kind === "SHEET")) {
    fields.push(["Материал", sheet.material ?? "—"]);
  }
  if (!sheet.materialLines.some((line) => line.kind === "EDGE")) {
    fields.push(["Кромка", sheet.edgeOption ?? "—"]);
  }
  fields.push([
    "Сумма работ",
    sheet.total != null ? formatPrice(sheet.total) : "Рассчитывается",
  ]);

  const colWidth = (width - 20) / 2;
  for (let i = 0; i < fields.length; i += 2) {
    const row = fields.slice(i, i + 2);
    const heights = row.map(([, value]) =>
      doc.font("bold").fontSize(10).heightOfString(value, { width: colWidth }),
    );
    const rowHeight = 12 + Math.max(...heights) + 8;
    ensure(rowHeight);
    row.forEach(([label, value], index) => {
      const x = left + index * (colWidth + 20);
      doc.font("regular").fontSize(8).fillColor(MUTED).text(label, x, y);
      doc
        .font("bold")
        .fontSize(10)
        .fillColor(INK)
        .text(value, x, y + 11, { width: colWidth });
      doc
        .moveTo(x, y + rowHeight - 3)
        .lineTo(x + colWidth, y + rowHeight - 3)
        .lineWidth(0.5)
        .strokeColor(LINE)
        .stroke();
    });
    y += rowHeight + 4;
  }

  const heading = (text: string) => {
    ensure(40);
    y += 10;
    doc.font("bold").fontSize(11).fillColor(INK).text(text, left, y, { width });
    y += 18;
  };

  // Простая таблица с переносом строк и переходом на новую страницу.
  const table = (
    columns: {
      title: string;
      width: number;
      align?: "left" | "right" | "center";
    }[],
    rows: string[][],
    options: { fontSize?: number; boldLast?: boolean } = {},
  ) => {
    const fontSize = options.fontSize ?? 8.5;
    const pad = 4;
    const total = columns.reduce((sum, column) => sum + column.width, 0);
    const widths = columns.map((column) => (column.width / total) * width);
    const drawRow = (cells: string[], header: boolean, bold: boolean) => {
      doc.font(header || bold ? "bold" : "regular").fontSize(fontSize);
      const height =
        Math.max(
          ...cells.map((cell, index) =>
            doc.heightOfString(cell || " ", { width: widths[index] - pad * 2 }),
          ),
        ) +
        pad * 2;
      if (y + height > bottom) {
        doc.addPage();
        y = PAGE.margin;
        if (!header)
          drawRow(
            columns.map((column) => column.title),
            true,
            false,
          );
        doc.font(bold ? "bold" : "regular").fontSize(fontSize);
      }
      let x = left;
      if (header || bold) {
        doc.rect(left, y, width, height).fill(FILL);
      }
      cells.forEach((cell, index) => {
        doc
          .rect(x, y, widths[index], height)
          .lineWidth(0.5)
          .strokeColor(LINE)
          .stroke();
        doc.fillColor(header ? MUTED : INK).text(cell, x + pad, y + pad, {
          width: widths[index] - pad * 2,
          align: columns[index].align ?? "left",
        });
        x += widths[index];
      });
      y += height;
    };

    drawRow(
      columns.map((column) => column.title),
      true,
      false,
    );
    rows.forEach((row, index) =>
      drawRow(
        row,
        false,
        Boolean(options.boldLast) && index === rows.length - 1,
      ),
    );
    y += 6;
  };

  const sheetLines = sheet.materialLines.filter(
    (line) => line.kind === "SHEET",
  );
  const edgeLines = sheet.materialLines.filter((line) => line.kind === "EDGE");
  for (const [title, list] of [
    ["Листы", sheetLines],
    ["Кромка", edgeLines],
  ] as const) {
    if (!list.length) continue;
    heading(title);
    table(
      [
        { title: "№", width: 5, align: "center" },
        { title: "Материал", width: 48 },
        { title: "Размер", width: 20 },
        { title: "Кол-во", width: 12, align: "right" },
        { title: "Откуда", width: 15 },
      ],
      list.map((line, index) => [
        String(index + 1),
        line.name,
        materialLineSizeText(line) ?? "",
        materialLineQuantityText(line) ?? "",
        materialSourceLabels[line.source],
      ]),
    );
  }

  if (sheet.quote && sheet.quote.lines.length > 0) {
    heading("Стоимость работ");
    table(
      [
        { title: "Работа", width: 75 },
        { title: "Сумма", width: 25, align: "right" },
      ],
      [
        ...sheet.quote.lines.map((line) => [
          line.detail ? `${line.label} — ${line.detail}` : line.label,
          line.amount === null ? "уточняется" : formatPrice(line.amount),
        ]),
        ["Итого за работы", formatPrice(sheet.quote.total)],
      ],
      { boldLast: true },
    );
    if (sheet.total != null && sheet.total !== sheet.quote.total) {
      doc
        .font("regular")
        .fontSize(8)
        .fillColor(MUTED)
        .text(
          `Итоговая сумма по заявке: ${formatPrice(sheet.total)}.`,
          left,
          y,
          {
            width,
          },
        );
      y += 14;
    }
  }

  if (sheet.productionComment) {
    heading("Комментарий производства");
    doc.font("regular").fontSize(9.5).fillColor(INK);
    ensure(doc.heightOfString(sheet.productionComment, { width }) + 6);
    doc.text(sheet.productionComment, left, y, { width });
    y = doc.y + 6;
  }

  if (sheet.parts) {
    if (sheet.summary) {
      heading("Материал и расчёт");
      doc.font("regular").fontSize(8.5).fillColor(INK);
      for (const line of sheet.summary.split("\n")) {
        const h = doc.heightOfString(line, { width });
        ensure(h);
        doc.text(line, left, y, { width });
        y += h;
      }
      y += 4;
    }
    heading(`Детали: ${sheet.parts.parts.length} поз.`);
    table(
      [
        { title: "№", width: 5, align: "center" },
        { title: "Деталь", width: 25 },
        { title: "Размер", width: 15 },
        { title: "Кол-во", width: 8, align: "center" },
        { title: "Кромка", width: 17 },
        { title: "Ориентация", width: 13 },
        { title: "Лист", width: 17 },
      ],
      sheet.parts.parts.map((part) => [
        part.sequence,
        part.title,
        part.size,
        part.quantity,
        part.edge,
        part.orientation,
        part.sheets,
      ]),
      { fontSize: 8 },
    );
    if (sheet.parts.comment) {
      heading("Ваш комментарий");
      doc.font("regular").fontSize(9.5).fillColor(INK);
      ensure(doc.heightOfString(sheet.parts.comment, { width }) + 6);
      doc.text(sheet.parts.comment, left, y, { width });
      y = doc.y + 6;
    }
  } else if (sheet.rawMessage) {
    heading("Материал и детали");
    doc.font("regular").fontSize(8.5).fillColor(INK);
    for (const line of sheet.rawMessage.split(/\r?\n/)) {
      const h = doc.heightOfString(line || " ", { width });
      ensure(h);
      doc.text(line || " ", left, y, { width });
      y += h;
    }
  }

  // Подвал с контактами и номерами страниц.
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    const footerY = PAGE.height - PAGE.margin - 16;
    doc
      .moveTo(left, footerY - 6)
      .lineTo(left + width, footerY - 6)
      .lineWidth(0.5)
      .strokeColor(LINE)
      .stroke();
    doc
      .font("regular")
      .fontSize(7.5)
      .fillColor(MUTED)
      .text(
        `Artisan · ${companyContacts.phone} · ${companyContacts.address} · ${companyContacts.hours}`,
        left,
        footerY,
        { width: width - 60, lineBreak: false },
      )
      .text(`${i - range.start + 1} / ${range.count}`, left, footerY, {
        width,
        align: "right",
        lineBreak: false,
      });
  }

  doc.end();

  return result;
}
