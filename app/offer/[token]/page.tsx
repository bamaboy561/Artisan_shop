import type { Metadata } from "next";
import { notFound } from "next/navigation";

import {
  offerIncludes,
  offerStatus,
  parseOfferLines,
} from "@/features/constructor/offer-data";
import { formatPrice } from "@/lib/commerce";
import { hasDatabaseUrl } from "@/lib/db";
import { getConstructorOffersEnabled } from "@/lib/server/constructor-offer-settings";
import { getPublicOffer } from "@/lib/server/constructor-offers";

import { decideOfferAction } from "./actions";
import { PrintButton } from "./print-button";

export const dynamic = "force-dynamic";

// Личная ссылка клиента мебельщика: в поиске ей делать нечего.
export const metadata: Metadata = {
  title: "Предложение по мебели",
  robots: { index: false, follow: false },
};

const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Asia/Bishkek",
});

const answers: Record<string, { tone: "ok" | "error"; text: string }> = {
  approved: { tone: "ok", text: "Спасибо! Мастер получил ваше согласование." },
  sent: { tone: "ok", text: "Замечания отправлены мастеру." },
  empty: { tone: "error", text: "Напишите, что поправить." },
  limit: { tone: "error", text: "Слишком много попыток, попробуйте позже." },
  closed: {
    tone: "error",
    text: "Это предложение уже нельзя согласовать: срок истёк, оно отозвано или есть новая версия.",
  },
  off: { tone: "error", text: "Предложение сейчас недоступно." },
};

const field =
  "w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-[15px] outline-none focus:border-stone-900";

export default async function OfferPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ answer?: string }>;
}) {
  const { token } = await params;
  const { answer } = await searchParams;
  if (!hasDatabaseUrl() || !(await getConstructorOffersEnabled())) notFound();
  const offer = await getPublicOffer(decodeURIComponent(token)).catch(
    () => null,
  );
  if (!offer) notFound();

  const status = offerStatus(offer);
  const lines = parseOfferLines(offer.lines);
  const includes = offerIncludes({
    percent: 0,
    work: offer.workPrice,
    assembly: offer.assemblyPrice,
    delivery: offer.deliveryPrice,
  });
  const notice = answer ? answers[answer] : undefined;
  const open = status === "active" || status === "changes";

  return (
    <main className="min-h-svh bg-stone-100 px-4 py-6 text-stone-900 sm:py-10 print:bg-white print:p-0">
      <article className="mx-auto max-w-3xl overflow-hidden rounded-3xl bg-white shadow-sm print:max-w-none print:rounded-none print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 px-5 py-5 sm:px-8">
          <div>
            <p className="text-xs font-semibold tracking-wide text-stone-500 uppercase">
              Предложение · версия {offer.version} от{" "}
              {dateFormatter.format(offer.createdAt)}
            </p>
            <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">
              {offer.title}
            </h1>
          </div>
          {offer.makerName || offer.makerPhone ? (
            <div className="text-sm leading-6 sm:text-right">
              {offer.makerName ? (
                <p className="font-semibold">{offer.makerName}</p>
              ) : null}
              {offer.makerPhone ? (
                <a
                  href={`tel:${offer.makerPhone.replace(/[^\d+]/g, "")}`}
                  className="text-stone-600 underline underline-offset-2"
                >
                  {offer.makerPhone}
                </a>
              ) : null}
            </div>
          ) : null}
        </header>

        {notice ? (
          <p
            className={`mx-5 mt-4 rounded-xl px-4 py-3 text-sm font-medium sm:mx-8 ${
              notice.tone === "ok"
                ? "bg-emerald-50 text-emerald-800"
                : "bg-red-50 text-red-700"
            }`}
            role="status"
          >
            {notice.text}
          </p>
        ) : null}

        {offer.imageUrl ? (
          // Картинка из 3D-конструктора, сохранённая в момент предложения.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={offer.imageUrl}
            alt={offer.title}
            className="block aspect-[4/3] w-full bg-stone-50 object-contain"
          />
        ) : null}

        <div className="grid gap-6 px-5 py-6 sm:px-8">
          {lines.length ? (
            <dl className="grid gap-x-6 gap-y-2 text-[15px] sm:grid-cols-[auto_1fr]">
              {lines.map((line, index) => (
                <div key={index} className="contents">
                  <dt className="text-stone-500">{line.label}</dt>
                  <dd className="font-medium">{line.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}

          <section className="rounded-2xl bg-stone-900 px-5 py-4 text-white">
            <p className="text-sm text-stone-300">Стоимость</p>
            <p className="text-3xl font-semibold">{formatPrice(offer.total)}</p>
            <p className="mt-1 text-sm text-stone-300">
              Входит: {includes.join(", ")}.
            </p>
            <p className="mt-1 text-sm text-stone-300">
              Предложение действует до {dateFormatter.format(offer.expiresAt)}
            </p>
          </section>

          {offer.note ? (
            <p className="text-[15px] leading-7 whitespace-pre-line">
              {offer.note}
            </p>
          ) : null}

          {status === "approved" ? (
            <p className="rounded-xl bg-emerald-50 px-4 py-3 text-[15px] text-emerald-900">
              ✓ Согласовано
              {offer.decisionName ? ` — ${offer.decisionName}` : ""}
              {offer.decidedAt
                ? `, ${dateFormatter.format(offer.decidedAt)}`
                : ""}
              .
            </p>
          ) : null}
          {status === "expired" ? (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-[15px] text-amber-900">
              Срок предложения истёк. Попросите мастера прислать новую версию.
            </p>
          ) : null}
          {status === "revoked" ? (
            <p className="rounded-xl bg-stone-100 px-4 py-3 text-[15px] text-stone-700">
              Мастер отозвал это предложение.
            </p>
          ) : null}
          {status === "changes" && offer.decisionComment ? (
            <p className="rounded-xl bg-stone-100 px-4 py-3 text-sm text-stone-700">
              Ваши замечания: «{offer.decisionComment}». Мастер пришлёт
              исправленную версию.
            </p>
          ) : null}

          {open ? (
            <div className="grid gap-4 sm:grid-cols-2 print:hidden">
              <form
                action={decideOfferAction}
                className="grid content-start gap-2 rounded-2xl border border-stone-200 p-4"
              >
                <input type="hidden" name="token" value={offer.token} />
                <input type="hidden" name="decision" value="approved" />
                <label className="grid gap-1 text-sm">
                  Ваше имя
                  <input name="name" maxLength={80} className={field} />
                </label>
                <button
                  type="submit"
                  className="mt-1 h-12 rounded-xl bg-emerald-700 text-[15px] font-semibold text-white hover:bg-emerald-800"
                >
                  Согласовать версию {offer.version}
                </button>
              </form>
              <form
                action={decideOfferAction}
                className="grid content-start gap-2 rounded-2xl border border-stone-200 p-4"
              >
                <input type="hidden" name="token" value={offer.token} />
                <input type="hidden" name="decision" value="changes" />
                <label className="grid gap-1 text-sm">
                  Что поправить
                  <textarea
                    name="comment"
                    rows={3}
                    maxLength={1000}
                    required
                    className={field}
                  />
                </label>
                <button
                  type="submit"
                  className="h-12 rounded-xl border border-stone-900 text-[15px] font-semibold hover:bg-stone-900 hover:text-white"
                >
                  Отправить замечания
                </button>
              </form>
            </div>
          ) : null}

          <div className="flex justify-end print:hidden">
            <PrintButton />
          </div>
        </div>
      </article>
    </main>
  );
}
