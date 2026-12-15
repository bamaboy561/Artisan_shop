import { ProductStatus } from "@/generated/prisma";
import type {
  Brand as PrismaBrand,
  Category as PrismaCategory,
  Product as PrismaProduct,
  ProductAttribute,
  ProductBundleItem as PrismaProductBundleItem,
  ProductImage,
} from "@/generated/prisma";
import { getDb, hasDatabaseUrl } from "@/lib/db";
import { ensureBrandLogoColumn } from "@/lib/server/brand-schema";
import { ensureProductBundleItemsTable } from "@/lib/server/product-bundle-schema";
import { getEffectiveProductPrice } from "@/features/catalog/bundle-pricing";
import {
  getProductBundleInfo,
  isBundleAttributeName,
} from "@/features/catalog/bundles";
import {
  getBrandAliasSlugs,
  normalizeBrandSlug,
} from "@/features/catalog/data";
import type {
  Brand,
  CalculatorMaterialId,
  CalculatorProductContext,
  CalculatorSheetPresetId,
  CatalogCategory,
  FeaturedProduct,
  ProductBundleItem,
  PublicProductSearchItem,
} from "@/features/catalog/types";
import {
  getProductPromotionPrice,
  getPromotionCompareAtPrice,
  PROMOTION_PRICE_SELECT,
  type PromotionPricingRelation,
} from "@/lib/server/product-promotion-pricing";

type PrismaProductWithRelations = PrismaProduct & {
  category: Pick<PrismaCategory, "slug" | "name"> & {
    promotions: PromotionPricingRelation[];
  };
  brand: Pick<PrismaBrand, "slug" | "name"> | null;
  images: Pick<ProductImage, "url" | "alt" | "sortOrder">[];
  attributes: Pick<ProductAttribute, "name" | "value" | "sortOrder">[];
  promotions: PromotionPricingRelation[];
  bundleItems: Array<
    Pick<PrismaProductBundleItem, "quantity" | "sortOrder"> & {
      componentProduct: Pick<
        PrismaProduct,
        "slug" | "name" | "sku" | "price"
      > & {
        brand: Pick<PrismaBrand, "name"> | null;
        images: Pick<ProductImage, "url" | "alt" | "sortOrder">[];
      };
    }
  >;
};

const PRODUCT_INCLUDE = {
  category: {
    select: {
      slug: true,
      name: true,
      promotions: {
        select: {
          promotion: { select: PROMOTION_PRICE_SELECT },
        },
      },
    },
  },
  brand: { select: { slug: true, name: true } },
  images: {
    orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }],
    select: { url: true, alt: true, sortOrder: true },
  },
  attributes: {
    orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }],
    select: { name: true, value: true, sortOrder: true },
  },
  promotions: {
    select: {
      promotion: { select: PROMOTION_PRICE_SELECT },
    },
  },
  bundleItems: {
    orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }],
    select: {
      quantity: true,
      sortOrder: true,
      componentProduct: {
        select: {
          slug: true,
          name: true,
          sku: true,
          price: true,
          brand: { select: { name: true } },
          images: {
            orderBy: [
              { sortOrder: "asc" as const },
              { createdAt: "asc" as const },
            ],
            take: 1,
            select: { url: true, alt: true, sortOrder: true },
          },
        },
      },
    },
  },
};

const CALCULATOR_MATERIAL_IDS: readonly CalculatorMaterialId[] = [
  "ldsp-10",
  "ldsp-16",
  "ldsp-18",
  "ldsp-22",
  "ldsp-25",
  "mdf-6",
  "mdf-8",
  "mdf-10",
  "mdf-16",
  "mdf-18",
  "mdf-22",
  "mdf-25",
  "mdf-agt-18",
  "mdf-agt-22",
  "countertop-26",
  "countertop-28",
  "countertop-38",
  "countertop-40",
  "hpl-3",
  "hpl-4",
  "hpl-6",
  "hpl-8",
  "hpl-10",
  "hpl-12",
];

