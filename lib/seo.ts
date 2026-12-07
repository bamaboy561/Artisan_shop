import type { Metadata } from "next";

import type {
  CatalogCategory,
  FeaturedProduct,
} from "@/features/catalog/types";
import {
  type CompanyBranch,
  companyBranches,
  companyContacts,
  companyName,
  companySocialProfiles,
  primaryNavigation,
} from "@/lib/site-config";

export type JsonLdData = Record<string, unknown>;

const fallbackSiteUrl = "https://artisan.shop.kg";
const locale = "ru_KG";
// Картинка превью ссылки (WhatsApp, Telegram, соцсети). При замене картинки
// меняйте и имя файла: мессенджеры кэшируют превью по адресу.
export const defaultOgImage = "/og/artisan-preview-2026-12.jpg";
export const defaultOgImageAlt =
  "Artisan — ЛДСП, фурнитура и распил в Бишкеке";
const brandLogoImage = "/brand/artisan-icon-512.png";
const localMarket = "Бишкеке";
const dayNames = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

function stripTrailingSlash(value: string) {
  return value.replace(/\/+$/, "");
}

export function getSiteUrl() {
  const configuredUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const rawUrl = configuredUrl || fallbackSiteUrl;
  const withProtocol = rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`;
  return stripTrailingSlash(withProtocol);
}

export function absoluteUrl(path = "/") {
  try {
    return new URL(path).toString();
  } catch {
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    return new URL(normalizedPath, `${getSiteUrl()}/`).toString();
  }
}

export function canonicalPath(path = "/") {
  if (!path || path === "/") return "/";
  return `/${path.replace(/^\/+/, "").replace(/\/+$/, "")}`;
}

export function canonicalUrl(path = "/") {
  return absoluteUrl(canonicalPath(path));
}

export const indexRobots: Metadata["robots"] = {
  index: true,
  follow: true,
  googleBot: {
    index: true,
    follow: true,
    "max-image-preview": "large",
    "max-snippet": -1,
    "max-video-preview": -1,
  },
};

export const noIndexRobots: Metadata["robots"] = {
  index: false,
  follow: false,
  googleBot: {
    index: false,
    follow: false,
  },
};

type SeoMetadataInput = {
  title: string;
  description: string;
  path: string;
  images?: string[];
  robots?: Metadata["robots"];
};

export function createSeoMetadata({
  title,
  description,
  path,
  images = [defaultOgImage],
  robots = indexRobots,
}: SeoMetadataInput): Metadata {
  const canonical = canonicalPath(path);
  const imageUrls = images.filter(Boolean).map((image) => absoluteUrl(image));

  return {
    title,
    description,
    alternates: {
      canonical,
    },
    robots,
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: companyName,
      locale,
      type: "website",
      images: imageUrls.map((url) => ({
        url,
        width: 1200,
        height: 630,
        alt: `${companyName} — ${title}`,
      })),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: imageUrls,
    },
  };
}

type ListingParams = Record<string, string | string[] | undefined>;

// Списки каталога: страница 2, 3… — отдельная страница со своим canonical
// (так Google доходит до товаров в глубине списка). Фильтры, сортировка
// и поиск дают тысячи копий одного списка: их не индексируем, но ссылки
// на товары с них поисковик проходит (follow).
const listingPageSize = 12; // = CATALOG_PAGE_SIZE в features/catalog/filters.ts

function firstParam(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

/** Номер страницы списка из адреса (?page=N), как его понял бы каталог. */
export function requestedListingPage(params: ListingParams = {}) {
  const page = Math.floor(Number(firstParam(params.page)));
  return Number.isFinite(page) && page > 1 ? page : 1;
}

export function createListingSeoMetadata(
  input: SeoMetadataInput,
  params: ListingParams = {},
  // Сколько товаров в списке: нужно только для ?page=N > 1, чтобы
  // ?page=9999 (каталог покажет последнюю страницу) не стал копией.
  totalItems?: number,
): Metadata {
  const page = requestedListingPage(params);
  const filtered = Object.entries(params).some(
    ([key, value]) => key !== "page" && firstParam(value) !== "",
  );
  const totalPages =
    typeof totalItems === "number"
      ? Math.max(1, Math.ceil(totalItems / listingPageSize))
      : Number.POSITIVE_INFINITY;

  if (filtered || page > totalPages) {
    return createSeoMetadata({
      ...input,
      robots: { index: false, follow: true },
    });
  }

  if (page > 1) {
    return createSeoMetadata({
      ...input,
      title: `${input.title} — страница ${page}`,
      path: `${canonicalPath(input.path)}?page=${page}`,
    });
  }

  return createSeoMetadata(input);
}

function normalizeText(value: string | null | undefined, fallback: string) {
  const text = value?.replace(/\s+/g, " ").trim();
  return text && text.length > 0 ? text : fallback;
}

function truncateText(value: string, maxLength = 170) {
  const text = value.replace(/\s+/g, " ").trim();

  if (text.length <= maxLength) {
    return text;
  }

  const candidate = text.slice(0, maxLength - 1);
  const lastSpace = candidate.lastIndexOf(" ");
  const cutAt = lastSpace > maxLength * 0.62 ? lastSpace : candidate.length;

  return `${candidate.slice(0, cutAt).trim()}…`;
}

function sentencePreview(value: string, maxLength = 112) {
  const text = value.replace(/\s+/g, " ").trim();

  if (text.length <= maxLength) {
    return text;
  }

  const firstSentence = text.match(/^.{42,}?[.!?](?=\s|$)/u)?.[0];

  if (firstSentence && firstSentence.length <= maxLength) {
    return firstSentence;
  }

  return truncateText(text, maxLength);
}

function formatHour(hour: number) {
  return `${String(hour).padStart(2, "0")}:00`;
}

function openingHoursSpecification(branch: CompanyBranch) {
  return branch.schedule.map((schedule) => ({
    "@type": "OpeningHoursSpecification",
    dayOfWeek: schedule.days.map((day) => dayNames[day]),
    opens: formatHour(schedule.open),
    closes: formatHour(schedule.close),
  }));
}

export function organizationJsonLd(): JsonLdData {
  const branch = companyBranches[0];
  const logoUrl = absoluteUrl(brandLogoImage);
  const imageUrl = absoluteUrl(defaultOgImage);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${getSiteUrl()}/#organization`,
        name: companyName,
        url: getSiteUrl(),
        sameAs: companySocialProfiles,
        logo: logoUrl,
        image: imageUrl,
        email: companyContacts.email,
        telephone: companyContacts.phone,
        address: {
          "@type": "PostalAddress",
          addressLocality: "Бишкек",
          streetAddress: branch?.address ?? companyContacts.address,
          addressCountry: "KG",
        },
        contactPoint: {
          "@type": "ContactPoint",
          telephone: companyContacts.phone,
          contactType: "sales",
          areaServed: "KG",
          availableLanguage: ["ru"],
        },
        areaServed: [
          {
            "@type": "Country",
            name: "Кыргызстан",
          },
          {
            "@type": "City",
            name: "Бишкек",
          },
        ],
      },
      {
        "@type": "WebSite",
        "@id": `${getSiteUrl()}/#website`,
        name: companyName,
        url: getSiteUrl(),
        publisher: {
          "@id": `${getSiteUrl()}/#organization`,
        },
        inLanguage: "ru",
        potentialAction: {
          "@type": "SearchAction",
          target: `${getSiteUrl()}/catalog?q={search_term_string}`,
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": "SiteNavigationElement",
        "@id": `${getSiteUrl()}/#navigation`,
        name: primaryNavigation.map((item) => item.label),
        url: primaryNavigation.map((item) => absoluteUrl(item.href)),
      },
      ...companyBranches.map((companyBranch) => ({
        "@type": "HomeGoodsStore",
        "@id": `${getSiteUrl()}/#branch-${companyBranch.slug}`,
        name: `${companyName} — ${companyBranch.name}`,
        url: absoluteUrl("/contacts"),
        image: imageUrl,
        telephone: companyContacts.phone,
        email: companyContacts.email,
        priceRange: "сом",
        currenciesAccepted: "KGS",
        paymentAccepted: "Наличные, перевод",
        address: {
          "@type": "PostalAddress",
          addressLocality: "Бишкек",
          streetAddress: companyBranch.address,
          addressCountry: "KG",
        },
        openingHoursSpecification: openingHoursSpecification(companyBranch),
        hasMap: companyBranch.mapUrl,
        areaServed: {
          "@type": "City",
          name: "Бишкек",
        },
        parentOrganization: {
          "@id": `${getSiteUrl()}/#organization`,
        },
      })),
    ],
  };
}

