import "server-only";

import { CategoryKind, ProductStatus } from "@/generated/prisma";
import type { BazisViewProject } from "@/features/bazis/project-view";
import { matchMaterialToPreset } from "@/features/services/bazis-material-match";
import { getDb, hasDatabaseUrl } from "@/lib/db";
import { getCalculatorBundle } from "@/lib/server/calculator-config";

// Фото декора из каталога для каждого материала проекта Базиса: по нему
// «Фото как в рендере» рисует настоящую плиту, а не цвет по названию.
// Берём только уверенное совпадение (код декора или название), иначе null.
export async function findDecorImages(
  project: BazisViewProject,
): Promise<Array<string | null>> {
  const none = project.materials.map(() => null);

  try {
    const bundle = await getCalculatorBundle();
    const thicknessById = new Map(
      bundle.materials.map((material) => [material.id, material.thicknessMm]),
    );
    const presets = bundle.presets
      .filter((preset) => !preset.id.startsWith("manual:"))
      .map((preset) => ({
        ...preset,
        thicknessMm: thicknessById.get(preset.materialId) ?? null,
      }));

    if (presets.length === 0 || !hasDatabaseUrl()) return none;

    const thicknessOf = (index: number) =>
      project.panels.find((panel) => panel.material === index)?.thickness ?? 0;
    const slugs = project.materials.map((name, index) => {
      if (!name) return null;
      const match = matchMaterialToPreset(name, thicknessOf(index), presets);
      return match.presetId &&
        (match.confidence === "code" || match.confidence === "name")
        ? match.presetId
        : null;
    });
    const wanted = [...new Set(slugs.filter((slug): slug is string => !!slug))];

    if (wanted.length === 0) return none;

    const rows = await getDb().product.findMany({
      where: {
        slug: { in: wanted },
        status: ProductStatus.ACTIVE,
        category: { kind: CategoryKind.PLATE },
      },
      select: {
        slug: true,
        images: { orderBy: { sortOrder: "asc" }, take: 1, select: { url: true } },
      },
    });
    const urls = new Map(rows.map((row) => [row.slug, row.images[0]?.url ?? null]));

    return slugs.map((slug) => (slug ? (urls.get(slug) ?? null) : null));
  } catch (error) {
    console.error("[bazis] фото декоров", error);
    return none;
  }
}

export async function withDecorImages(
  project: BazisViewProject,
): Promise<BazisViewProject> {
  const images = await findDecorImages(project);

  return images.some(Boolean) ? { ...project, materialImages: images } : project;
}
