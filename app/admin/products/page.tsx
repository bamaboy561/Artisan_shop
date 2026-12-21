import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import {
  isFileStorageConfigured,
  isLocalFileStorage,
} from "@/lib/server/file-storage";
import Form from "next/form";
import Link from "next/link";
import { Pagination } from "@/components/ui/pagination";
import { paginateItems, withPageParam } from "@/features/admin/paging";
import { ListFilter, PackagePlus, UploadCloud } from "lucide-react";

import {
  InventoryStatus,
  ProductOrderMode,
  ProductStatus,
} from "@/generated/prisma";
import {
  bulkUpdateProductsAction,
  deleteProductAction,
} from "@/app/admin/actions";
import { ProductImportForm } from "@/app/admin/products/product-import-form";
import { ProductStockImportForm } from "@/app/admin/products/product-stock-import-form";
import { StockImportHistory } from "@/app/admin/products/stock-import-history";
import { StockPendingList } from "@/app/admin/products/stock-pending-list";
import { StockThresholdsForm } from "@/app/admin/products/stock-thresholds-form";
import {
  DEFAULT_STOCK_THRESHOLDS,
  getStockThresholds,
} from "@/lib/server/stock-thresholds";
import { getInventoryStatusForStock } from "@/lib/server/inventory-reservations";
import { NewProductForm } from "@/app/admin/products/new-product-form";
import { BulkProductsSubmitButton } from "@/components/admin/bulk-products-submit-button";
import { BulkSelectionTools } from "@/components/admin/bulk-selection-tools";
import { CatalogExportButton } from "@/components/admin/catalog-export-button";
import { PhotoCatalogExport } from "@/components/admin/photo-catalog-export";
import { SetupState } from "@/components/admin/setup-state";
import { StatusBadge } from "@/components/admin/status-badge";
import { Button, getButtonClassName } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SectionHeading } from "@/components/ui/section-heading";
import { Select } from "@/components/ui/select";
import { requireAdminSession } from "@/lib/auth/dal";
import { getDb, hasDatabaseUrl } from "@/lib/db";
import { getStockImportHistory } from "@/lib/server/stock-history";
import { getStockPendingItems } from "@/lib/server/stock-pending";
import { stockPendingKey } from "@/features/admin/stock-import";
import {
  getAdminProductFormOptions,
  getAdminProducts,
} from "@/lib/server/catalog-admin";
import {
  adminProductSortOptions,
  buildAdminProductsHref,
  filterAdminProducts,
  parseAdminProductSearchParams,
  sanitizeAdminProductFilterState,
  sortAdminProducts,
  type AdminProductFilterState,
} from "@/features/admin/product-filters";

export const dynamic = "force-dynamic";

type AdminProductsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const statusLabels: Record<ProductStatus, string> = {
  [ProductStatus.DRAFT]: "Черновик",
  [ProductStatus.ACTIVE]: "Опубликован",
  [ProductStatus.ARCHIVED]: "Архив",
};

const orderModeLabels: Record<ProductOrderMode, string> = {
  [ProductOrderMode.CART]: "В корзину",
  [ProductOrderMode.REQUEST_PRICE]: "Запрос цены",
  [ProductOrderMode.SERVICE]: "Сервисная заявка",
};

const inventoryLabels: Record<InventoryStatus, string> = {
  [InventoryStatus.IN_STOCK]: "В наличии",
  [InventoryStatus.LIMITED]: "Остаток ограничен",
  [InventoryStatus.OUT_OF_STOCK]: "Нет в наличии",
  [InventoryStatus.ON_REQUEST]: "Под запрос",
};

const bulkActionOptions = [
  { value: "publish", label: "Опубликовать выбранные" },
  { value: "move-to-draft", label: "Перевести в черновики" },
  { value: "archive", label: "Архивировать" },
  { value: "feature", label: "Добавить в подборки" },
  { value: "unfeature", label: "Убрать из подборок" },
  { value: "set-cart", label: "Режим: в корзину" },
  { value: "set-request-price", label: "Режим: запрос цены" },
  { value: "set-service", label: "Режим: сервисная заявка" },
  { value: "price-percent", label: "Изменить цену на процент" },
  { value: "set-category", label: "Перенести в категорию" },
  { value: "set-brand", label: "Сменить бренд" },
] as const;

