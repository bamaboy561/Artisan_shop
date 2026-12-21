import Link from "next/link";
import { ArrowUpRight, Scissors } from "lucide-react";
import { CategorySeoText } from "@/components/seo/category-seo-text";
import { StructuredData } from "@/components/seo/structured-data";
import { getCategorySeoContent } from "@/features/catalog/category-seo-content";
import { Pagination } from "@/components/ui/pagination";
import type {
  CatalogCategory,
  FeaturedProduct,
} from "@/features/catalog/types";
import { collectionJsonLd } from "@/lib/seo";
import { buildCuttingSiteIncentive } from "@/features/cutting/site-prices";
import { getSiteCuttingPrices } from "@/lib/server/cutting-pricing";
import { CatalogControls } from "./catalog-controls";
import { buildStorefrontHref, getStorefrontCatalog } from "./catalog-state";
import { StorefrontCard } from "./card";
import s from "./storefront.module.css";

export async function StorefrontCatalog({
  products,
  categories,
  favorites,
  searchParams,
  category,
}: {
  products: FeaturedProduct[];
  categories: CatalogCategory[];
  favorites: Set<string>;
  searchParams: Record<string, string | string[] | undefined>;
  category?: CatalogCategory;
}) {
  const { smart, state, options, thicknesses, pagination } =
    getStorefrontCatalog(products, searchParams);
  const basePath = category ? `/catalog/${category.slug}` : "/catalog";
  const currentHref = buildStorefrontHref(basePath, state);
  const title = category?.name ?? "Каталог";
  // Текст о разделе — только на чистой первой странице: у страниц 2, 3…
  // и у фильтров свой адрес, и одинаковый текст там был бы копией.
  const isCleanFirstPage = Object.values(searchParams).every(
    (value) => !(Array.isArray(value) ? value.join("") : value),
  );
  const seoContent = isCleanFirstPage
    ? getCategorySeoContent(category?.slug)
    : undefined;
  const cutOffer = buildCuttingSiteIncentive(await getSiteCuttingPrices())
    ?.offers[0];
  const categoryCounts = new Map<string, number>();
  for (const product of products)
    categoryCounts.set(
      product.categorySlug,
      (categoryCounts.get(product.categorySlug) ?? 0) + 1,
    );
  return (
    <div className={`${s.container} ${s.catalogPage}`}>
      <StructuredData
        data={collectionJsonLd({
          name: `${title} Artisan`,
          description:
            category?.description ?? "Мебельные материалы и фурнитура Artisan",
          path: basePath,
          products: pagination.items,
        })}
      />
      <nav className={s.breadcrumbs} aria-label="Хлебные крошки">
        <Link href="/">Главная</Link>
        <span>/</span>
        {category ? (
          <>
            <Link href="/catalog">Каталог</Link>
            <span>/</span>
            <span>{title}</span>
          </>
        ) : (
          <span>Каталог</span>
        )}
      </nav>
      <div className={s.catalogHeading}>
        <div>
          {/* Число товаров рисует CSS (::after), чтобы поисковик видел в H1
              только название раздела, а не «ЛДСП204». */}
          <h1 className={s.headingWithCount} data-count={pagination.totalItems}>
            {title}
          </h1>
          <p className={s.catalogLead}>
            {category?.summary ||
              "ЛДСП, МДФ, панели и фурнитура со склада в Бишкеке"}
          </p>
        </div>
        <Link href="/calculator" className={s.cutPill}>
          <Scissors size={17} />
          {cutOffer
            ? `${cutOffer.label} ${cutOffer.now} ${cutOffer.unit}`
            : "Рассчитать распил"}
          <ArrowUpRight size={17} />
        </Link>
      </div>
      <nav className={s.categoryRail} aria-label="Разделы каталога">
        <Link href="/catalog" aria-current={category ? undefined : "page"}>
          Все материалы
          {!category && <span>{products.length}</span>}
        </Link>
        {categories.map((item) => (
          <Link
            key={item.slug}
            href={`/catalog/${item.slug}`}
            aria-current={category?.slug === item.slug ? "page" : undefined}
          >
            {item.name}
            {!category && categoryCounts.has(item.slug) && (
              <span>{categoryCounts.get(item.slug)}</span>
            )}
          </Link>
        ))}
      </nav>
      <CatalogControls
        smart={smart}
        state={state}
        options={options}
        thicknesses={thicknesses}
        basePath={basePath}
        count={pagination.totalItems}
      >
        {pagination.items.length > 0 ? (
          <>
            <div className={s.catalogProducts}>
              {pagination.items.map((product, index) => (
                <StorefrontCard
                  key={product.slug}
                  product={product}
                  eager={index < 4}
                  isFavorite={favorites.has(product.slug)}
                  next={currentHref}
                />
              ))}
            </div>
            {pagination.totalPages > 1 && (
              <div className={s.pagination}>
                <p>
                  Страница {pagination.currentPage} из {pagination.totalPages}
                </p>
                <Pagination
                  currentPage={pagination.currentPage}
                  totalPages={pagination.totalPages}
                  getHref={(page) =>
                    buildStorefrontHref(basePath, { ...state, page })
                  }
                />
              </div>
            )}
          </>
        ) : (
          <div className={s.empty}>
            <h2>
              {products.length
                ? "Ничего не найдено"
                : "Не удалось загрузить товары"}
            </h2>
            <p>
              {products.length
                ? "Попробуйте другой артикул или измените фильтры."
                : "Попробуйте обновить страницу или свяжитесь с менеджером."}
            </p>
            <Link
              href={products.length ? basePath : "/contacts"}
              className={s.primaryButton}
            >
              {products.length ? "Сбросить фильтры" : "Связаться с менеджером"}
            </Link>
          </div>
        )}
      </CatalogControls>
      {seoContent && (
        <CategorySeoText content={seoContent} className={s.seoText} />
      )}
    </div>
  );
}