const CALCULATOR_SHEET_PRESET_IDS: readonly CalculatorSheetPresetId[] = [
  "2440x1220",
  "2500x1250",
  "2800x2070",
  "2750x1830",
  "2800x1220",
  "3050x1220",
  "3660x1830",
  "4100x600",
  "4100x1200",
  "4200x600",
  "4200x1200",
  "3050x1300",
  "3050x1320",
  "3660x1320",
  "4200x1320",
];

function isCalculatorMaterialId(value: string): value is CalculatorMaterialId {
  return CALCULATOR_MATERIAL_IDS.includes(value as CalculatorMaterialId);
}

function isCalculatorSheetPresetId(
  value: string,
): value is CalculatorSheetPresetId {
  return CALCULATOR_SHEET_PRESET_IDS.includes(value as CalculatorSheetPresetId);
}

function inferThicknessMm(product: PrismaProductWithRelations) {
  if (product.thicknessMm) {
    return product.thicknessMm;
  }

  const text = [product.name, product.format].filter(Boolean).join(" ");
  const matches = [...text.matchAll(/(\d{1,2})(?:[.,]\d+)?\s*(?:мм|mm)\b/giu)]
    .map((match) => Number(match[1]))
    .filter((value) => value >= 3 && value <= 60);

  return matches.at(-1) ?? null;
}

function materialIdWithThickness(
  prefix: string,
  thicknessMm: number | null,
  fallback: CalculatorMaterialId,
) {
  if (!thicknessMm) return fallback;

  return `${prefix}-${thicknessMm}`;
}

function inferSheetIdFromFormat(format: string | null | undefined) {
  const match = (format ?? "").match(/(\d{3,4})\s*(?:x|х|×|\*)\s*(\d{3,4})/iu);

  if (!match) {
    return undefined;
  }

  return `${match[1]}x${match[2]}`;
}

function applyManualThicknessToMaterialId(
  materialId: CalculatorMaterialId,
  thicknessMm: number | null,
) {
  if (materialId.startsWith("mdf-agt-")) {
    const storedThickness = Number.parseInt(
      materialId.replace("mdf-agt-", ""),
      10,
    );
    const nextThickness = thicknessMm ?? storedThickness;

    return `mdf-${nextThickness}` as CalculatorMaterialId;
  }

  if (!thicknessMm) return materialId;

  if (materialId.startsWith("hpl-")) {
    return `hpl-${thicknessMm}`;
  }

  if (materialId.startsWith("countertop-")) {
    return `countertop-${thicknessMm}`;
  }

  return materialId;
}

function getProductFormatLabel(product: PrismaProductWithRelations) {
  const format = product.format?.trim() ?? "";

  if (!product.thicknessMm) {
    return format;
  }

  const thicknessLabel = `${product.thicknessMm} мм`;
  const hasThickness = new RegExp(
    `\\b${product.thicknessMm}\\s*(?:мм|mm)\\b`,
    "iu",
  ).test(format);

  if (!format) {
    return thicknessLabel;
  }

  return hasThickness ? format : `${format}, ${thicknessLabel}`;
}

function inferCalculatorMaterialId(
  product: PrismaProductWithRelations,
): CalculatorMaterialId | undefined {
  if (
    product.calculatorMaterialId &&
    isCalculatorMaterialId(product.calculatorMaterialId)
  ) {
    return applyManualThicknessToMaterialId(
      product.calculatorMaterialId,
      inferThicknessMm(product),
    );
  }

  const searchText = buildSearchText([
    product.name,
    product.brand?.slug,
    product.brand?.name,
    product.category.slug,
    product.category.name,
    product.format,
  ]);
  const thicknessMm = inferThicknessMm(product);

  if (
    searchText.includes("agt") ||
    searchText.includes("trendy") ||
    searchText.includes("supramat")
  ) {
    return materialIdWithThickness("mdf", thicknessMm, "mdf-18");
  }

  if (searchText.includes("hpl")) {
    return materialIdWithThickness("hpl", thicknessMm, "hpl-12");
  }

  if (searchText.includes("столеш")) {
    return materialIdWithThickness("countertop", thicknessMm, "countertop-38");
  }

  if (searchText.includes("мдф") || searchText.includes("mdf")) {
    return materialIdWithThickness("mdf", thicknessMm, "mdf-18");
  }

  if (
    searchText.includes("лдсп") ||
    searchText.includes("ldsp") ||
    searchText.includes("extravert")
  ) {
    return materialIdWithThickness("ldsp", thicknessMm, "ldsp-16");
  }

  return undefined;
}