function formatPrice(value: number | null) {
  if (value === null) {
    return "По запросу";
  }

  return `${new Intl.NumberFormat("ru-RU", {
    maximumFractionDigits: 0,
  }).format(value)} сом`;
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Asia/Bishkek",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

function getStatusTone(status: ProductStatus) {
  switch (status) {
    case ProductStatus.ACTIVE:
      return "success" as const;
    case ProductStatus.DRAFT:
      return "warning" as const;
    case ProductStatus.ARCHIVED:
    default:
      return "neutral" as const;
  }
}

function getOrderModeTone(mode: ProductOrderMode) {
  switch (mode) {
    case ProductOrderMode.CART:
      return "success" as const;
    case ProductOrderMode.SERVICE:
      return "warning" as const;
    case ProductOrderMode.REQUEST_PRICE:
    default:
      return "accent" as const;
  }
}

function getInventoryTone(status: InventoryStatus) {
  switch (status) {
    case InventoryStatus.IN_STOCK:
      return "success" as const;
    case InventoryStatus.LIMITED:
      return "warning" as const;
    case InventoryStatus.OUT_OF_STOCK:
      return "neutral" as const;
    case InventoryStatus.ON_REQUEST:
    default:
      return "accent" as const;
  }
}

function getStateHref(
  state: AdminProductFilterState,
  overrides: Partial<AdminProductFilterState>,
) {
  return buildAdminProductsHref("/admin/products", {
    ...state,
    ...overrides,
  });
}

function getImportNumber(
  searchParams: Record<string, string | string[] | undefined>,
  key: string,
) {
  const value = searchParams[key];
  const rawValue = Array.isArray(value) ? value[0] : value;
  const parsed = Number.parseInt(rawValue ?? "", 10);

  return Number.isFinite(parsed) ? parsed : 0;
}

function getImportText(
  searchParams: Record<string, string | string[] | undefined>,
  key: string,
) {
  const value = searchParams[key];
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function MiniStat({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: number;
  tone?: "neutral" | "success" | "warning" | "accent";
}) {
  const toneClass = {
    neutral: "bg-[var(--surface)] text-[var(--foreground)]",
    success: "bg-emerald-50 text-emerald-800",
    warning: "bg-amber-50 text-amber-800",
    accent: "bg-[var(--accent-soft)] text-[var(--accent)]",
  }[tone];

  return (
    <div className={`rounded-2xl px-3 py-2 ${toneClass}`}>
      <p className="text-lg leading-none font-semibold">{value}</p>
      <p className="mt-1 text-xs">{label}</p>
    </div>
  );
}

export default async function AdminProductsPage({
  searchParams,
}: AdminProductsPageProps) {
  if (!hasDatabaseUrl()) {
    return (
      <SetupState
        title="Товары появятся после подключения базы данных"
        description="Раздел подготовлен под реальную работу каталога: создание товаров, импорт, цены, остатки, изображения и параметры калькулятора."
        steps={[
          "Настройте DATABASE_URL в окружении.",
          "Примените схему через prisma db push или миграции.",
          "Создайте реальные товары вручную или через импорт.",
        ]}
      />
    );
  }

  const catalogUser=await requireAdminSession("/login?next=/admin/products", "/admin/products");

  const [
    {
      categories,
      brands,
      calculatorMaterials,
      calculatorSheetFormats,
      bundleProductOptions,
    },
    products,
    resolvedSearchParams,
    pendingItems,
    stockThresholds,
    stockHistory,
  ] = await Promise.all([
    getAdminProductFormOptions(),
    getAdminProducts(),
    searchParams,
    // Таблица списка может ещё не существовать, если схема не применена.
    getStockPendingItems(getDb()).catch(() => null),
    getStockThresholds().catch(() => DEFAULT_STOCK_THRESHOLDS),
    getStockImportHistory(getDb()).catch(() => null),
  ]);

  // «Добавить» из таблицы проверки: позиция может быть ещё не сохранена
  // в «Нет на сайте», поэтому название, артикул и остаток приходят в ссылке.
  const stockPrefillName = getImportText(resolvedSearchParams, "newName")
    .trim()
    .slice(0, 300);
  const stockPrefillSku =
    getImportText(resolvedSearchParams, "newSku").trim().slice(0, 120) || null;
  const stockPrefillQuantityText = getImportText(
    resolvedSearchParams,
    "newQty",
  );
  const stockPrefillQuantity =
    stockPrefillQuantityText !== "" &&
    Number.isFinite(Number(stockPrefillQuantityText))
      ? Number(stockPrefillQuantityText)
      : null;
  const fromPendingId = getImportText(resolvedSearchParams, "fromPending");
  const stockPrefillKey = stockPrefillName
    ? stockPendingKey({ sku: stockPrefillSku, name: stockPrefillName })
    : null;
  // Строка файла важнее сохранённой позиции: берём её название, артикул и
  // остаток, а позицию «Нет на сайте» связываем только при полном совпадении,
  // чтобы после сохранения она ушла из списка.
  const pendingPrefillItem = stockPrefillKey
    ? pendingItems?.find(
        (item) =>
          stockPendingKey(item) === stockPrefillKey &&
          item.name.trim() === stockPrefillName,
      )
    : pendingItems?.find((item) => item.id === fromPendingId);
  const prefillSource = stockPrefillName
    ? {
        pendingItemId: pendingPrefillItem?.id ?? null,
        name: stockPrefillName,
        sku: stockPrefillSku,
        quantity: stockPrefillQuantity,
      }
    : pendingPrefillItem
      ? {
          pendingItemId: pendingPrefillItem.id,
          name: pendingPrefillItem.name,
          sku: pendingPrefillItem.sku,
          quantity: pendingPrefillItem.quantity,
        }
      : null;
  const pendingPrefillStock =
    prefillSource?.quantity == null
      ? null
      : Math.max(0, Math.floor(prefillSource.quantity));
  const pendingPrefill = prefillSource
    ? {
        pendingItemId: prefillSource.pendingItemId,
        name: prefillSource.name,
        sku: prefillSource.sku,
        stockQuantity: pendingPrefillStock,
        inventoryStatus:
          pendingPrefillStock === null
            ? null
            : getInventoryStatusForStock(pendingPrefillStock),
      }
    : undefined;

  const parsedState = parseAdminProductSearchParams(resolvedSearchParams);
  const state = sanitizeAdminProductFilterState(parsedState, {
    categories,
    brands,
  });
  const filteredProducts = sortAdminProducts(
    filterAdminProducts(products, state),
    state.sort,
  );
  const productsPage = paginateItems(
    filteredProducts,
    resolvedSearchParams.page,
    40,
  );
  const importSummary = {
    created: getImportNumber(resolvedSearchParams, "importCreated"),
    updated: getImportNumber(resolvedSearchParams, "importUpdated"),
    skipped: getImportNumber(resolvedSearchParams, "importSkipped"),
    errors: getImportNumber(resolvedSearchParams, "importErrors"),
    warnings: getImportNumber(resolvedSearchParams, "importWarnings"),
    mapped: getImportNumber(resolvedSearchParams, "importMapped"),
    message: getImportText(resolvedSearchParams, "importMessage"),
  };
  const hasImportSummary =
    importSummary.created > 0 ||
    importSummary.updated > 0 ||
    importSummary.skipped > 0 ||
    importSummary.errors > 0 ||
    importSummary.warnings > 0 ||
    importSummary.mapped > 0 ||
    Boolean(importSummary.message);

  const activeCount = products.filter(
    (product) => product.status === ProductStatus.ACTIVE,
  ).length;
  const draftCount = products.filter(
    (product) => product.status === ProductStatus.DRAFT,
  ).length;
  const requestPriceCount = products.filter(
    (product) => product.orderMode === ProductOrderMode.REQUEST_PRICE,
  ).length;

  const activeFilters = [
    state.q
      ? {
          key: "q",
          label: `Поиск: ${state.q}`,
          href: getStateHref(state, { q: "" }),
        }
      : null,
    state.categoryId
      ? {
          key: "categoryId",
          label: `Категория: ${
            categories.find((item) => item.id === state.categoryId)?.name ??
            "выбрана"
          }`,
          href: getStateHref(state, { categoryId: "" }),
        }
      : null,
    state.brandId
      ? {
          key: "brandId",
          label: `Бренд: ${
            brands.find((item) => item.id === state.brandId)?.name ?? "выбран"
          }`,
          href: getStateHref(state, { brandId: "" }),
        }
      : null,
    state.status !== "all"
      ? {
          key: "status",
          label: `Статус: ${statusLabels[state.status]}`,
          href: getStateHref(state, { status: "all" }),
        }
      : null,
    state.orderMode !== "all"
      ? {
          key: "orderMode",
          label: `Сценарий: ${orderModeLabels[state.orderMode]}`,
          href: getStateHref(state, { orderMode: "all" }),
        }
      : null,
    state.featured !== "all"
      ? {
          key: "featured",
          label:
            state.featured === "featured" ? "Только подборки" : "Без подборок",
          href: getStateHref(state, { featured: "all" }),
        }
      : null,
  ].filter(Boolean) as Array<{ key: string; label: string; href: string }>;

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-[var(--radius-card)] border border-[color:var(--solid)] bg-[var(--solid)] text-white shadow-[0_22px_70px_rgba(20,20,17,0.18)]">
        <div className="grid gap-4 p-4 sm:p-5 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end">
          <div className="min-w-0">
            <p className="text-xs font-medium text-white/42">
              Рабочее место каталога
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-white sm:text-3xl">
              Материалы и товары
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-white/58">
              Создание карточек, черновики, импорт и быстрый контроль витрины
              без лишнего шума.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:min-w-[560px]">
            <MiniStat label="всего" value={products.length} />
            <MiniStat label="на сайте" value={activeCount} tone="success" />
            <MiniStat label="черновики" value={draftCount} tone="warning" />
            <MiniStat
              label="запрос цены"
              value={requestPriceCount}
              tone="accent"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-white/8 px-4 py-3 sm:px-5">
          <Link
            href="#new-product"
            className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-control)] bg-white px-3.5 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)]"
          >
            <PackagePlus className="size-4" strokeWidth={1.8} />
            Новый товар
          </Link>
{catalogUser.roleCode==="SUPER_ADMIN" && (          <Link href="/admin/products/permissions" className="inline-flex h-9 items-center rounded-[var(--radius-control)] border border-white/20 px-3 text-xs font-semibold text-white">Права сотрудников</Link>)}
          <Link href="/admin/products/history" className="inline-flex h-9 items-center rounded-[var(--radius-control)] border border-white/20 px-3 text-xs font-semibold text-white">История</Link>
          <Link href="/admin/products/table" className="inline-flex h-9 items-center rounded-[var(--radius-control)] bg-white px-3 text-xs font-semibold text-black">Таблица товаров</Link>
          <Link href="/admin/products/audit" className="inline-flex h-9 items-center rounded-[var(--radius-control)] border border-white/20 px-3 text-xs font-semibold text-white">Проверка базы</Link>
          <Link
            href="#catalog-list"
            className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-control)] border border-white/12 px-3.5 text-xs font-semibold text-white/76 transition hover:border-white/28 hover:text-white"
          >
            <ListFilter className="size-4" strokeWidth={1.8} />
            Список
          </Link>
          <Link
            href="#import-products"
            className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-control)] border border-white/12 px-3.5 text-xs font-semibold text-white/76 transition hover:border-white/28 hover:text-white"
          >
            <UploadCloud className="size-4" strokeWidth={1.8} />
            Импорт Excel
          </Link>
          <CatalogExportButton />
          <PhotoCatalogExport brands={brands} />
        </div>
      </section>

      {hasImportSummary ? (
        <section
          className={`rounded-[20px] border p-4 ${
            importSummary.errors > 0
              ? "border-red-200 bg-red-50 text-red-950"
              : "border-emerald-200 bg-emerald-50 text-emerald-950"
          }`}
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-xs font-medium opacity-70">
                Импорт Excel / 1С
              </p>
              <h3 className="mt-1 text-lg font-semibold tracking-[-0.03em]">
                {importSummary.message || "Импорт товаров завершен"}
              </h3>
            </div>
            <div className="flex flex-wrap gap-2 text-sm">
              <span className="rounded-full bg-white/70 px-3 py-1">
                Создано: {importSummary.created}
              </span>
              <span className="rounded-full bg-white/70 px-3 py-1">
                Обновлено: {importSummary.updated}
              </span>
              <span className="rounded-full bg-white/70 px-3 py-1">
                Пропущено: {importSummary.skipped}
              </span>
              <span className="rounded-full bg-white/70 px-3 py-1">
                Ошибки: {importSummary.errors}
              </span>
              <span className="rounded-full bg-white/70 px-3 py-1">
                Предупреждения: {importSummary.warnings}
              </span>
              <span className="rounded-full bg-white/70 px-3 py-1">
                Колонки: {importSummary.mapped}
              </span>
            </div>
          </div>
        </section>
      ) : null}

      <section
        id="new-product"
        className="surface-glow overflow-hidden rounded-[var(--radius-card)] border border-[color:var(--line)] bg-white/92"
      >
        <div className="flex flex-col gap-3 border-b border-[color:var(--line)] bg-[var(--surface)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--solid)] text-white">
              <PackagePlus className="size-5" strokeWidth={1.8} />
            </span>
            <div className="min-w-0">
              <h2 className="text-xl font-semibold tracking-[-0.035em] text-[var(--foreground)] sm:text-2xl">
                Новый товар
              </h2>
              <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
                Основные поля помещаются в одном рабочем блоке. Дополнительные
                данные раскрываются ниже.
              </p>
            </div>
          </div>
          <Link
            href="#catalog-list"
            className="inline-flex h-9 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[color:var(--line)] px-4 text-xs font-semibold text-[var(--muted)] transition hover:border-[color:var(--foreground)] hover:text-[var(--foreground)]"
          >
            К списку
          </Link>
        </div>

        <div className="p-3 sm:p-4">
          {pendingPrefill ? (
            <p className="mb-3 rounded-2xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {stockPrefillName
                ? "Заполнено из файла остатков."
                : "Заполнено из списка «Нет на сайте»."}{" "}
              Выберите категорию, укажите цену и сохраните.
            </p>
          ) : null}
          <NewProductForm
            key={
              pendingPrefillItem?.id ??
              (pendingPrefill ? `file:${pendingPrefill.name}` : "new")
            }
            prefill={pendingPrefill}
            categories={categories}
            brands={brands}
            calculatorMaterials={calculatorMaterials}
            calculatorSheetFormats={calculatorSheetFormats}
            bundleProductOptions={bundleProductOptions}
            canUploadImages={isFileStorageConfigured()}
            uploadToServer={isLocalFileStorage()}
            compact
          />
        </div>
      </section>

      <section id="import-products" className="grid min-w-0 gap-3">
        <details
          id="stock-import"
          className="min-w-0 border-y border-[color:var(--line)] bg-white p-3 sm:p-4"
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--solid)] text-white">
                <UploadCloud className="size-5" strokeWidth={1.8} />
              </span>
              <span className="min-w-0">
                <span className="block text-lg font-semibold tracking-[-0.03em] text-[var(--foreground)]">
                  Цены и остатки
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-[var(--muted)]">
                  Ежедневное обновление из Excel / 1С
                </span>
              </span>
            </span>
            <span className="rounded-full border border-[color:var(--line)] px-3 py-1 text-xs font-medium text-[var(--muted)]">
              Открыть
            </span>
          </summary>

          <ProductStockImportForm />
        </details>

        <StockPendingList items={pendingItems} />

        <StockImportHistory items={stockHistory} />

        <StockThresholdsForm thresholds={stockThresholds} />

        <details className="surface-glow rounded-[var(--radius-card)] border border-[color:var(--line)] bg-white/88 p-3 sm:p-4">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <UploadCloud className="size-5" strokeWidth={1.8} />
              </span>
              <span className="min-w-0">
                <span className="block text-lg font-semibold tracking-[-0.03em] text-[var(--foreground)]">
                  Полный импорт товаров
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-[var(--muted)]">
                  Для новых карточек: категория, бренд, фото, описание и
                  характеристики.
                </span>
              </span>
            </span>
            <span className="rounded-full border border-[color:var(--line)] px-3 py-1 text-xs font-medium text-[var(--muted)]">
              Открыть
            </span>
          </summary>

          <ProductImportForm
            categories={categories}
            brands={brands}
            calculatorMaterials={calculatorMaterials}
            calculatorSheetFormats={calculatorSheetFormats}
          />
        </details>
      </section>

      <section id="catalog-list" className="min-w-0 space-y-3">
        <section className="surface-glow rounded-[var(--radius-card)] border border-[color:var(--line)] bg-white/88 p-3 sm:p-4">
          <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end">
            <SectionHeading
              title="Список товаров"
              description={`Найдено ${filteredProducts.length} из ${products.length} позиций.`}
              titleClassName="text-xl sm:text-2xl"
              descriptionClassName="text-sm leading-6"
            />

            <div className="flex flex-wrap gap-2">
              <Link
                href={getStateHref(state, { status: "all", featured: "all" })}
                className="rounded-full border border-[color:var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--muted)] transition hover:border-[color:var(--line-strong)]"
              >
                Все
              </Link>
              <Link
                href={getStateHref(state, { status: ProductStatus.ACTIVE })}
                className="rounded-full border border-[color:var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--muted)] transition hover:border-[color:var(--line-strong)]"
              >
                Опубликованные
              </Link>
              <Link
                href={getStateHref(state, { status: ProductStatus.DRAFT })}
                className="rounded-full border border-[color:var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--muted)] transition hover:border-[color:var(--line-strong)]"
              >
                Черновики
              </Link>
              <Link
                href={getStateHref(state, { featured: "featured" })}
                className="rounded-full border border-[color:var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--muted)] transition hover:border-[color:var(--line-strong)]"
              >
                Подборки
              </Link>
            </div>
          </div>

          <Form
            action=""
            scroll={false}
            className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-6"
          >
            <label className="grid gap-1.5 xl:col-span-2">
              <span className="text-xs font-medium text-[var(--foreground)]">
                Поиск
              </span>
              <Input
                name="q"
                defaultValue={state.q}
                placeholder="Название, SKU или адрес"
                className="h-9 sm:h-9"
              />
            </label>

            <label className="grid gap-1.5">
              <span className="text-xs font-medium text-[var(--foreground)]">
                Категория
              </span>
              <Select
                name="categoryId"
                defaultValue={state.categoryId}
                className="h-9 sm:h-9"
              >
                <option value="">Все категории</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            </label>

            <label className="grid gap-1.5">
              <span className="text-xs font-medium text-[var(--foreground)]">
                Бренд
              </span>
              <Select
                name="brandId"
                defaultValue={state.brandId}
                className="h-9 sm:h-9"
              >
                <option value="">Все бренды</option>
                {brands.map((brand) => (
                  <option key={brand.id} value={brand.id}>
                    {brand.name}
                  </option>
                ))}
              </Select>
            </label>

            <label className="grid gap-1.5">
              <span className="text-xs font-medium text-[var(--foreground)]">
                Статус
              </span>
              <Select
                name="status"
                defaultValue={state.status}
                className="h-9 sm:h-9"
              >
                <option value="all">Все статусы</option>
                {Object.values(ProductStatus).map((status) => (
                  <option key={status} value={status}>
                    {statusLabels[status]}
                  </option>
                ))}
              </Select>
            </label>

            <label className="grid gap-1.5">
              <span className="text-xs font-medium text-[var(--foreground)]">
                Сортировка
              </span>
              <Select
                name="sort"
                defaultValue={state.sort}
                className="h-9 sm:h-9"
              >
                {adminProductSortOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </label>

            <label className="grid gap-1.5">
              <span className="text-xs font-medium text-[var(--foreground)]">
                Сценарий
              </span>
              <Select
                name="orderMode"
                defaultValue={state.orderMode}
                className="h-9 sm:h-9"
              >
                <option value="all">Все сценарии</option>
                {Object.values(ProductOrderMode).map((mode) => (
                  <option key={mode} value={mode}>
                    {orderModeLabels[mode]}
                  </option>
                ))}
              </Select>
            </label>

            <label className="grid gap-1.5">
              <span className="text-xs font-medium text-[var(--foreground)]">
                Подборки
              </span>
              <Select
                name="featured"
                defaultValue={state.featured}
                className="h-9 sm:h-9"
              >
                <option value="all">Все позиции</option>
                <option value="featured">Только подборки</option>
                <option value="regular">Без подборок</option>
              </Select>
            </label>

            <label className="grid min-w-0 gap-1.5">
              <span className="text-xs font-medium text-[var(--foreground)]">
                Что не заполнено
              </span>
              <Select
                name="issue"
                defaultValue={state.issue}
                className="h-9 sm:h-9"
              >
                <option value="all">Не важно</option>
                <option value="no-photo">Без фото</option>
                <option value="no-price">Без цены</option>
                <option value="zero-stock">Остаток ноль</option>
              </Select>
            </label>

            <div className="flex flex-wrap items-end gap-2 xl:col-span-6">
              <Button type="submit" variant="accent" size="sm" className="h-9">
                Применить
              </Button>
              <Link
                href="/admin/products"
                className="inline-flex h-9 items-center justify-center border border-[color:var(--line-strong)] px-4 text-xs font-semibold text-[var(--foreground)] transition hover:border-[color:var(--foreground)] hover:bg-[var(--foreground)] hover:text-white"
              >
                Сбросить
              </Link>
            </div>
          </Form>

          {activeFilters.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-2 border-t border-[color:var(--line)] pt-3">
              {activeFilters.map((filter) => (
                <Link
                  key={filter.key}
                  href={filter.href}
                  className="rounded-full border border-[color:var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--foreground)] transition hover:border-[color:var(--line-strong)]"
                >
                  {filter.label} ×
                </Link>
              ))}
            </div>
          ) : null}

          <div className="mt-3 grid gap-2 border-t border-[color:var(--line)] pt-3 xl:grid-cols-[auto_minmax(0,1fr)] xl:items-center">
            <BulkSelectionTools checkboxSelector="[data-product-bulk-checkbox='true']" />

            <form
              id="bulk-products-form"
              action={bulkUpdateProductsAction}
              className="grid min-w-0 gap-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.7fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
            >
              <Select name="bulkAction" defaultValue="" className="h-9 sm:h-9">
                <option value="" disabled>
                  Действие для выбранных товаров
                </option>
                {bulkActionOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
              <Input
                name="pricePercent"
                type="number"
                step="0.1"
                min="-90"
                max="300"
                placeholder="Цена, % (напр. 5 или -10)"
                aria-label="На сколько процентов изменить цену"
                className="h-9"
              />
              <Select
                name="bulkCategoryId"
                defaultValue=""
                aria-label="Категория для переноса"
                className="h-9 sm:h-9"
              >
                <option value="">Категория для переноса</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
              <Select
                name="bulkBrandId"
                defaultValue=""
                aria-label="Бренд для замены"
                className="h-9 sm:h-9"
              >
                <option value="">Бренд для замены</option>
                {brands.map((brand) => (
                  <option key={brand.id} value={brand.id}>
                    {brand.name}
                  </option>
                ))}
              </Select>
              <BulkProductsSubmitButton checkboxSelector="[data-product-bulk-checkbox='true']" />
            </form>
          </div>
        </section>

        {filteredProducts.length > 0 ? (
          <div className="grid gap-2">
            {productsPage.items.map((product) => {
              const imageUrl = product.images[0]?.url ?? "";
              const imageStyle = imageUrl
                ? { backgroundImage: `url(${imageUrl})` }
                : undefined;

              return (
                <article
                  key={product.id}
                  className="surface-glow group grid gap-3 rounded-[var(--radius-inner)] border border-[color:var(--line)] bg-white/90 p-2.5 transition hover:border-[color:var(--line-strong)] sm:grid-cols-[auto_64px_minmax(0,1fr)] xl:grid-cols-[auto_68px_minmax(0,1fr)_180px_190px] xl:items-center"
                >
                  <div className="flex items-start">
                    <input
                      type="checkbox"
                      name="productIds"
                      value={product.id}
                      form="bulk-products-form"
                      data-product-bulk-checkbox="true"
                      className="mt-1 size-4 rounded border-[color:var(--line-strong)] accent-[var(--accent)]"
                      aria-label={`Выбрать ${product.name}`}
                    />
                  </div>

                  <div
                    className="flex aspect-square w-full items-center justify-center rounded-[14px] border border-[color:var(--line)] bg-[var(--surface)] bg-cover bg-center text-xl font-semibold text-[var(--muted)] sm:w-[64px] xl:w-[68px]"
                    style={imageStyle}
                    aria-label={product.images[0]?.alt ?? product.name}
                  >
                    {imageUrl ? null : product.name.slice(0, 1).toUpperCase()}
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/products/${product.id}`}
                        className="text-base font-semibold tracking-[-0.02em] text-[var(--foreground)] transition hover:text-[var(--accent-strong)]"
                      >
                        {product.name}
                      </Link>
                      <StatusBadge tone={getStatusTone(product.status)}>
                        {statusLabels[product.status]}
                      </StatusBadge>
                      {product.isFeatured ? (
                        <StatusBadge tone="accent">Подборка</StatusBadge>
                      ) : null}
                    </div>

                    <p className="mt-1 text-xs leading-5 [overflow-wrap:anywhere] text-[var(--muted)]">
                      SKU: {product.sku} · /product/{product.slug}
                    </p>

                    <div className="mt-2 flex flex-wrap gap-2">
                      <StatusBadge tone="neutral">
                        {product.category.name}
                      </StatusBadge>
                      <StatusBadge tone="neutral">
                        {product.brand?.name ?? "Без бренда"}
                      </StatusBadge>
                      <StatusBadge tone={getOrderModeTone(product.orderMode)}>
                        {orderModeLabels[product.orderMode]}
                      </StatusBadge>
                      <StatusBadge
                        tone={getInventoryTone(product.inventoryStatus)}
                      >
                        {inventoryLabels[product.inventoryStatus]}
                      </StatusBadge>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[color:var(--line)] bg-[var(--surface)] p-2.5">
                    <p className="text-sm font-semibold text-[var(--foreground)]">
                      {formatPrice(product.price)}
                    </p>
                    <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
                      {product.format ?? "Формат не указан"}
                      {product.thicknessMm
                        ? ` · ${product.thicknessMm} мм`
                        : ""}
                    </p>
                    <p className="text-xs leading-5 text-[var(--muted)]">
                      Остаток: {product.stockQuantity ?? "не указан"}
                    </p>
                    <p className="text-xs leading-5 text-[var(--muted)]">
                      Обновлено: {formatDate(product.updatedAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2 xl:justify-end">
                    <Link
                      href={`/admin/products/${product.id}`}
                      className="inline-flex h-9 flex-1 items-center justify-center border border-[var(--line-strong)] px-3 text-xs font-medium text-[var(--foreground)] transition hover:border-[var(--foreground)] hover:bg-[var(--foreground)] hover:text-white xl:flex-none"
                    >
                      Править
                    </Link>
                    <Link
                      href={`/product/${product.slug}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-9 items-center justify-center border border-[var(--line-strong)] px-3 text-xs font-medium text-[var(--foreground)] transition hover:border-[var(--foreground)]"
                    >
                      Сайт
                    </Link>
                    <form action={deleteProductAction}>
                      <input type="hidden" name="id" value={product.id} />
                      <ConfirmDeleteButton
                        confirmMessage="Удалить товар? Он пропадёт из каталога, избранного и комплектов. Это действие нельзя отменить."
                        className={getButtonClassName(
                          "ghost",
                          "sm",
                          "h-9 text-red-600 hover:bg-red-50",
                        )}
                      >
                        Удалить
                      </ConfirmDeleteButton>
                    </form>
                  </div>
                </article>
              );
            })}
            {productsPage.totalPages > 1 ? (
              <Pagination
                currentPage={productsPage.currentPage}
                totalPages={productsPage.totalPages}
                getHref={(page) =>
                  withPageParam(
                    buildAdminProductsHref("/admin/products", state),
                    page,
                  )
                }
                className="mt-3"
              />
            ) : null}
          </div>
        ) : (
          <div className="surface-glow rounded-[var(--radius-card)] border border-[color:var(--line)] bg-white/88 p-8 text-center">
            <h3 className="text-xl font-semibold text-[var(--foreground)]">
              По текущим фильтрам ничего не найдено
            </h3>
            <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
              Измените параметры поиска или сбросьте фильтры.
            </p>
            <Link
              href="/admin/products"
              className="mt-5 inline-flex h-10 items-center justify-center border border-[color:var(--line-strong)] px-5 text-xs font-semibold text-[var(--foreground)] transition hover:border-[color:var(--foreground)] hover:bg-[var(--foreground)] hover:text-white"
            >
              Сбросить фильтры
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