export function breadcrumbJsonLd(
  items: Array<{ name: string; href: string }>,
): JsonLdData {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.href),
    })),
  };
}

export function productJsonLd(product: FeaturedProduct): JsonLdData {
  const description = normalizeText(
    product.description || product.summary,
    `${product.name} ${product.brand}`.trim(),
  );
  const images = (
    product.gallery.length > 0 ? product.gallery : [product.image]
  )
    .filter(Boolean)
    .map((image) => absoluteUrl(image));
  const data: JsonLdData = {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": canonicalUrl(`/product/${product.slug}`),
    name: product.name,
    description,
    sku: product.sku,
    image: images,
    url: canonicalUrl(`/product/${product.slug}`),
    category: product.categoryName,
    brand: product.brand
      ? {
          "@type": "Brand",
          name: product.brand,
        }
      : undefined,
  };

  if (typeof product.price === "number") {
    data.offers = {
      "@type": "Offer",
      url: canonicalUrl(`/product/${product.slug}`),
      priceCurrency: "KGS",
      price: product.price,
      availability: product.inStock
        ? "https://schema.org/InStock"
        : "https://schema.org/PreOrder",
      itemCondition: "https://schema.org/NewCondition",
      seller: {
        "@id": `${getSiteUrl()}/#organization`,
      },
    };
  }

  return data;
}

