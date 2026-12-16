import crypto from "node:crypto";

import type { Metadata } from "next";

import {
  AssemblyNotice,
  AssemblyView,
} from "@/features/bazis/assembly/assembly-view";
import { loadBazisViewProject } from "@/features/bazis/part-page";
import type { BazisViewProject } from "@/features/bazis/project-view";
import { verifyBazisPartToken } from "@/lib/server/bazis-part-link";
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
  searchParams: Promise<{ all?: string; find?: string }>;
};

type Loaded =
  | {
      project: BazisViewProject;
      panelIndex: number;
      // Ключ отметок «поставил» в браузере: один на файл проекта, без
      // номера заявки в открытом виде.
      storageKey: string;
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

  const project = await loadBazisViewProject(ref.requestId, ref.fileId);

  if (!project?.panels[ref.panelIndex]) {
    return null;
  }

  return {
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
  const wholeOrder = query.all === "1";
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
      initialPanel={wholeOrder ? null : found.panelIndex}
      storageKey={found.storageKey}
      whatsapp={companyContacts.whatsapp}
      findHint={wholeOrder && query.find === "1"}
    />
  );
}
