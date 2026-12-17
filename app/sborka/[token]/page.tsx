import crypto from "node:crypto";

import type { Metadata } from "next";

import {
  type AssemblyOrderFile,
  AssemblyNotice,
  AssemblyView,
} from "@/features/bazis/assembly/assembly-view";
import { loadOrderBazisProjects } from "@/features/bazis/part-page";
import type { BazisViewProject } from "@/features/bazis/project-view";
import {
  createBazisPartToken,
  verifyBazisPartToken,
} from "@/lib/server/bazis-part-link";
import { withDecorImages } from "@/lib/server/bazis-decor-images";
import { companyContacts } from "@/lib/site-config";

export const dynamic = "force-dynamic";

// Служебная страница для сборщиков: в поиске ей делать нечего.
export const metadata: Metadata = {
  title: "Сборка заказа | Artisan",
  robots: { index: false, follow: false },
};

type AssemblyPageProps = {
  params: Promise<{ token: string }>;
  // ?all=1 — ссылка на весь заказ (из кабинета или админки): деталь не
  // выбрана, видно всё изделие.
  // ?find=1 — пришли с этикетки без номера детали: подсказка найти её.
  // ?part=N — деталь N этого файла (ссылка из поиска по другим файлам
  // заказа: код файла один, номер детали рядом).
  searchParams: Promise<{ all?: string; find?: string; part?: string }>;
};

type Loaded =
  | {
      project: BazisViewProject;
      panelIndex: number;
      // Ключ отметок «поставил» в браузере: один на файл проекта, без
      // номера заявки в открытом виде.
      storageKey: string;
      // Все файлы Базиса заказа, если их больше одного: поиск детали идёт
      // по всем, и можно перейти в другой файл.
      orderFiles?: AssemblyOrderFile[];
    }
  | "expired"
  | null;

async function load(token: string): Promise<Loaded> {
  const ref = verifyBazisPartToken(decodeURIComponent(token));

  if (ref === "expired") {
    return "expired";
  }

  if (!ref) {
    return null;
  }

  const files = await loadOrderBazisProjects(ref.requestId);
  const project = files.find((file) => file.id === ref.fileId)?.project;

  if (!project?.panels[ref.panelIndex]) {
    return null;
  }

  const readable = files.filter((file) => file.project);
  const orderFiles =
    readable.length > 1
      ? readable.map((file, index): AssemblyOrderFile => {
          const token = createBazisPartToken({
            requestId: ref.requestId,
            fileId: file.id,
            panelIndex: 0,
            // Срок как у открытой ссылки: переход в другой файл его не
            // продлевает.
            expiresDay: ref.expiresDay,
          });

          return {
            label: `Файл ${index + 1}`,
            name: file.fileName.replace(/\.b3d$/i, ""),
            href: `/sborka/${token}`,
            current: file.id === ref.fileId,
            parts: (file.project?.panels ?? []).map((panel) => ({
              material: file.project?.materials[panel.material] ?? "",
              edgedLengthSides: panel.edgedLengthSides,
              edgedWidthSides: panel.edgedWidthSides,
              name: panel.name,
              position: panel.position,
              length: panel.length,
              width: panel.width,
              thickness: panel.thickness,
            })),
          };
        })
      : undefined;

  return {
    orderFiles,
    project: await withDecorImages(project),
    panelIndex: ref.panelIndex,
    storageKey: crypto
      .createHash("sha256")
      .update(`${ref.requestId}|${ref.fileId}`)
      .digest("base64url")
      .slice(0, 16),
  };
}

// Страница сборки по QR-коду с этикетки детали: всё изделие в 3D, карточка
// отсканированной детали, детали по блокам с отметками и фурнитура.
export default async function AssemblyPage({
  params,
  searchParams,
}: AssemblyPageProps) {
  const { token } = await params;
  const query = await searchParams;
  const part = Number(query.part);
  const wholeOrder = query.all === "1" && query.part === undefined;
  let found: Loaded = null;

  try {
    found = await load(token);
  } catch (error) {
    console.error("[bazis:assembly-page]", error);
  }

  if (found === "expired") {
    return (
      <AssemblyNotice
        title="Срок действия кода истёк"
        text="Код на этикетке работает месяц. Попросите менеджера выдать новый код проекта и напечатать этикетки заново."
      />
    );
  }

  if (!found) {
    return (
      <AssemblyNotice
        title="Заказ не найден"
        text="Код на этикетке не читается или проект уже удалён. Обратитесь к менеджеру."
      />
    );
  }

  return (
    <AssemblyView
      project={found.project}
      initialPanel={
        wholeOrder
          ? null
          : Number.isInteger(part) && found.project.panels[part]
            ? part
            : found.panelIndex
      }
      orderFiles={found.orderFiles}
      storageKey={found.storageKey}
      whatsapp={companyContacts.whatsapp}
      findHint={wholeOrder && query.find === "1"}
    />
  );
}
