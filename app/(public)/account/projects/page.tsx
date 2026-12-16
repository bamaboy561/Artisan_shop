import Link from "next/link";

import { SetupState } from "@/components/admin/setup-state";
import { ButtonLink } from "@/components/ui/button-link";
import { SectionHeading } from "@/components/ui/section-heading";
import { DataTable } from "@/components/ui/table";
import { PRODUCT_LABELS } from "@/features/constructor/project-data";
import { hasDatabaseUrl } from "@/lib/db";
import { requestStatusLabels } from "@/features/admin/operations-filters";
import { isModelFileName } from "@/features/bazis/model-file";
import {
  getAccountProjectFiles,
  getAccountUser,
} from "@/lib/server/account-data";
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

  const [projects, offersEnabled, projectFiles] = await Promise.all([
    listConstructorProjects(user.id),
    getConstructorOffersEnabled(),
    getAccountProjectFiles(user.id).catch((error) => {
      console.error("[account:project-files]", error);
      return [];
    }),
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

  // Проекты, приложенные к заявкам: Базис открывается макетом и сборкой,
  // SketchUp/PRO100 — 3D-моделью, остальное — скачать.
  const fileRows = projectFiles.map((file) => {
    const requestLabel = file.request.number ?? file.request.id.slice(0, 8);
    const isBazis = /\.b3d$/i.test(file.fileName);
    const isModel = isModelFileName(file.fileName);
    const viewHref = isBazis
      ? `/account/requests/${file.request.id}/bazis/${file.id}`
      : isModel
        ? `/account/requests/${file.request.id}/model/${file.id}`
        : null;
    return {
      project: (
        <div className="space-y-1">
          {viewHref ? (
            <Link
              href={viewHref}
              className="font-semibold [overflow-wrap:anywhere] text-[var(--foreground)] transition hover:text-[var(--accent)]"
            >
              {file.fileName}
            </Link>
          ) : (
            <p className="font-semibold [overflow-wrap:anywhere] text-[var(--foreground)]">
              {file.fileName}
            </p>
          )}
          <p className="text-xs text-[var(--muted)]">
            {isBazis
              ? "Проект Базиса"
              : isModel
                ? "3D-модель (SketchUp, PRO100 и др.)"
                : /\.sto$/i.test(file.fileName)
                  ? "Проект PRO100"
                  : "Проект GibLab"}
          </p>
        </div>
      ),
      request: (
        <div className="space-y-1">
          <p className="font-medium">Заявка {requestLabel}</p>
          <p className="text-xs text-[var(--muted)]">
            {requestStatusLabels[file.request.status]}
          </p>
        </div>
      ),
      updated: dateFormatter.format(file.createdAt),
      actions: (
        <div className="flex flex-wrap items-center gap-2">
          {viewHref ? (
            <Link href={viewHref} className={actionButton}>
              {isBazis ? "Макет и сборка" : "Посмотреть 3D"}
            </Link>
          ) : null}
          <a
            href={file.fileUrl}
            target="_blank"
            rel="noreferrer"
            className={actionButton}
          >
            Скачать
          </a>
        </div>
      ),
    };
  });

  return (
    <div className="space-y-4">
      <section className="surface-glow rounded-[24px] border border-[color:var(--line)] bg-[var(--surface-strong)] p-6 sm:p-8">
        <SectionHeading
          title="Мои проекты"
          description="Все ваши проекты в одном месте: шкафы и кухни из конструктора и файлы Базиса, SketchUp и PRO100 из ваших заявок — в том числе отправленных без входа с вашим номером телефона или почтой."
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

      <DataTable
        columns={[
          { key: "project", label: "Проект из заявки" },
          { key: "request", label: "Заявка" },
          { key: "updated", label: "Загружен" },
          { key: "actions", label: "" },
        ]}
        rows={fileRows}
        caption="Проекты из заявок"
        emptyMessage="Здесь появятся проекты Базиса, SketchUp и PRO100, которые вы прикладываете к заявкам на распил."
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
