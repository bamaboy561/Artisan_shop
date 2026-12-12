import type { Metadata } from "next";

import {
  ConstructorTabs,
  type OpenedProject,
} from "@/features/constructor/constructor-tabs";
import { parseProjectPayload } from "@/features/constructor/project-data";
import { getOptionalSession } from "@/lib/auth/dal";
import { hasDatabaseUrl } from "@/lib/db";
import { getConstructorProject } from "@/lib/server/constructor-projects";
import { getConstructorOffersEnabled } from "@/lib/server/constructor-offer-settings";
import {
  getConstructorDecors,
  getConstructorFittingProducts,
} from "@/lib/server/constructor-decors";
import { createSeoMetadata } from "@/lib/seo";

export const metadata: Metadata = createSeoMetadata({
  title: "Конструктор мебели онлайн: кухня, шкаф и шкаф-купе в 3D",
  description:
    "Соберите кухню, шкаф или шкаф-купе на сайте Artisan: размеры, наполнение, декор ЛДСП из каталога, 3D-макет, примерная цена и детали с кромкой и присадкой сразу в распил в Бишкеке.",
  path: "/konstruktor",
});

// Свой проект из «Моих проектов» по ?project=…: чужой или удалённый не
// открываем, конструктор начинается с начала.
async function openProject(
  userId: string | undefined,
  id: string | undefined,
): Promise<OpenedProject | null> {
  if (!userId || !id || id.length > 40 || !hasDatabaseUrl()) return null;
  const project = await getConstructorProject(userId, id).catch(() => null);
  const data = project ? parseProjectPayload(project.data) : null;
  return project && data ? { id: project.id, name: project.name, data } : null;
}

export default async function ConstructorPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string | string[]; save?: string }>;
}) {
  const params = await searchParams;
  const projectId =
    typeof params.project === "string" ? params.project : undefined;
  const [decors, fittingProducts, session, offersEnabled] = await Promise.all([
    getConstructorDecors(),
    getConstructorFittingProducts(),
    getOptionalSession().catch(() => null),
    getConstructorOffersEnabled(),
  ]);
  const project = await openProject(session?.userId, projectId);

  return (
    <div className="bg-[var(--surface)]">
      <section className="mx-auto max-w-[1440px] px-4 pt-5 pb-8 sm:px-8 sm:pt-8 lg:px-10">
        <ConstructorTabs
          decors={decors}
          fittingProducts={fittingProducts}
          project={project}
          signedIn={Boolean(session?.userId)}
          savePending={params.save === "1"}
          offersEnabled={offersEnabled}
          title={
            <h1 className="text-[24px] leading-tight font-semibold tracking-[-0.02em] text-[var(--foreground)] sm:text-[30px]">
              Конструктор мебели
            </h1>
          }
        />
      </section>
    </div>
  );
}