function inferCalculatorSheetPresetId(
  product: PrismaProductWithRelations,
  materialId?: CalculatorMaterialId,
): CalculatorSheetPresetId | undefined {
  if (
    product.calculatorSheetPresetId &&
    isCalculatorSheetPresetId(product.calculatorSheetPresetId)
  ) {
    return product.calculatorSheetPresetId;
  }

  const formatSheetId = inferSheetIdFromFormat(product.format);
  if (formatSheetId) {
    return formatSheetId;
  }

  switch (materialId) {
    case "countertop-26":
    case "countertop-28":
    case "countertop-38":
    case "countertop-40":
      return "4100x600";
    case "hpl-3":
    case "hpl-4":
    case "hpl-6":
    case "hpl-8":
    case "hpl-10":
    case "hpl-12":
      return "3050x1320";
    case "ldsp-10":
    case "ldsp-16":
    case "ldsp-18":
    case "ldsp-22":
    case "ldsp-25":
    case "mdf-6":
    case "mdf-8":
    case "mdf-10":
    case "mdf-16":
    case "mdf-18":
    case "mdf-22":
    case "mdf-25":
      return "2800x2070";
    default:
      return undefined;
  }
}

function buildSearchText(parts: Array<string | null | undefined>) {
  return parts
    .filter((part): part is string => Boolean(part))
    .join(" ")
    .trim()
    .toLocaleLowerCase("ru-RU")
    .replaceAll("ё", "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const DECOR_GROUP_SLUGS: Record<string, string> = {
  однотонные: "odnotonnye",
  дизайн: "dizayn",
  древесные: "drevesnye",
  trendy: "trendy",
  "trendy panel": "trendy",
  supramat: "supramat",
  "supramat panel": "supramat",
};

function getAttributeValue(
  attributes: Pick<ProductAttribute, "name" | "value">[],
  names: string[],
) {
  const normalizedNames = new Set(
    names.map((name) => name.trim().toLocaleLowerCase("ru-RU")),
  );

  return attributes.find((attribute) =>
    normalizedNames.has(attribute.name.trim().toLocaleLowerCase("ru-RU")),
  )?.value;
}

function getDecorGroupSlug(value: string) {
  const normalized = value
    .trim()
    .toLocaleLowerCase("ru-RU")
    .replace(/ё/g, "е")
    .replace(/\s+/g, " ");

  return (
    DECOR_GROUP_SLUGS[normalized] ??
    normalized.replace(/[^a-zа-я0-9]+/giu, "-").replace(/^-+|-+$/g, "")
  );
}

function getProductDecorGroup(product: PrismaProductWithRelations) {
  const attributeValue = getAttributeValue(product.attributes, [
    "Группа декора",
    "Группа",
    "Коллекция",
    "Серия",
    "Подкатегория",
  ]);
  const inferredFromSku =
    product.brand?.slug === "agt"
      ? product.sku.toLocaleLowerCase("ru-RU").includes("supramat")
        ? "Supramat"
        : product.sku.toLocaleLowerCase("ru-RU").includes("trendy")
          ? "Trendy"
          : null
      : null;
  const group = attributeValue ?? inferredFromSku;

  if (!group) {
    return {};
  }

  const normalizedLabel = group.replace(/\s+panel$/i, "").trim();

  return {
    decorGroup: normalizedLabel,
    decorGroupSlug: getDecorGroupSlug(group),
  };
}

function mapCatalogBundleItems(
  product: PrismaProductWithRelations,
): ProductBundleItem[] {
  const linkedItems = product.bundleItems.map((item) => {
    const component = item.componentProduct;
    const brandPrefix = component.brand?.name ? `${component.brand.name} ` : "";
    const unitPrice = component.price ?? undefined;

    return {
      label: `${brandPrefix}${component.name} — ${item.quantity} шт.`,
      productSlug: component.slug,
      productName: component.name,
      productSku: component.sku,
      brand: component.brand?.name ?? undefined,
      image: component.images[0]?.url,
      quantity: item.quantity,
      unitPrice,
      lineTotal:
        typeof unitPrice === "number" ? unitPrice * item.quantity : undefined,
    };
  });
  const legacyInfo = getProductBundleInfo(product.attributes);
  const seen = new Set(linkedItems.map((item) => item.label));
  const legacyItems = legacyInfo.items.filter((item) => {
    if (seen.has(item.label)) {
      return false;
    }

    seen.add(item.label);
    return true;
  });

  return [...linkedItems, ...legacyItems];
}

function mapProduct(product: PrismaProductWithRelations): FeaturedProduct {
  const gallery = product.images.map((image) => image.url);
  const displayFormat = getProductFormatLabel(product);
  const stockQuantity = product.stockQuantity;
  const inStock =
    stockQuantity === null
      ? product.inventoryStatus === "IN_STOCK" ||
        product.inventoryStatus === "LIMITED"
      : stockQuantity > 0;
  const purchaseMode: FeaturedProduct["purchaseMode"] =
    product.orderMode === "CART" ? "cart" : "request";
  const action =
    product.orderMode === "CART"
      ? "В корзину"
      : product.orderMode === "SERVICE"
        ? "Оставить заявку"
        : "Запросить цену";
  const availabilityText =
    stockQuantity !== null
      ? stockQuantity > 0
        ? `В наличии: ${stockQuantity} шт.`
        : "Сейчас нет на складе. Возможна поставка под заказ."
      : product.inventoryStatus === "IN_STOCK"
        ? "В наличии."
        : product.inventoryStatus === "LIMITED"
          ? "Остаток ограничен — уточните партию у менеджера."
          : product.inventoryStatus === "OUT_OF_STOCK"
            ? "Сейчас нет на складе. Возможна поставка под заказ."
            : "Наличие, формат партии и итоговая стоимость уточняются менеджером после запроса.";

  const calculatorMaterialId = inferCalculatorMaterialId(product);
  const sheetPresetId = inferCalculatorSheetPresetId(
    product,
    calculatorMaterialId,
  );
  const decorGroup = getProductDecorGroup(product);
  const bundleInfo = getProductBundleInfo(product.attributes);
  const bundleItems = mapCatalogBundleItems(product);
  const effectivePrice = getEffectiveProductPrice({
    price: product.price,
    bundleItems,
  });
  const promotionPrice = getProductPromotionPrice(
    effectivePrice,
    product.promotions,
    product.category.promotions,
  );
  const compareAtPrice = getPromotionCompareAtPrice(
    product.compareAtPrice,
    promotionPrice,
  );
  const publicAttributes = product.attributes.filter(
    (attribute) => !isBundleAttributeName(attribute.name),
  );

  return {
    slug: product.slug,
    name: product.name,
    brand: product.brand?.name ?? "",
    brandSlug: product.brand?.slug
      ? normalizeBrandSlug(product.brand.slug)
      : "",
    categorySlug: product.category.slug,
    categoryName: product.category.name,
    image: gallery[0] ?? "",
    gallery,
    price: promotionPrice.finalPrice ?? undefined,
    oldPrice: compareAtPrice ?? undefined,
    sku: product.sku,
    inStock,
    stockQuantity: product.stockQuantity,
    format: displayFormat,
    summary: product.summary ?? "",
    description: product.description ?? "",
    seoTitle: product.seoTitle ?? undefined,
    seoDescription: product.seoDescription ?? undefined,
    action,
    purchaseMode,
    availabilityText,
    specifications: [
      product.brand?.name ? { key: "Бренд", value: product.brand.name } : null,
      { key: "Артикул", value: product.sku },
      ...publicAttributes.map((attribute) => ({
        key: attribute.name,
        value: attribute.value,
      })),
    ].filter(Boolean) as FeaturedProduct["specifications"],
    isBundle: bundleInfo.isBundle || bundleItems.length > 0,
    bundleItems,
    isPromotional: promotionPrice.unitDiscountAmount > 0,
    ...decorGroup,
    searchText: buildSearchText([
      product.name,
      product.sku,
      product.brand?.name,
      product.category.name,
      product.summary,
      displayFormat,
      ...bundleItems.map((item) => item.label),
    ]),
    calculatorMaterialId,
    sheetPresetId,
    updatedAt: product.updatedAt,
  };
}

function mapCategory(
  category: PrismaCategory & { _count?: { products: number } },
): CatalogCategory {
  return {
    slug: category.slug,
    name: category.name,
    summary: category.summary ?? "",
    description: category.description ?? undefined,
    indicator: category.indicator ?? "",
    scenario: category.scenario ?? "",
    coverImage: category.coverImage ?? "",
    spotlight: category.spotlight ?? "",
    seoTitle: category.seoTitle ?? undefined,
    seoDescription: category.seoDescription ?? undefined,
    updatedAt: category.updatedAt,
  };
}

function mapBrand(
  brand: PrismaBrand & { _count?: { products: number } },
  categorySlug: string | null,
): Brand {
  return {
    slug: normalizeBrandSlug(brand.slug),
    name: brand.name,
    description: brand.description ?? "",
    country: brand.country ?? "",
    logoUrl: brand.logoUrl ?? undefined,
    homeBannerImages: parseBrandBannerImages(brand.homeBannerImageUrls),
    productCount: brand._count?.products ?? 0,
    highlight: brand.description ?? "",
    categorySlug: categorySlug ?? "",
    updatedAt: brand.updatedAt,
  };
}

function parseBrandBannerImages(value: string | null | undefined) {
  if (!value) {
    return undefined;
  }

  try {
    const parsed = JSON.parse(value) as unknown;

    if (Array.isArray(parsed)) {
      const urls = parsed
        .flatMap((item) => (typeof item === "string" ? [item.trim()] : []))
        .filter(Boolean)
        .slice(0, 4);

      return urls.length > 0 ? urls : undefined;
    }
  } catch {
    const urls = value
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 4);

    return urls.length > 0 ? urls : undefined;
  }

  return undefined;
}

