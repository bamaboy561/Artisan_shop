import Image from "next/image";
import Link from "next/link";
import { ArrowDown } from "lucide-react";

import { ServiceRequestForm } from "@/components/services/service-request-form";
import { StructuredData } from "@/components/seo/structured-data";
import { ButtonLink } from "@/components/ui/button-link";
import {
  type ServiceLanding,
  serviceLandingList,
} from "@/features/services/service-landings";
import { getSiteCuttingPrices } from "@/lib/server/cutting-pricing";
import {
  breadcrumbJsonLd,
  canonicalUrl,
  faqJsonLd,
  getSiteUrl,
  type JsonLdData,
} from "@/lib/seo";

function serviceJsonLd(
  landing: ServiceLanding,
  rows: Array<{ label: string; value: string }>,
): JsonLdData {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    "@id": `${canonicalUrl(`/services/${landing.slug}`)}#service`,
    name: landing.h1,
    serviceType: landing.name,
    description: landing.description,
    url: canonicalUrl(`/services/${landing.slug}`),
    provider: { "@id": `${getSiteUrl()}/#organization` },
    areaServed: { "@type": "City", name: "Бишкек" },
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: `Цены: ${landing.name}`,
      itemListElement: rows.map((row) => ({
        "@type": "Offer",
        name: row.label,
        description: row.value,
        priceCurrency: "KGS",
        price: Number(row.value.replace(/[^\d]/g, "")),
      })),
    },
  };
}

