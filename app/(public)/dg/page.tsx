import type { Metadata } from "next";
import { redirect } from "next/navigation";

import {
  loadOrderBazisProjects,
  PartChoiceView,
  PartPageView,
  type PartChoice,
} from "@/features/bazis/part-page";
import { findPartsByLabelPosition } from "@/features/bazis/part-search";
import { createBazisPartToken } from "@/lib/server/bazis-part-link";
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
// открываем весь заказ, сборщик найдёт деталь поиском по всем файлам.
type Found = {
  requestId: string;
  fileId: string;
  panelIndex: number;
  whole?: boolean;
};

// Позиция без номера файла нашлась в нескольких файлах заказа.
type Choice = { position: string; choices: PartChoice[] };

const numberFormatter = new Intl.NumberFormat("ru-RU", {
  maximumFractionDigits: 1,
});
const sizeText = (panel: {
  length: number;
  width: number;
  thickness: number;
}) =>
  `${[panel.length, panel.width, panel.thickness]
    .map((value) => numberFormatter.format(value))
    .join(" × ")} мм`;

async function loadProject(
  codeText: string,
  position: string,
): Promise<Found | Choice | "expired" | "no-bazis" | null> {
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

  // Ищем во всех файлах Базиса заявки, а не только в том, к которому
  // привязан код: на старых этикетках нет номера файла, и нужная деталь
  // может быть во втором файле.
  const files = await loadOrderBazisProjects(ref.requestId, ref.fileIds);
  const readable = files.filter((file) => file.project);

  if (readable.length === 0) {
    return null;
  }

  const hits = findPartsByLabelPosition(
    files.map((file) => ({ panels: file.project?.panels ?? [] })),
    position,
  );

  if (hits.length === 1) {
    return {
      requestId: ref.requestId,
      fileId: files[hits[0].fileIndex].id,
      panelIndex: hits[0].panelIndex,
    };
  }

  if (hits.length > 1) {
    return {
      position,
      choices: hits.map(({ fileIndex, panelIndex }) => {
        const file = files[fileIndex];
        const panel = file.project!.panels[panelIndex];
        const token = createBazisPartToken({
          requestId: ref.requestId,
          fileId: file.id,
          panelIndex,
        });

        return {
          href: `/sborka/${token}`,
          fileLabel: `Файл ${fileIndex + 1}${
            file.fileName ? ` · ${file.fileName.replace(/\.b3d$/i, "")}` : ""
          }`,
          name: panel.name || `Деталь ${panel.position}`,
          size: sizeText(panel),
        };
      }),
    };
  }

  const fallback =
    files.find((file) => file.id === ref.fileId && file.project) ?? readable[0];

  return {
    requestId: ref.requestId,
    fileId: fallback.id,
    panelIndex: 0,
    whole: true,
  };
}

export default async function GibLabPartPage({
  searchParams,
}: GibLabPartPageProps) {
  const query = await searchParams;
  let found: Found | Choice | "expired" | "no-bazis" | null = null;

  try {
    found = await loadProject(
      first(query.c).trim(),
      (first(query.p) || first(query["amp;p"])).trim(),
    );
  } catch (error) {
    console.error("[bazis:giblab-part-page]", error);
  }

  if (found && typeof found === "object" && "choices" in found) {
    return <PartChoiceView position={found.position} choices={found.choices} />;
  }

  if (found && found !== "expired" && found !== "no-bazis") {
    const token = createBazisPartToken(found);
    redirect(`/sborka/${token}${found.whole ? "?all=1&find=1" : ""}`);
  }

  return <PartPageView found={found} />;
}