const FALLBACK_PUBLIC_CATEGORIES: CatalogCategory[] = [
  {
    slug: "ldsp",
    name: "ЛДСП",
    summary: "Мебельные панели и декоры для корпусной мебели.",
    indicator: "Мебельные панели",
    scenario: "Запрос цены и распил",
    coverImage:
      "https://extravert.ru/wp-content/uploads/2023/11/kromka_D.301.W04.jpg",
    spotlight: "",
  },
  {
    slug: "mdf-panels",
    name: "МДФ панели",
    summary: "Фасадные и интерьерные МДФ панели.",
    indicator: "AGT / МДФ",
    scenario: "Запрос цены и консультация",
    coverImage:
      "https://www.agtwood.com/medium/Product/Image/daf29e0f-9b7b-46e4-babd-eadb915deb80",
    spotlight: "",
  },
  {
    slug: "furniture-fittings",
    name: "Фурнитура",
    summary: "Петли, направляющие, механизмы и комплектующие.",
    indicator: "Фурнитура",
    scenario: "Покупка или запрос цены",
    coverImage: "https://cheapollo.ru/statics/product/56567/6790b706620a4.jpg",
    spotlight: "",
  },
];

const FALLBACK_PUBLIC_BRANDS: Brand[] = [
  {
    slug: "agt",
    name: "AGT",
    description: "МДФ панели Trendy и Supramat.",
    country: "Турция",
    productCount: 0,
    highlight: "МДФ панели Trendy и Supramat.",
    categorySlug: "mdf-panels",
  },
  {
    slug: "albero",
    name: "Albero",
    description: "Премиальные МДФ панели для фасадов и интерьерных акцентов.",
    country: "",
    productCount: 0,
    highlight: "Премиальный МДФ для выразительных мебельных проектов.",
    categorySlug: "mdf-panels",
    logoUrl: "/brands/albero-logo.png",
  },
  {
    slug: "swiss-krono",
    name: "Swiss Krono",
    description: "ЛДСП панели и декоры для мебели.",
    country: "Швейцария / Польша",
    productCount: 0,
    highlight: "ЛДСП панели и декоры для мебели.",
    categorySlug: "ldsp",
  },
  {
    slug: "extravert",
    name: "Extravert",
    description: "Мебельные панели ЛДСП для интерьерных задач.",
    country: "Россия",
    productCount: 0,
    highlight: "Мебельные панели ЛДСП для интерьерных задач.",
    categorySlug: "ldsp",
  },
  {
    slug: "hettich",
    name: "Hettich",
    description: "Фурнитура для функциональной корпусной мебели.",
    country: "Германия",
    productCount: 0,
    highlight: "Фурнитура для функциональной корпусной мебели.",
    categorySlug: "furniture-fittings",
  },
  {
    slug: "samet",
    name: "Samet",
    description: "Фурнитура для кухонь, шкафов и серийной мебели.",
    country: "Турция",
    productCount: 0,
    highlight: "Фурнитура для кухонь, шкафов и серийной мебели.",
    categorySlug: "furniture-fittings",
  },
  {
    slug: "emaks",
    name: "Emaks",
    description: "Мебельная фурнитура и комплектующие.",
    country: "",
    productCount: 0,
    highlight: "Мебельная фурнитура и комплектующие.",
    categorySlug: "furniture-fittings",
  },
  {
    slug: "slotex",
    name: "Slotex",
    description: "Столешницы, панели и декоративные поверхности.",
    country: "Россия",
    productCount: 0,
    highlight: "Столешницы, панели и декоративные поверхности.",
    categorySlug: "surfaces",
  },
  {
    slug: "nuomi",
    name: "Nuomi",
    description: "Системы хранения и организация пространства.",
    country: "",
    productCount: 0,
    highlight: "Системы хранения и организация пространства.",
    categorySlug: "organization",
  },
  {
    slug: "italiana-ferramenta",
    name: "Italiana Ferramenta",
    description: "Итальянская мебельная фурнитура и крепеж.",
    country: "Италия",
    productCount: 0,
    highlight: "Итальянская мебельная фурнитура и крепеж.",
    categorySlug: "furniture-fittings",
  },
];

