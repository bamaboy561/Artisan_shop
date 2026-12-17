import { isModelFileName } from "@/features/bazis/model-file";
import { formatPrice } from "@/lib/commerce";
import Link from "next/link";

import { SetupState } from "@/components/admin/setup-state";
import { StatusBadge } from "@/components/admin/status-badge";
import { AdminSubmitButton } from "@/components/admin/admin-submit-button";
import { ClientOperationTimeline } from "@/components/account/client-operation-timeline";
import { CuttingProgress } from "@/components/cutting/cutting-progress";
import { CuttingQuoteLines } from "@/components/cutting/cutting-quote-lines";
import { Input } from "@/components/ui/input";
import { SectionHeading } from "@/components/ui/section-heading";
import { DataTable } from "@/components/ui/table";
import {
  RequestFileKind,
  RequestStatus,
  RequestType,
} from "@/generated/prisma";
import {
  requestStatusLabels,
  requestTypeLabels,
} from "@/features/admin/operations-filters";
import { hasDatabaseUrl } from "@/lib/db";
import { getAccountRequests, getAccountUser } from "@/lib/server/account-data";
import { getCuttingRequestQuote } from "@/lib/server/cutting-pricing";
import { uploadAccountRequestFilesAction } from "@/app/(public)/account/requests/actions";
import { withBazisAccept } from "@/lib/bazis-file";
import { companyContacts } from "@/lib/site-config";
import {
  clientPhoneOf,
  isClientPhoneVerified,
} from "@/lib/server/guest-client-link";

export const dynamic = "force-dynamic";

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Asia/Bishkek",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

function formatBudget(value: number | null) {
  if (value === null) {
    return "По расчету";
  }

  return formatPrice(value);
}

const requestUploadStatuses = new Set<RequestStatus>([
  RequestStatus.NEW,
  RequestStatus.IN_REVIEW,
  RequestStatus.QUOTE_SENT,
  RequestStatus.WAITING_FOR_CLIENT,
  RequestStatus.IN_PROGRESS,
]);

