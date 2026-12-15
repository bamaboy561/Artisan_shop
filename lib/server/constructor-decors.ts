import "server-only";

import { CategoryKind, ProductStatus } from "@/generated/prisma";
import { getDb, hasDatabaseUrl } from "@/lib/db";
import { presetPricePerSqM } from "@/lib/calculator-preset-price";
import { getCalculatorBundle } from "@/lib/server/calculator-config";

// Плита для конструктора мебели: декор из каталога с фото и толщиной.
// id — тот же, что у плиты в калькуляторе распила (slug товара), чтобы
// калькулятор сразу подставил её.
export type ConstructorDecor = {
  id: string;
  label: string;
  name: string;
  brand: string;
  category: string;
  thickness: number;
  imageUrl: string | null;
  // Все фото товара: для 3D ищем среди них образец декора, а не интерьер.
  imageUrls: string[];
  slug: string | null;
  // Для примерной цены в конструкторе: цена плиты за м² и размер листа.
  pricePerSqM: number;
  sheetWidth: number;
  sheetHeight: number;
};

async function loadImages(slugs: string[]) {
  const images = new Map<
    string,
    { url: string | null; urls: string[]; category: string }
  >();
  if (!hasDatabaseUrl() || slugs.length === 0) return images;

  try {
    const rows = await getDb().product.findMany({
      where: {
        slug: { in: slugs },
        status: ProductStatus.ACTIVE,
        category: { kind: CategoryKind.PLATE },
      },
      select: {
        slug: true,
        category: { select: { name: true } },
        brand: { select: { name: true } },
        images: {
          orderBy: { sortOrder: "asc" },
          take: 4,
          select: { url: true },
        },
      },
    });
    for (const row of rows) {
      images.set(row.slug, {
        url: row.images[0]?.url ?? null,
        urls: row.images.map((image) => image.url),
        category: row.category.name,
      });
    }
  } catch (error) {
    console.error("[constructor-decors] images", error);
  }
  return images;
}

export async function getConstructorDecors(): Promise<ConstructorDecor[]> {
  const bundle = await getCalculatorBundle();
  const thicknessById = new Map(
    bundle.materials.map((material) => [material.id, material.thicknessMm]),
  );
  const priceById = new Map(
    bundle.materials.map((material) => [material.id, material.pricePerSqM]),
  );
  const sheetById = new Map(bundle.sheets.map((sheet) => [sheet.id, sheet]));
  const catalog = bundle.presets.filter(
    (preset) => !preset.id.startsWith("manual:"),
  );
  const images = await loadImages(catalog.map((preset) => preset.id));
  const seen = new Set<string>();

  // Без каталога (нет базы) показываем обычные материалы калькулятора.
  const source = catalog.length > 0 ? catalog : bundle.presets;

  return source.flatMap((preset) => {
    const thickness = thicknessById.get(preset.materialId) ?? null;
    // Корпус и фасады — из плиты от 10 мм; ХДФ и тонкие плиты не подходят.
    if (!thickness || thickness < 10) return [];
    const key = JSON.stringify([preset.label, thickness, preset.sheetPresetId]);
    if (seen.has(key)) return [];
    seen.add(key);
    const isCatalog = !preset.id.startsWith("manual:");
    const extra = images.get(preset.id);
    return [
      {
        id: preset.id,
        label: preset.label,
        name: preset.materialName,
        brand: preset.brand,
        category: extra?.category ?? "",
        thickness,
        imageUrl: extra?.url ?? null,
        imageUrls: extra?.urls ?? [],
        slug: isCatalog ? preset.id : null,
        // Цена листа из карточки товара, иначе общая цена материала.
        pricePerSqM: presetPricePerSqM(
          preset.sheetPrice,
          sheetById.get(preset.sheetPresetId),
          priceById.get(preset.materialId) ?? 0,
        ),
        sheetWidth: sheetById.get(preset.sheetPresetId)?.width ?? 2800,
        sheetHeight: sheetById.get(preset.sheetPresetId)?.height ?? 2070,
      },
    ];
  });
}

// Товар фурнитуры для подбора к списку конструктора.
export type ConstructorFittingProduct = {
  sku?: string | null;
  slug: string;
  name: string;
  // Название категории: по нему тоже ищем («Петли» у товара «Hettich Sensys»).
  category: string;
  // Бренд из карточки товара: по нему клиент выбирает фурнитуру
  // (Hettich, Italiana Ferramenta…).
  brand: string | null;
  price: number | null;
  imageUrl: string | null;
};

export async function getConstructorFittingProducts(): Promise<
  ConstructorFittingProduct[]
> {
  if (!hasDatabaseUrl()) return [];
  try {
    const rows = await getDb().product.findMany({
      where: {
        status: ProductStatus.ACTIVE,
        category: { kind: CategoryKind.FITTINGS },
      },
      orderBy: [{ isFeatured: "desc" }, { name: "asc" }],
      take: 1500,
      select: {
        slug: true,
        sku: true,
        name: true,
        price: true,
        category: { select: { name: true } },
        brand: { select: { name: true } },
        images: {
          orderBy: { sortOrder: "asc" },
          take: 1,
          select: { url: true },
        },
      },
    });
    return rows.map((row) => ({
      slug: row.slug,
      sku: row.sku,
      name: row.name,
      category: row.category.name,
      brand: row.brand?.name.trim() || null,
      price: row.price,
      imageUrl: row.images[0]?.url ?? null,
    }));
  } catch (error) {
    console.error("[constructor-decors] fittings", error);
    return [];
  }
}