const EMPTY_CATALOG_METRICS = {
  productCount: 0,
  brandCount: 0,
  categoryCount: 0,
  furniturePanelCount: 0,
  mdfPanelCount: 0,
};

let publicDbFallbackActive = false;

export function isPublicCatalogFallbackActive() {
  return publicDbFallbackActive || !hasDatabaseUrl();
}

function logPublicDbFallback(scope: string, error: unknown) {
  const message =
    error instanceof Error ? error.message : "Unknown database error";

  console.error(`[public-db-fallback] ${scope}: ${message}`);
}

async function withPublicDbFallback<T>(
  scope: string,
  fallback: T,
  loader: () => Promise<T>,
) {
  if (!hasDatabaseUrl()) return fallback;
  if (publicDbFallbackActive) return fallback;

  try {
    return await loader();
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown database error";

    if (
      message.includes("data transfer quota") ||
      message.includes("exceeded") ||
      message.includes("Raw query failed")
    ) {
      publicDbFallbackActive = true;
    }

    logPublicDbFallback(scope, error);
    return fallback;
  }
}

export async function getPublicProducts(): Promise<FeaturedProduct[]> {
  return withPublicDbFallback("getPublicProducts", [], async () => {
    const db = getDb();
    await ensureProductBundleItemsTable(db);
    const products = await db.product.findMany({
      where: { status: ProductStatus.ACTIVE },
      orderBy: [{ isFeatured: "desc" }, { updatedAt: "desc" }],
      include: PRODUCT_INCLUDE,
    });

    return products.map(mapProduct);
  });
}