export default async function AccountRequestsPage({
  searchParams,
}: {
  searchParams?: Promise<{ upload?: string }>;
}) {
  const uploadNotice = (await searchParams)?.upload;

  if (!hasDatabaseUrl()) {
    return (
      <SetupState
        title="Заявки появятся после подключения базы данных"
        description="Раздел покажет запросы цены, сервисные обращения и работу менеджера по каждой заявке."
        steps={[
          "Добавьте DATABASE_URL в .env.",
          "Примените Prisma-схему через prisma db push или prisma migrate dev.",
          "После первой реальной заявки история появится здесь автоматически.",
        ]}
      />
    );
  }

  const user = await getAccountUser();

  if (!user) {
    return null;
  }

  const requests = await getAccountRequests(user.id);
  // Счёт по строкам — только если он сходится с «Итогом» заявки
  // (сумму, введённую менеджером вручную, не расписываем).
  const quotes = new Map(
    await Promise.all(
      requests
        .filter(
          (request) =>
            request.type === RequestType.CUTTING_SERVICE &&
            request.quotedTotal != null,
        )
        .map(
          async (request) =>
            [
              request.id,
              (await getCuttingRequestQuote(request))?.quote,
            ] as const,
        ),
    ),
  );

  const rows = requests.map((request) => {
    // Файл GibLab, который калькулятор сам прикладывает к заявке, — для
    // цеха: в нём деталировка и присадка, клиенту его не показываем.
    const clientFiles = request.files.filter(
      (file) =>
        file.kind === RequestFileKind.CLIENT_UPLOAD &&
        !/(^artisan-giblab-.*|-giblab)\.project$/i.test(file.fileName),
    );
    const resultFiles = request.files.filter(
      (file) => file.kind === RequestFileKind.MANAGER_RESULT,
    );
    const canUploadFiles = requestUploadStatuses.has(request.status);

    return {
      request: (
        <div className="space-y-1">
          <p className="font-semibold text-[var(--foreground)]">
            {request.number ?? request.id.slice(0, 8)}
          </p>
          <p className="text-xs text-[var(--muted)]">
            {formatDate(request.createdAt)}
          </p>
        </div>
      ),
      service: (
        <div className="space-y-1">
          <p>{request.subject}</p>
          <p className="text-xs text-[var(--muted)]">
            {requestTypeLabels[request.type]}
          </p>
        </div>
      ),
      clientFiles: (
        <div className="space-y-3">
          {clientFiles.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {clientFiles.map((file) => (
                <a
                  key={file.id}
                  href={file.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 py-1 text-xs font-medium text-[var(--foreground)] transition hover:border-[color:var(--foreground)]"
                >
                  {file.fileName}
                </a>
              ))}
              {clientFiles
                .filter((file) => /\.b3d$/i.test(file.fileName))
                .map((file) => (
                  <Link
                    key={`bazis-${file.id}`}
                    href={`/account/requests/${request.id}/bazis/${file.id}`}
                    className="rounded-full bg-[var(--foreground)] px-3 py-1 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent)]"
                  >
                    Посмотреть макет
                  </Link>
                ))}
              {clientFiles
                .filter((file) => isModelFileName(file.fileName))
                .map((file) => (
                  <Link
                    key={`model-${file.id}`}
                    href={`/account/requests/${request.id}/model/${file.id}`}
                    className="rounded-full bg-[var(--foreground)] px-3 py-1 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent)]"
                  >
                    Посмотреть 3D-модель
                  </Link>
                ))}
            </div>
          ) : (
            <p className="text-sm text-[var(--muted)]">Файлы не загружены.</p>
          )}
          {canUploadFiles ? (
            <form
              action={uploadAccountRequestFilesAction}
              encType="multipart/form-data"
              className="grid gap-2"
            >
              <input type="hidden" name="requestId" value={request.id} />
              <Input
                name="files"
                type="file"
                multiple
                accept={withBazisAccept(
                  ".pdf,.xls,.xlsx,.csv,.zip,.rar,.jpg,.jpeg,.png,.webp,.dwg,.dxf,.project,.b3d,.skp,.obj,.mtl,.dae,.3ds,.fbx,.glb,.gltf",
                )}
                className="h-auto py-2 text-xs"
              />
              <AdminSubmitButton
                type="submit"
                variant="secondary"
                size="sm"
                idleLabel="Добавить файл"
                pendingLabel="Загружаем..."
              />
            </form>
          ) : (
            <p className="text-xs text-[var(--muted)]">
              Загрузка закрыта после завершения заявки.
            </p>
          )}
        </div>
      ),
      status: (
        <div className="space-y-2">
          <StatusBadge tone="warning">
            {requestStatusLabels[request.status]}
          </StatusBadge>
          <p className="text-xs text-[var(--muted)]">
            Итог: {formatBudget(request.quotedTotal)}
          </p>
          {(() => {
            const quote = quotes.get(request.id);
            return quote && quote.total === request.quotedTotal ? (
              <details className="max-w-xs">
                <summary className="cursor-pointer text-xs font-semibold text-[var(--foreground)] underline">
                  Из чего сумма
                </summary>
                <div className="mt-2">
                  <CuttingQuoteLines quote={quote} compact />
                </div>
              </details>
            ) : null;
          })()}
        </div>
      ),
      production:
        request.type === RequestType.CUTTING_SERVICE ? (
          <CuttingProgress
            stage={request.cuttingStage}
            pickupCell={request.cuttingPickupCell}
            updatedAt={request.cuttingStageUpdatedAt}
            compact
          />
        ) : (
          <p className="text-sm text-[var(--muted)]">
            Для этой заявки производственный трекинг не требуется.
          </p>
        ),
      result: (
        <div className="space-y-2">
          {request.productionComment ? (
            <p className="max-w-sm text-sm leading-6 text-[var(--foreground)]">
              {request.productionComment}
            </p>
          ) : (
            <p className="text-sm text-[var(--muted)]">
              Результат появится после расчета.
            </p>
          )}
          {resultFiles.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {resultFiles.map((file) => (
                <a
                  key={file.id}
                  href={file.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full border border-[color:var(--line)] bg-[var(--surface-strong)] px-3 py-1 text-xs font-medium text-[var(--foreground)] transition hover:border-[color:var(--foreground)]"
                >
                  {file.fileName}
                </a>
              ))}
            </div>
          ) : null}
          {request.managerNotes.length > 0 ? (
            <p className="text-xs leading-5 text-[var(--muted)]">
              {request.managerNotes[0]?.body}
            </p>
          ) : null}
        </div>
      ),
      history: (
        <ClientOperationTimeline
          events={request.history}
          emptyMessage="История появится после обработки заявки."
        />
      ),
      manager: (
        <div className="space-y-1">
          <p>
            {[request.manager?.firstName, request.manager?.lastName]
              .filter(Boolean)
              .join(" ") || "Без менеджера"}
          </p>
          <p className="text-xs text-[var(--muted)]">
            {request.manager?.email ?? "Назначение появится после обработки"}
          </p>
        </div>
      ),
    };
  });

  return (
    <div className="space-y-4">
      {uploadNotice === "limit" ? (
        <div className="border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          Файлы не добавлены: за один раз можно до 10 файлов, каждый до 100 МБ.
          Большой проект разделите на части или отправьте менеджеру.
        </div>
      ) : null}
      <section className="surface-glow rounded-[24px] border border-[color:var(--line)] bg-[var(--surface-strong)] p-6 sm:p-8">
        <SectionHeading
          title="Мои заявки"
          description="Все сервисные обращения, запросы цены и ответы команды Artisan в одном месте."
          titleClassName="text-2xl sm:text-3xl"
          descriptionClassName="max-w-2xl text-sm leading-7"
        />
      </section>

      {clientPhoneOf(user) && !isClientPhoneVerified(user) ? (
        <p className="rounded-[14px] border border-[color:var(--line)] bg-white px-4 py-3 text-sm leading-6 text-[var(--muted)]">
          Заявки и заказы, которые вы отправляли без входа в кабинет, появятся
          здесь после того, как менеджер проверит ваш номер. Позвоните или
          напишите нам в{" "}
          <a
            href={companyContacts.whatsapp}
            className="font-medium text-[var(--foreground)] underline underline-offset-4"
          >
            WhatsApp
          </a>{" "}
          с этого номера.
        </p>
      ) : null}

      <DataTable
        columns={[
          { key: "request", label: "Заявка" },
          { key: "service", label: "Содержание", wide: true },
          { key: "clientFiles", label: "Ваши файлы" },
          { key: "status", label: "Статус" },
          { key: "production", label: "Этап распила", wide: true },
          { key: "result", label: "Расчет и файлы" },
          { key: "history", label: "История" },
          { key: "manager", label: "Менеджер" },
        ]}
        rows={rows}
        layout="cards"
        caption="Заявки"
        emptyMessage="Когда вы отправите первое обращение, оно появится здесь."
      />
    </div>
  );
}
