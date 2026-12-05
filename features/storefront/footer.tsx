import Link from "next/link";
import { ArrowUpRight, MapPin } from "lucide-react";
import { ArtisanLogo } from "@/components/brand/artisan-logo";
import { companyContacts } from "@/lib/site-config";
import s from "./storefront.module.css";

export function StorefrontFooter() {
  return (
    <footer className={s.footer}>
      <div className={s.container}>
        <div>
          <Link href="/" className={s.wordmark} aria-label="Artisan, главная">
            <ArtisanLogo className={s.logo} variant="horizontal" />
          </Link>
          <p>Материалы. Фурнитура. Возможности.</p>
          {/* Ссылки на главные разделы и услуги с каждой страницы: по ним
              поисковик находит страницы под запросы «распил лдсп» и т. п. */}
          <nav className={s.footerLinks} aria-label="Разделы и услуги">
            <Link href="/catalog/ldsp">ЛДСП</Link>
            <Link href="/catalog/mdf">МДФ</Link>
            <Link href="/catalog/kromka">Кромка</Link>
            <Link href="/catalog/furnitura">Фурнитура</Link>
            <Link href="/catalog/stoleshnicy">Столешницы</Link>
            <Link href="/services/raspil-ldsp">Распил ЛДСП</Link>
            <Link href="/services/kromlenie">Кромление</Link>
            <Link href="/services/prisadka">Присадка</Link>
            <Link href="/konstruktor">Конструктор мебели</Link>
          </nav>
          <div className={s.footerLinks}>
            <Link href="/about">О компании</Link>
            <Link href="/contacts">Контакты</Link>
            <Link href="/privacy">Конфиденциальность</Link>
          </div>
        </div>
        <div>
          <p>
            <MapPin size={16} />
            {companyContacts.address}
          </p>
          <a href={`tel:${companyContacts.phoneTel}`}>
            {companyContacts.phone}
          </a>
          <p>{companyContacts.hours}</p>
        </div>
        <a
          href={companyContacts.whatsapp}
          target="_blank"
          rel="noreferrer"
          className={s.textLink}
        >
          Написать в WhatsApp <ArrowUpRight size={18} />
        </a>
      </div>
    </footer>
  );
}