export async function getPublicProductsBySlugs(slugs: string[]): Promise<FeaturedProduct[]> {
  if (!slugs.length) return [];
  const db = getDb();
  await ensureProductBundleItemsTable(db);
  const products = await db.product.findMany({
    where: { status: ProductStatus.ACTIVE, slug: { in: slugs } },
    include: PRODUCT_INCLUDE,
  });
  return products.map(mapProduct);
}

export type { PublicProductSearchItem } from "@/features/catalog/types";

export async function searchPublicProducts(
  query: string,
): Promise<PublicProductSearchItem[]> {
  const tokens = query.trim().split(/\s+/).slice(0, 8);
  if (query.trim().length < 2 || !tokens.length) return [];
  const db = getDb();
  await ensureProductBundleItemsTable(db);
  const products = await db.product.findMany({
    where: {
      status: ProductStatus.ACTIVE,
      AND: tokens.map((token) => ({
        OR: [
          { name: { contains: token, mode: "insensitive" as const } },
          { sku: { contains: token, mode: "insensitive" as const } },
          { brand: { name: { contains: token, mode: "insensitive" as const } } },
          { category: { name: { contains: token, mode: "insensitive" as const } } },
        ],
      })),
    },
    take: 5,
    orderBy: [{ isFeatured: "desc" }, { name: "asc" }],
    include: PRODUCT_INCLUDE,
  });
  return products.map((product) => {
    const { slug, name, sku, brand, categoryName, image, price, oldPrice, inStock } =
      mapProduct(product);
    return { slug, name, sku, brand, categoryName, image, price, oldPrice, inStock };
  });
}

