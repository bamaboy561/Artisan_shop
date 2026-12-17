import "server-only";
import { randomUUID } from "node:crypto";
import { previewGibLabMaterials } from "@/features/production/giblab-match";
import { getGibLabMatchCatalog } from "@/lib/server/giblab-catalog";

import type { CuttingExtras } from "@/features/cutting/quote";
import { summarizeMaterialLines } from "@/features/cutting/material-lines";
import {
  decodeGibLabProject,
  isGibLabProjectXml,
  isHdfSheet,
  readGibLabProject,
  type GibLabProjectSummary,
} from "@/features/production/giblab-project-read";
import { getDb } from "@/lib/db";
import { readCuttingExtras } from "@/lib/server/cutting-pricing";
import { readRequestFileBytes } from "@/lib/server/request-file-content";
import { applyRequestCuttingDetails } from "@/lib/server/request-inbox";
import {
  getRequestMaterialLines,
  ensureRequestMaterialLinesTable,
} from "@/lib/server/request-material-lines";

export const isGibLabProjectFileName = (name: string) =>
  /\.project$/i.test(name);

// Сводка готового проекта GibLab из файла заявки; null — файл не читается.
export async function readRequestGibLabSummary(fileUrl: string) {
  const bytes = await readRequestFileBytes(fileUrl);
  if (!bytes) return null;
  const xml = decodeGibLabProject(bytes);
  if (!isGibLabProjectXml(xml)) return null;
  return readGibLabProject(xml);
}

export function gibLabExtras(
  summary: GibLabProjectSummary,
  previous: CuttingExtras | null,
): CuttingExtras {
  const hdfSheets = summary.sheets
    .filter(isHdfSheet)
    .reduce((sum, sheet) => sum + sheet.sheets, 0);
  return {
    ...(previous ?? {}),
    drilling: { ...summary.drilling },
    curveMeters: summary.millMeters,
    bevelMeters: previous?.bevelMeters ?? 0,
    grooveMeters: summary.grooveMeters,
    hdfSheets,
    source: "manager",
  };
}

// Переносит готовый заказ GibLab в заявку: строки листов и кромки, итоги
// листов ЛДСП и метров кромки. Присадку возвращает — сумму пересчитывает
// вызывающий (repriceCuttingRequest).
export async function applyGibLabProjectToRequest(
  requestId: string,
  summary: GibLabProjectSummary,
  expected?: { digest: string; lineIds: string },
) {
  const existing = await getRequestMaterialLines(requestId);
  const matches = previewGibLabMaterials(
    summary,
    existing,
    await getGibLabMatchCatalog(),
  );
  if (matches.some((m) => m.conflict))
    throw new Error(
      "В проекте GibLab есть спорные материалы. Сверьте артикулы и размеры.",
    );
  const lines = matches.map((m) => m.line);
  const sheetLines = lines.filter((line) => line.kind === "SHEET");
  if (sheetLines.length === 0) {
    throw new Error("В проекте GibLab нет карт раскроя с листами.");
  }
  const totals = summarizeMaterialLines(lines);
  await ensureRequestMaterialLinesTable();
  await getDb().$transaction(
    async (tx) => {
      const request = await tx.request.findFirst({
        where: {
          id: requestId,
          type: "CUTTING_SERVICE",
          status: { notIn: ["COMPLETED", "CANCELED"] },
          NOT: { snapshot: { is: { supersededByRequestId: { not: null } } } },
        },
        select: { cuttingStage: true },
      });
      if (!request)
        throw new Error(
          "В проекте GibLab нельзя менять закрытую или заменённую заявку.",
        );
      const current = await tx.requestMaterialLine.findMany({
        where: { requestId },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: { id: true },
      });
      const ids = JSON.stringify(current.map((l) => l.id));
      if (
        ids !== JSON.stringify(existing.map((l) => l.id)) ||
        (expected && ids !== expected.lineIds)
      )
        throw new Error(
          "В проекте GibLab изменились строки заявки. Обновите страницу.",
        );
      if (expected) {
        const draft = await tx.gibLabPreview.findFirst({
          where: {
            requestId,
            digest: expected.digest,
            order: { status: { in: ["exists", "written"] } },
          },
        });
        if (
          !draft ||
          (request.cuttingStage && request.cuttingStage !== "ACCEPTED")
        )
          throw new Error(
            "В проекте GibLab изменилась карта или работа уже началась.",
          );
      }
      await applyRequestCuttingDetails(tx, {
        id: requestId,
        material: totals.material ?? sheetLines[0].name,
        cuttingSheetCount: totals.sheetCount,
        cuttingEdgeMeters: totals.edgeMeters ?? 0,
        edgeOption: totals.edgeOption ?? null,
      });
      await tx.requestMaterialLine.deleteMany({ where: { requestId } });
      await tx.requestMaterialLine.createMany({
        data: lines.map((line, sortOrder) => ({
          ...line,
          id: randomUUID(),
          requestId,
          sortOrder,
        })),
      });
    },
    { isolationLevel: "Serializable" },
  );
  return gibLabExtras(summary, await readCuttingExtras(getDb(), requestId));
}
