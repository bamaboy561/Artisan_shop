import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { loadBazisViewProject, PartPageView } from "@/features/bazis/part-page";
import { createBazisPartToken } from "@/lib/server/bazis-part-link";
import { parseGibLabPartPosition } from "@/features/production/giblab-orders";
import {
  resolveBazisProjectByOrder,
  resolveBazisProjectCode,
} from "@/lib/server/bazis-project-code";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Деталь проекта | Artisan",
  robots: { index: false, follow: false },
};

// Страница детали по QR-коду с этикетки GibLab:
//   /dg?c=<название проекта GibLab с кодом сайта>&p=<номер позиции детали>
// Номер позиции в GibLab тот же, что в проекте Базиса. Если в заявке
// несколько файлов Базиса, впереди номер файла: «2-5» — файл 2, поз. 5.
type GibLabPartPageProps = {
  searchParams: Promise<{
    c?: string | string[];
    p?: string | string[];
    // Если шаблон GibLab не раскодировал «&amp;», позиция приходит так.
    "amp;p"?: string | string[];
  }>;
};

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value) ?? "";

// Найденная деталь открывается на странице сборки (/sborka/<код детали>).
// whole — позиции на этикетке нет или такой детали в проекте нет:
// открываем весь заказ, сборщик найдёт деталь в списке.
type Found = {
  requestId: string;
  fileId: string;
  panelIndex: number;
  whole?: boolean;
};

async function loadProject(
  codeText: string,
  position: string,
): Promise<Found | "expired" | "no-bazis" | null> {
  if (!codeText || codeText.length > 300) {
    return null;
  }

  // Код сайта в названии проекта, а без него — номер заявки и телефон
  // клиента: «R-2381 Ivan 0770921970».
  const ref =
    (await resolveBazisProjectCode(codeText)) ??
    (await resolveBazisProjectByOrder(codeText));

  if (ref === "expired" || ref === "no-bazis") {
    return ref;
  }

  if (!ref) {
    return null;
  }

  if (!position) {
    return {
      requestId: ref.requestId,
      fileId: ref.fileId,
      panelIndex: 0,
      whole: true,
    };
  }

  const target = parseGibLabPartPosition(position, ref.fileIds.length);
  const fileId = ref.fileIds[target.fileIndex] ?? ref.fileId;
  const project = await loadBazisViewProject(ref.requestId, fileId);
  // «007» и «7» считаем одной позицией.
  const normalize = (value: string) => value.trim().replace(/^0+(?=\d)/, "");
  const wanted = normalize(target.position);
  const panelIndex =
    project?.panels.findIndex(
      (panel) => normalize(panel.position) === wanted,
    ) ?? -1;

  if (!project) {
    return null;
  }

  return panelIndex >= 0
    ? { requestId: ref.requestId, fileId, panelIndex }
    : { requestId: ref.requestId, fileId, panelIndex: 0, whole: true };
}

export default async function GibLabPartPage({
  searchParams,
}: GibLabPartPageProps) {
  const query = await searchParams;
  let found: Found | "expired" | "no-bazis" | null = null;

  try {
    found = await loadProject(
      first(query.c).trim(),
      (first(query.p) || first(query["amp;p"])).trim(),
    );
  } catch (error) {
    console.error("[bazis:giblab-part-page]", error);
  }

  if (found && found !== "expired" && found !== "no-bazis") {
    const token = createBazisPartToken(found);
    redirect(`/sborka/${token}${found.whole ? "?all=1&find=1" : ""}`);
  }

  return <PartPageView found={found} />;
}