export async function getPublicProductBySlug(
  slug: string,
): Promise<FeaturedProduct | null> {
  return withPublicDbFallback("getPublicProductBySlug", null, async () => {
    const db = getDb();
    await ensureProductBundleItemsTable(db);
    const product = await db.product.findFirst({
      where: { slug, status: ProductStatus.ACTIVE },
      include: PRODUCT_INCLUDE,
    });

    return product ? mapProduct(product) : null;
  });
}

export async function getPublicProductsByCategory(
  categorySlug: string,
  limit?: number,
): Promise<FeaturedProduct[]> {
  return withPublicDbFallback("getPublicProductsByCategory", [], async () => {
    const db = getDb();
    await ensureProductBundleItemsTable(db);
    const products = await db.product.findMany({
      where: {
        status: ProductStatus.ACTIVE,
        category: { slug: categorySlug },
      },
      orderBy: [{ isFeatured: "desc" }, { updatedAt: "desc" }],
      ...(limit ? { take: limit } : {}),
      include: PRODUCT_INCLUDE,
    });

    return products.map(mapProduct);
  });
}

export async function getPublicProductsByBrand(
  brandSlug: string,
  limit?: number,
): Promise<FeaturedProduct[]> {
  return withPublicDbFallback("getPublicProductsByBrand", [], async () => {
    const db = getDb();
    await ensureProductBundleItemsTable(db);
    const brandSlugs = getBrandAliasSlugs(brandSlug);
    const products = await db.product.findMany({
      where: {
        status: ProductStatus.ACTIVE,
        brand: { slug: { in: brandSlugs } },
      },
      orderBy: [{ isFeatured: "desc" }, { updatedAt: "desc" }],
      ...(limit ? { take: limit } : {}),
      include: PRODUCT_INCLUDE,
    });

    return products.map(mapProduct);
  });
}

export async function getPublicCategories(): Promise<CatalogCategory[]> {
  return withPublicDbFallback(
    "getPublicCategories",
    FALLBACK_PUBLIC_CATEGORIES,
    async () => {
      const db = getDb();
      const categories = await db.category.findMany({
        where: {
          products: {
            some: { status: ProductStatus.ACTIVE },
          },
        },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      });

      return categories.map(mapCategory);
    },
  );
}

export async function getPublicCategoryBySlug(
  slug: string,
): Promise<CatalogCategory | null> {
  return withPublicDbFallback(
    "getPublicCategoryBySlug",
    FALLBACK_PUBLIC_CATEGORIES.find((category) => category.slug === slug) ??
      null,
    async () => {
      const db = getDb();
      const category = await db.category.findUnique({ where: { slug } });
      return category ? mapCategory(category) : null;
    },
  );
}

export async function getPublicBrands(): Promise<Brand[]> {
  return withPublicDbFallback(
    "getPublicBrands",
    FALLBACK_PUBLIC_BRANDS,
    async () => {
      const db = getDb();
      await ensureBrandLogoColumn(db);
      const brands = await db.brand.findMany({
        include: {
          _count: { select: { products: true } },
          products: {
            where: { status: ProductStatus.ACTIVE },
            select: { category: { select: { slug: true } } },
            take: 1,
          },
        },
        orderBy: { name: "asc" },
      });

      return brands.map((brand) =>
        mapBrand(brand, brand.products[0]?.category.slug ?? null),
      );
    },
  );
}

