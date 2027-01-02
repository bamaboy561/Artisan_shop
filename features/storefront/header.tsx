"use client";

/* eslint-disable @next/next/no-html-link-for-pages,@next/next/no-img-element */
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  Heart,
  House,
  LayoutGrid,
  MapPin,
  Phone,
  ShoppingCart,
  Scissors,
  UserRound,
} from "lucide-react";
import { useSyncExternalStore } from "react";
import { resolveSeason, type SeasonMode } from "@/lib/season";
import { useCart } from "@/components/providers/cart-provider";
import { companyContacts } from "@/lib/site-config";
import { LiveSearch } from "./live-search";
import { SeasonGarland, SeasonHat, SeasonSnow } from "./season";
import seasonStyles from "./season.module.css";
import "./showroom.css";
import { Navigation } from "./navigation";
const root = "";

export function StorefrontHeader({
  categories,
  seasonMode = "off",
}: {
  categories: { slug: string; name: string }[];
  seasonMode?: SeasonMode;
}) {
  // Даты считаем в браузере: страницы вроде /contacts собираются заранее
  // и кэшируются, иначе «само по датам» не включилось бы 1 декабря.
  const greeting = useSyncExternalStore(
    subscribeNever,
    () => resolveSeason(seasonMode)?.greeting ?? "",
    () => "",
  );
  const season = greeting ? { greeting } : null;

  const { itemCount: count } = useCart();
  const pathname = usePathname(),
    page = pathname.split("/")[1];
  const priority = [
    "mdf",
    "ldsp",
    "furnitura",
    "hpl-compact-plita",
    "organizaciya-kuhni",
  ];
  const rank = (s: string) =>
    priority.includes(s) ? priority.indexOf(s) : 100;
  return (
    <>
      {season && (
        <div className={seasonStyles.greetingStrip}>
          <span className={seasonStyles.greeting}>{season.greeting}</span>
        </div>
      )}
      <div className="az-shop">
        <div className="bar">
          <div className="wrap row">
            <a href={root + "/contacts"}>
              <MapPin />
              Бишкек, Кулатова 3/1
            </a>
            <span>{companyContacts.hours}</span>
            <a className="cutTop" href={root + "/calculator"}>
              <Scissors />
              Расчёт распила <ArrowUpRight />
            </a>
            <a href="/interiors">Интерьеры</a>
            <a href={root + "/konstruktor"}>
              Конструктор мебели <ArrowUpRight />
            </a>
            <a href={"tel:" + companyContacts.phoneTel}>
              <Phone />
              {companyContacts.phone}
            </a>
          </div>
        </div>
        <div className="mast">
          <header className="wrap row">
            <a
              href="/"
              aria-label="Artisan"
              className={season ? seasonStyles.hatHost : undefined}
            >
              {season && <SeasonHat />}
              <img
                className="logo"
                src="/brand/artisan-logo-horizontal.svg"
                alt="Artisan"
              />
            </a>
            <a
              className="cta desktop"
              aria-current={page === "catalog"}
              href="/catalog"
            >
              <LayoutGrid />
              Каталог
            </a>
            <div className="az-search">
              <LiveSearch key={pathname} onNavigate={() => {}} />
            </div>{" "}
            <nav aria-label="Основная навигация">
              <a className="mobile" aria-current={!page} href="/">
                <House />
                Главная
              </a>
              <a
                className="mobile"
                aria-current={
                  page === "catalog" || page === "product" || page === "search"
                }
                href="/catalog"
              >
                <LayoutGrid />
                Каталог
              </a>
              <a
                aria-current={pathname === "/account/favorites"}
                href="/account/favorites"
              >
                <Heart />
                Избранное
              </a>
              <a href={root + "/account"}>
                <UserRound />
                Кабинет
              </a>
              <a aria-current={page === "cart"} href="/cart">
                <ShoppingCart />
                Корзина{count > 0 && <i>{count}</i>}
              </a>
            </nav>
            <a className="mobile" href={root + "/calculator"}>
              <Scissors />
              Распил
            </a>
          </header>
        </div>
        <Navigation
          categories={[...categories].sort(
            (a, b) => rank(a.slug) - rank(b.slug),
          )}
        />
      </div>
      {season && <SeasonGarland />}
      {season && pathname === "/" && <SeasonSnow />}
    </>
  );
}
function subscribeNever() {
  return () => {};
}