export function faqJsonLd(
  items: Array<{ question: string; answer: string }>,
): JsonLdData {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

export function collectionJsonLd({
  name,
  description,
  path,
  products,
}: {
  name: string;
  description: string;
  path: string;
  products: FeaturedProduct[];
}): JsonLdData {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    description,
    url: canonicalUrl(path),
    numberOfItems: products.length,
    itemListElement: products.slice(0, 24).map((product, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: canonicalUrl(`/product/${product.slug}`),
      name: product.name,
      image: product.image ? absoluteUrl(product.image) : undefined,
    })),
  };
}

export function categoryDescription(category: CatalogCategory) {
  return normalizeText(
    category.seoDescription || category.summary || category.description,
    `${category.name}: материалы Artisan, подбор, наличие и запрос цены.`,
  );
}

// Search engines demote titles that are bare keyword lists
// ("ЛДСП, бишкек, дешево, скидки, ...") or overlong, so such admin values
// fall back to the generated text. A real sentence with commas is kept.
function isKeywordList(value: string) {
  return (value.match(/,/g)?.length ?? 0) >= 3 && !/[.!?](\s|$)/u.test(value);
}

// Заголовок-набор слов для поисковика («ЛДСП Бишкек большой формат акция
// дешево выгодно») отпугивает и людей, и Google: такой не используем.
export function isSpammySeoTitle(value: string) {
  const words = value.split(/\s+/).filter(Boolean);
  return (
    /(^|\s)(дешево|дёшево|выгодно|недорого)(\s|$)/iu.test(value) ||
    (words.length >= 6 && !/[—–\-,.:|!?()]/u.test(value))
  );
}

function usableSeoTitle(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed &&
    trimmed.length <= 90 &&
    !isKeywordList(trimmed) &&
    !isSpammySeoTitle(trimmed)
    ? trimmed
    : "";
}

function usableSeoDescription(value?: string | null) {
  const trimmed = value?.trim();
  // Описание-набор слов («ЛДСП Бишкек большой формат акция дешево
  // выгодно») Google заменяет своим куском текста: берём сгенерированное.
  return trimmed && !isKeywordList(trimmed) && !isSpammySeoTitle(trimmed)
    ? trimmed
    : "";
}