export async function getCalculatorContextBySlug(
  slug: string,
): Promise<CalculatorProductContext | null> {
  const product = await getPublicProductBySlug(slug);
  if (!product?.calculatorMaterialId || !product.sheetPresetId) return null;

  return {
    slug: product.slug,
    name: product.name,
    brand: product.brand,
    calculatorMaterialId: product.calculatorMaterialId,
    sheetPresetId: product.sheetPresetId,
  };
}

export async function getFeaturedProducts(
  limit = 8,
): Promise<FeaturedProduct[]> {
  return withPublicDbFallback("getFeaturedProducts", [], async () => {
    const db = getDb();
    await ensureProductBundleItemsTable(db);
    const products = await db.product.findMany({
      where: { status: ProductStatus.ACTIVE, isFeatured: true },
      orderBy: { updatedAt: "desc" },
      take: limit,
      include: PRODUCT_INCLUDE,
    });

    return products.map(mapProduct);
  });
}

export async function getPromotionalProducts(
  limit = 4,
): Promise<FeaturedProduct[]> {
  return withPublicDbFallback("getPromotionalProducts", [], async () => {
    const db = getDb();
    await ensureProductBundleItemsTable(db);
    const products = await db.product.findMany({
      where: {
        status: ProductStatus.ACTIVE,
        OR: [
          { promotions: { some: {} } },
          { category: { promotions: { some: {} } } },
        ],
      },
      orderBy: [{ isFeatured: "desc" }, { updatedAt: "desc" }],
      take: limit * 6,
      include: PRODUCT_INCLUDE,
    });

    return products
      .map(mapProduct)
      .filter((product) => product.isPromotional && product.inStock)
      .slice(0, limit);
  });
}

export async function getCatalogMetrics() {
  return withPublicDbFallback(
    "getCatalogMetrics",
    EMPTY_CATALOG_METRICS,
    async () => {
      const db = getDb();
      const [
        productCount,
        brandCount,
        categoryCount,
        furnitureCategory,
        mdfCategory,
      ] = await Promise.all([
        db.product.count({ where: { status: ProductStatus.ACTIVE } }),
        db.brand.count({
          where: { products: { some: { status: ProductStatus.ACTIVE } } },
        }),
        db.category.count({
          where: { products: { some: { status: ProductStatus.ACTIVE } } },
        }),
        db.category.findUnique({
          where: { slug: "ldsp" },
          select: { _count: { select: { products: true } } },
        }),
        db.category.findUnique({
          where: { slug: "mdf-panels" },
          select: { _count: { select: { products: true } } },
        }),
      ]);

      return {
        productCount,
        brandCount,
        categoryCount,
        furniturePanelCount: furnitureCategory?._count.products ?? 0,
        mdfPanelCount: mdfCategory?._count.products ?? 0,
      };
    },
  );
}

// Фурнитура сайта для поиска в окне присадки калькулятора: только
// название, артикул и бренд — правила присадки живут в
// features/services/hardware-catalog.ts.
export const HARDWARE_CATEGORY_SLUGS = [
  "furnitura",
  "nuomi",
  "organizaciya-kuhni",
  "ruchki",
  "nozhki",
];

export async function getPublicHardwareList(): Promise<
  { name: string; slug: string; sku: string; brand: string | null }[]
> {
  return withPublicDbFallback("getPublicHardwareList", [], async () => {
    const db = getDb();
    const products = await db.product.findMany({
      where: {
        status: ProductStatus.ACTIVE,
        OR: [
          { category: { slug: { in: HARDWARE_CATEGORY_SLUGS } } },
          { category: { parent: { slug: { in: HARDWARE_CATEGORY_SLUGS } } } },
          { category: { kind: "FITTINGS" } },
        ],
      },
      orderBy: { name: "asc" },
      select: {
        name: true,
        slug: true,
        sku: true,
        brand: { select: { name: true } },
      },
    });
    return products.map((product) => ({
      name: product.name,
      slug: product.slug,
      sku: product.sku,
      brand: product.brand?.name ?? null,
    }));
  });
}