// Страница одной услуги: что делаем, цены из «Цен на сайте», как
// заказать, вопросы и форма заявки. Тексты — в service-landings.ts.
export async function ServiceLandingPage({
  landing,
}: {
  landing: ServiceLanding;
}) {
  const prices = await getSiteCuttingPrices();
  const rows = landing.priceRows(prices);
  const otherServices = serviceLandingList.filter(
    (item) => item.slug !== landing.slug,
  );

  return (
    <div>
      <StructuredData
        data={[
          serviceJsonLd(landing, rows),
          faqJsonLd(landing.faq),
          breadcrumbJsonLd([
            { name: "Главная", href: "/" },
            { name: "Услуги", href: "/services" },
            { name: landing.name, href: `/services/${landing.slug}` },
          ]),
        ]}
      />
      <section className="bg-[radial-gradient(ellipse_70%_80%_at_72%_40%,#fbf8f2_0%,#f4eee4_50%,#efe8dc_100%)]">
        <div className="mx-auto max-w-[1500px] px-4 pt-6 sm:px-8 lg:px-10">
          <nav
            aria-label="Хлебные крошки"
            className="flex flex-wrap gap-1.5 text-[13px] text-[#6e6b63]"
          >
            <Link href="/" className="hover:text-[#1b1c19]">
              Главная
            </Link>
            <span>/</span>
            <Link href="/services" className="hover:text-[#1b1c19]">
              Услуги
            </Link>
            <span>/</span>
            <span className="text-[#1b1c19]">{landing.name}</span>
          </nav>
        </div>
        <div className="mx-auto grid max-w-[1500px] gap-8 px-4 pt-6 pb-10 sm:px-8 sm:pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:items-center lg:gap-14 lg:px-10 lg:pb-14">
          <div>
            <h1 className="max-w-[18ch] text-[clamp(34px,4.4vw,62px)] leading-[1.02] font-medium tracking-[-0.03em] text-balance text-[#1b1c19]">
              {landing.h1}
            </h1>
            <p className="mt-5 max-w-[36rem] text-[17px] leading-[1.6] text-[#6e6b63]">
              {landing.lead}
            </p>
            <div className="mt-7 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
              <ButtonLink
                href="/calculator"
                variant="contrast"
                className="min-h-[52px] w-full px-6 sm:w-auto"
              >
                Рассчитать онлайн
              </ButtonLink>
              <a
                href="#service-request"
                className="inline-flex items-center gap-1.5 self-start border-b border-[#1b1c1959] pb-0.5 text-sm font-semibold text-[#1b1c19] transition hover:border-[#1b1c19]"
              >
                Отправить файл менеджеру <ArrowDown className="size-3.5" />
              </a>
            </div>
          </div>
          <div className="relative aspect-[4/3] overflow-hidden rounded-[20px] lg:aspect-[5/4]">
            <Image
              src={landing.image.src}
              alt={landing.image.alt}
              fill
              priority
              unoptimized
              sizes="(max-width: 1024px) 100vw, 45vw"
              className="object-cover"
            />
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-[1500px] gap-10 px-4 py-12 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16 lg:px-10">
        <div>
          <h2 className="text-[26px] leading-tight font-medium tracking-[-0.02em] sm:text-[32px]">
            Цены
          </h2>
          <table className="mt-6 w-full border-collapse text-[15px]">
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-b border-[#e3ddd2]">
                  <th
                    scope="row"
                    className="py-3 pr-4 text-left font-normal text-[#1b1c19]"
                  >
                    {row.label}
                  </th>
                  <td className="py-3 text-right font-semibold whitespace-nowrap tabular-nums">
                    {row.value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-4 text-[13px] leading-5 text-[#6e6b63]">
            Цены для заказа через сайт. Точную сумму покажет калькулятор, а
            менеджер подтвердит её перед запуском.
          </p>
        </div>
        <div className="grid gap-x-8 gap-y-7 sm:grid-cols-2">
          {landing.points.map((point) => (
            <article
              key={point.title}
              className="border-t border-[#1b1c19] pt-4"
            >
              <h3 className="text-lg font-semibold">{point.title}</h3>
              <p className="mt-2 text-[15px] leading-6 text-[#6e6b63]">
                {point.text}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-[900px] space-y-10 px-4 pb-12 sm:px-8 sm:pb-16">
        {landing.sections.map((section) => (
          <div key={section.heading}>
            <h2 className="text-[24px] leading-tight font-medium tracking-[-0.02em] sm:text-[28px]">
              {section.heading}
            </h2>
            {section.paragraphs.map((paragraph) => (
              <p
                key={paragraph.slice(0, 32)}
                className="mt-4 text-[16px] leading-[1.7] text-[#4a4842]"
              >
                {paragraph}
              </p>
            ))}
          </div>
        ))}

        <div>
          <h2 className="text-[24px] leading-tight font-medium tracking-[-0.02em] sm:text-[28px]">
            Частые вопросы
          </h2>
          <div className="mt-4">
            {landing.faq.map((item) => (
              <details
                key={item.question}
                className="border-b border-[#e3ddd2] py-1"
              >
                <summary className="cursor-pointer py-3 text-[16px] font-medium text-[#1b1c19]">
                  {item.question}
                </summary>
                <p className="pb-4 text-[15px] leading-[1.65] text-[#4a4842]">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <h2 className="text-lg font-semibold">Материалы</h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {landing.relatedCategories.map((category) => (
                <li key={category.href}>
                  <Link
                    href={category.href}
                    className="inline-flex rounded-full border border-[#d8d1c4] px-4 py-2 text-sm hover:border-[#1b1c19]"
                  >
                    {category.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-lg font-semibold">Другие услуги</h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {otherServices.map((item) => (
                <li key={item.slug}>
                  <Link
                    href={`/services/${item.slug}`}
                    className="inline-flex rounded-full border border-[#d8d1c4] px-4 py-2 text-sm hover:border-[#1b1c19]"
                  >
                    {item.name}
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  href="/konstruktor"
                  className="inline-flex rounded-full border border-[#d8d1c4] px-4 py-2 text-sm hover:border-[#1b1c19]"
                >
                  Конструктор мебели
                </Link>
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section
        id="service-request"
        className="scroll-mt-24 px-4 py-12 sm:px-8 sm:py-16 lg:px-10"
      >
        <div className="mx-auto max-w-[1100px]">
          <ServiceRequestForm />
        </div>
      </section>
    </div>
  );
}
