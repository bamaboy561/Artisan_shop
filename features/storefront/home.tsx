import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Drill, Ruler, Scissors } from "lucide-react";
import { getBrandProfiles } from "@/features/brands/data";
import {
  getPublicCategories,
  getFeaturedProducts,
  getPromotionalProducts,
} from "@/lib/server/catalog-public";
import { getCurrentFavoriteProductSlugs } from "@/lib/server/favorites";
import { getPublicProductsBySlugs } from "@/lib/server/catalog-public";
import { companyContacts } from "@/lib/site-config";
import { Intro } from "./intro";
import { StorefrontCard } from "./card";
import s from "./storefront.module.css";

const decorSlugs = [
  "agt-supra-mat-forest-green-zelenyy-les-3027",
  "agt-mdf-supra-mat-london-blues-london-goluboy-one",
  "agt-mdf-supra-mat-sahara-cream-one-8mm",
  "agt-mdf-supra-mat-pembe-papatya-rozovaya-romashka-double",
  "dub-komi-2-75-1-83-1086-ow",
  "dub-delano-seryy-2-75-1-83-4081-ow",
  "seryy-temnyy-2-75-1-83-171-vl",
  "s01-bezhevyy-grozovoy-e1-327",
  "extravert-ldsp-s01-bezhevyy-kashemirovyy-e1",
];
export async function StorefrontHome() {
  const [categories, featured, promotional, brands, favorites, decors] =
    await Promise.all([
      getPublicCategories(),
      getFeaturedProducts(4),
      getPromotionalProducts(4),
      getBrandProfiles(),
      getCurrentFavoriteProductSlugs(),
      getPublicProductsBySlugs(decorSlugs).catch(() => []),
    ]);
  const products = featured.length
    ? featured
    : brands.flatMap((brand) => brand.products.slice(0, 1)).slice(0, 4);
  return (
    <>
      <Intro
        categories={categories.map(({ slug, name }) => ({ slug, name }))}
        links={decorSlugs.map((slug) =>
          decors.some((p) => p.slug === slug) ? "/product/" + slug : "/catalog",
        )}
      />
      {promotional.length > 0 && (
        <section className={`${s.section} ${s.container}`}>
          <div className={s.sectionHeading}>
            <div>
              <h2>Акции</h2>
            </div>
          </div>
          <div className={s.homeProducts}>
            {promotional.map((product, index) => (
              <StorefrontCard
                key={product.slug}
                product={product}
                eager={index < 2}
                isFavorite={favorites.has(product.slug)}
                next="/"
              />
            ))}
          </div>
        </section>
      )}
      {products.length > 0 && (
        <section className={`${s.collectionBand}`}>
          <div className={`${s.container} ${s.section}`}>
            <div className={s.sectionHeading}>
              <div>
                <h2>Популярные материалы</h2>
              </div>
              <Link href="/catalog" className={s.textLink}>
                Смотреть всё <ArrowUpRight size={19} />
              </Link>
            </div>
            <div className={s.homeProducts}>
              {products.map((product) => (
                <StorefrontCard
                  key={product.slug}
                  product={product}
                  isFavorite={favorites.has(product.slug)}
                  next="/"
                />
              ))}
            </div>
          </div>
        </section>
      )}
      <section id="brands" className={`${s.container} ${s.section}`}>
        <div className={s.sectionHeading}>
          <div>
            <h2>Бренды на складе</h2>
          </div>
          <Link href="/brands" className={s.textLink}>
            Все бренды <ArrowUpRight size={19} />
          </Link>
        </div>
        <div className={s.brandRow}>
          {brands.map((brand) => (
            <Link
              key={brand.slug}
              href={brand.brandPageHref}
              title={`Товары ${brand.name}`}
            >
              <span>{brand.name}</span>
            </Link>
          ))}
        </div>
      </section>
      <section id="services" className={`${s.serviceBand}`}>
        <div className={`${s.container} ${s.serviceGrid}`}>
          <div className={s.serviceVisual}>
            <Image
              src="/storefront/interior-2.webp"
              alt="Мебель из декоров Extravert"
              fill
              unoptimized
              sizes="(max-width: 700px) 100vw, 50vw"
              className={s.cover}
            />
          </div>
          <div className={s.serviceText}>
            <h2>Распил, кромление и присадка в своём цехе</h2>
            <p>
              Пилим на немецких HOMAG и ALTENDORF, кромку клеим на PUR-клей.
              Пришлите размеры деталей или файл из Базиса, остальное сделаем мы.
            </p>
            <div className={s.serviceSteps}>
              <span>
                <Scissors size={22} />
                Распил
              </span>
              <span>
                <Ruler size={22} />
                Кромление
              </span>
              <span>
                <Drill size={22} />
                Присадка
              </span>
            </div>
            <Link href="/calculator" className={s.lightButton}>
              Рассчитать распил <ArrowUpRight size={21} />
            </Link>
          </div>
        </div>
      </section>
      <section className={`${s.container} ${s.contactBand}`}>
        <div>
          <h2>Не нашли нужный декор?</h2>
          <p>Напишите в WhatsApp, подскажем по наличию и срокам.</p>
        </div>
        <a
          href={companyContacts.whatsapp}
          target="_blank"
          rel="noreferrer"
          className={s.primaryButton}
        >
          Написать в WhatsApp <ArrowRight size={21} />
        </a>
      </section>
    </>
  );
}
