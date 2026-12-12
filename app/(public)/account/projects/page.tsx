import Link from "next/link";

import { SetupState } from "@/components/admin/setup-state";
import { ButtonLink } from "@/components/ui/button-link";
import { SectionHeading } from "@/components/ui/section-heading";
import { DataTable } from "@/components/ui/table";
import { PRODUCT_LABELS } from "@/features/constructor/project-data";
import { hasDatabaseUrl } from "@/lib/db";
import { getAccountUser } from "@/lib/server/account-data";
import { listConstructorProjects } from "@/lib/server/constructor-projects";
import { getConstructorOffersEnabled } from "@/lib/server/constructor-offer-settings";
import { listConstructorOffers } from "@/lib/server/constructor-offers";
import {
  OFFER_STATUS_LABELS,
  offerStatus,
} from "@/features/constructor/offer-data";
import { formatPrice } from "@/lib/commerce";

import {
  deleteConstructorProjectAction,
  duplicateConstructorProjectAction,
  revokeConstructorOfferAction,
} from "./actions";

export const dynamic = "force-dynamic";

const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Bishkek",
});

const actionButton =
  "inline-flex h-9 items-center rounded-full border border-[color:var(--line)] px-3 text-[13px] font-medium text-[var(--foreground)] transition hover:border-[var(--foreground)]";

export default async function AccountProjectsPage() {
  if (!hasDatabaseUrl()) {
    return (
      <SetupState
        title="Проекты станут рабочими после подключения базы данных"
        description="Здесь будут храниться шкафы и кухни, собранные в конструкторе."
        steps={[
          "Добавьте DATABASE_URL в .env.",
          "Примените Prisma-схему через prisma db push.",
        ]}
      />
    );
  }

  const user = await getAccountUser();

  if (!user) {
    return null;
  }

  const [projects, offersEnabled] = await Promise.all([
    listConstructorProjects(user.id),
    getConstructorOffersEnabled(),
  ]);
  const offers = offersEnabled
    ? await listConstructorOffers(user.id).catch(() => [])
    : [];
  const offerTone: Record<string, string> = {
    active: "bg-amber-50 text-amber-800",
    approved: "bg-emerald-50 text-emerald-800",
    changes: "bg-red-50 text-red-700",
    expired: "bg-stone-100 text-stone-600",
    revoked: "bg-stone-100 text-stone-600",
  };
  const offerRows = offers.map((offer) => {
    const status = offerStatus(offer);
    return {
      offer: (
        <div className="space-y-1">
          <Link
            href={`/offer/${offer.token}`}
            target="_blank"
            className="font-semibold text-[var(--foreground)] transition hover:text-[var(--accent)]"
          >
            {offer.title} · версия {offer.version}
          </Link>
          {offer.project ? (
            <p className="text-xs text-[var(--muted)]">
              Проект «{offer.project.name}»
            </p>
          ) : null}
          {offer.decisionComment ? (
            <p className="text-xs leading-4 [overflow-wrap:anywhere] text-red-700">
              {offer.decisionName ? `${offer.decisionName}: ` : ""}«
              {offer.decisionComment}»
            </p>
          ) : null}
        </div>
      ),
      price: (
        <div className="space-y-0.5 whitespace-nowrap">
          <p className="font-semibold">{formatPrice(offer.total)}</p>
          {offer.basePrice ? (
            <p className="text-xs text-[var(--muted)]">
              детали ≈ {formatPrice(offer.basePrice)}
            </p>
          ) : null}
        </div>
      ),
      status: (
        <span
          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${offerTone[status]}`}
        >
          {OFFER_STATUS_LABELS[status]}
          {status === "approved" && offer.decisionName
            ? ` (${offer.decisionName})`
            : ""}
        </span>
      ),
      actions:
        status === "active" || status === "changes" ? (
          <form action={revokeConstructorOfferAction}>
            <input type="hidden" name="offerId" value={offer.id} />
            <button type="submit" className={actionButton}>
              Отозвать
            </button>
          </form>
        ) : null,
    };
  });

  const rows = projects.map((project) => {
    const href = `/konstruktor?project=${project.id}`;
    return {
      project: (
        <div className="space-y-1">
          <Link
            href={href}
            className="font-semibold text-[var(--foreground)] transition hover:text-[var(--accent)]"
          >
            {project.name}
          </Link>
          {project.summary ? (
            <p className="text-xs leading-4 [overflow-wrap:anywhere] text-[var(--muted)]">
              {project.summary}
            </p>
          ) : null}
        </div>
      ),
      product:
        PRODUCT_LABELS[project.product as keyof typeof PRODUCT_LABELS] ??
        project.product,
      updated: dateFormatter.format(project.updatedAt),
      actions: (
        <div className="flex flex-wrap items-center gap-2">
          <Link href={href} className={actionButton}>
            Открыть
          </Link>
          <form action={duplicateConstructorProjectAction}>
            <input type="hidden" name="projectId" value={project.id} />
            <button type="submit" className={actionButton}>
              Копия
            </button>
          </form>
          {/* Удаление — со вторым нажатием прямо на странице. */}
          <details className="group relative">
            <summary
              className={`${actionButton} cursor-pointer list-none text-red-700 [&::-webkit-details-marker]:hidden`}
            >
              Удалить
            </summary>
            <form
              action={deleteConstructorProjectAction}
              className="mt-2 grid gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-[13px] text-red-800"
            >
              <input type="hidden" name="projectId" value={project.id} />
              Удалить «{project.name}» насовсем?
              <button
                type="submit"
                className="inline-flex h-9 items-center justify-center rounded-full bg-red-700 px-3 font-medium text-white"
              >
                Да, удалить
              </button>
            </form>
          </details>
        </div>
      ),
    };
  });

  return (
    <div className="space-y-4">
      <section className="surface-glow rounded-[24px] border border-[color:var(--line)] bg-[var(--surface-strong)] p-6 sm:p-8">
        <SectionHeading
          title="Мои проекты"
          description="Шкафы и кухни, сохранённые в конструкторе. Откройте проект, чтобы продолжить, поправить размеры или отправить в распил. «Копия» — чтобы сделать похожий заказ, не трогая первый."
          titleClassName="text-2xl sm:text-3xl"
          descriptionClassName="max-w-2xl text-sm leading-7"
        />
      </section>

      <DataTable
        columns={[
          { key: "project", label: "Проект" },
          { key: "product", label: "Что" },
          { key: "updated", label: "Изменён" },
          { key: "actions", label: "" },
        ]}
        rows={rows}
        caption="Проекты конструктора"
        emptyMessage="Пока нет сохранённых проектов. Соберите шкаф или кухню в конструкторе и на шаге «Итог» нажмите «Сохранить в мои проекты»."
      />

      {offersEnabled && offerRows.length > 0 ? (
        <DataTable
          columns={[
            { key: "offer", label: "Предложение клиенту" },
            { key: "price", label: "Цена клиенту" },
            { key: "status", label: "Ответ" },
            { key: "actions", label: "" },
          ]}
          rows={offerRows}
          caption="Предложения клиентам"
          emptyMessage=""
        />
      ) : null}

      <div className="flex justify-start">
        <ButtonLink href="/konstruktor" variant="secondary">
          Открыть конструктор
        </ButtonLink>
      </div>
    </div>
  );
}