export function categorySeoTitle(category: CatalogCategory) {
  return (
    usableSeoTitle(category.seoTitle) ||
    `${category.name} в Бишкеке — каталог, наличие и распил`
  );
}

export function categorySeoDescription(category: CatalogCategory) {
  const seoDescription = usableSeoDescription(category.seoDescription);
  const description =
    seoDescription && seoDescription !== usableSeoTitle(category.seoTitle)
      ? normalizeText(seoDescription, "")
      : `${normalizeText(category.summary || category.description, `${category.name}: материалы Artisan, подбор, наличие и запрос цены.`)} Подбор, консультация, заказ и услуги распила в ${localMarket}.`;

  return truncateText(description);
}

export function productDescription(product: FeaturedProduct) {
  return normalizeText(
    product.seoDescription || product.summary || product.description,
    `${product.name} ${product.brand}: характеристики, формат, наличие и запрос цены в Artisan.`,
  );
}

// «KÖPRÜ AKS:192MM РУЧКА ЧЕРНЫЙ МАТОВЫЙ» в выдаче выглядит как крик и
// хуже кликается. Русские слова капсом переводим в строчные, латиницу
// (артикулы, бренды) не трогаем, первую букву делаем заглавной.
const keptAbbreviations = new Set(["ЛДСП", "ДСП", "МДФ", "ХДФ", "ДВП", "ПВХ"]);

export function readableProductName(name: string) {
  const letters = name.match(/\p{L}/gu) ?? [];
  const upper = letters.filter(
    (ch) => ch === ch.toUpperCase() && ch !== ch.toLowerCase(),
  );

  if (letters.length < 6 || upper.length / letters.length < 0.7) {
    return name;
  }

  const lowered = name.replace(/[А-ЯЁ]+/gu, (word) =>
    keptAbbreviations.has(word) ? word : word.toLowerCase(),
  );
  return lowered.replace(/\p{L}/u, (ch) => ch.toUpperCase());
}

export function productSeoTitle(product: FeaturedProduct) {
  const seoTitle = usableSeoTitle(product.seoTitle);

  if (seoTitle) {
    return seoTitle;
  }

  const name = readableProductName(product.name);
  const full = [name, product.brand, product.categoryName]
    .filter(Boolean)
    .join(" — ");
  // Google показывает ~60 символов заголовка: длинное название — без раздела.
  const core =
    full.length > 62 ? [name, product.brand].filter(Boolean).join(" — ") : full;

  return `${core} в ${localMarket}`;
}

// Служебная приписка из карточек поставщика не должна быть первой фразой
// сниппета в Google.
function stripSupplierDisclaimer(value: string) {
  return value
    .replace(/^\s*обратите внимание[:!.]?[^.!?…]*[.!?…]?\s*/iu, "")
    .trim();
}

export function productSeoDescription(product: FeaturedProduct) {
  const seoDescription = usableSeoDescription(product.seoDescription);

  if (seoDescription) {
    return truncateText(seoDescription);
  }

  const base = normalizeText(
    stripSupplierDisclaimer(product.summary || product.description || ""),
    `${readableProductName(product.name)} ${product.brand}: характеристики, формат и наличие.`,
  );
  const conciseBase = sentencePreview(base);
  const separator = /[.!?…]$/u.test(conciseBase) ? " " : ". ";
  const commercialTail =
    typeof product.price === "number"
      ? `Цена ${new Intl.NumberFormat("ru-RU").format(product.price)} сом. Консультация, заказ и распил в ${localMarket}.`
      : `Запрос цены, наличие, консультация и распил в ${localMarket}.`;

  return truncateText(`${conciseBase}${separator}${commercialTail}`);
}

type BrandSeoInput = {
  name: string;
  sectionName: string;
  headline: string;
  overview: string;
};

export function brandSeoTitle(brand: BrandSeoInput) {
  return `${brand.name}: ${brand.sectionName} в Бишкеке`;
}

export function brandSeoDescription(brand: BrandSeoInput) {
  return truncateText(
    `${brand.headline} ${brand.overview} Каталог, подбор, наличие и консультация Artisan в ${localMarket}.`,
  );
}
