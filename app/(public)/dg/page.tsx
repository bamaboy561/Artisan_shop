import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { loadBazisViewProject, PartPageView } from "@/features/bazis/part-page";
import { createBazisPartToken } from "@/lib/server/bazis-part-link";
import { parseGibLabPartPosition } from "@/features/production/giblab-orders";
import { resolveBazisProjectCode } from "@/lib/server/bazis-project-code";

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
type Found = { requestId: string; fileId: string; panelIndex: number };

async function loadProject(
  codeText: string,
  position: string,
): Promise<Found | "expired" | null> {
  if (!codeText || !position || codeText.length > 300) {
    return null;
  }

  const ref = await resolveBazisProjectCode(codeText);

  if (ref === "expired") {
    return "expired";
  }

  if (!ref) {
    return null;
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

  return project && panelIndex >= 0
    ? { requestId: ref.requestId, fileId, panelIndex }
    : null;
}

export default async function GibLabPartPage({
  searchParams,
}: GibLabPartPageProps) {
  const query = await searchParams;
  let found: Found | "expired" | null = null;

  try {
    found = await loadProject(
      first(query.c).trim(),
      (first(query.p) || first(query["amp;p"])).trim(),
    );
  } catch (error) {
    console.error("[bazis:giblab-part-page]", error);
  }

  if (found && found !== "expired") {
    redirect(`/sborka/${createBazisPartToken(found)}`);
  }

  return <PartPageView found={found} />;
}
