import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { LoyaltyTransactionStatus } from "@/generated/prisma";
import {
  revokeClientPhoneAction,
  setClientPasswordAction,
  unlinkClientPhoneRecordsAction,
  updateClientContactsAction,
  verifyClientPhoneAction,
} from "@/app/admin/actions";
import { AdminSubmitButton } from "@/components/admin/admin-submit-button";
import { MetricCard } from "@/components/admin/metric-card";
import { StatusBadge } from "@/components/admin/status-badge";
import { Input } from "@/components/ui/input";
import { SectionHeading } from "@/components/ui/section-heading";
import { DataTable } from "@/components/ui/table";
import {
  getClientEmailLabel,
  isTechnicalClientEmail,
} from "@/features/admin/client-identity";
import {
  activeOrderStatuses,
  activeRequestStatuses,
  orderStatusLabels,
  requestStatusLabels,
  requestTypeLabels,
} from "@/features/admin/operations-filters";
import { ClientTelegramConnect } from "@/components/admin/client-telegram-connect";
import { requireAdminSession } from "@/lib/auth/dal";
import { formatPrice } from "@/lib/commerce";
import { hasDatabaseUrl } from "@/lib/db";
import { revenueOrderStatuses } from "@/lib/server/admin-data";
import { canManageLoyalty } from "@/lib/server/loyalty-permissions";
import { getLoyaltyProgramConfig } from "@/lib/server/loyalty-settings";
import { getLoyaltyTierLabel } from "@/lib/server/pricing";
import { getAdminUserProfile } from "@/lib/server/users-admin";
import { getClientPhoneReview } from "@/lib/server/client-phone-verification";

export const dynamic = "force-dynamic";

type AdminUserProfilePageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

const noticeMessages: Record<string, { ok: boolean; text: string }> = {
  created: {
    ok: true,
    text: "Клиент создан. Он уже может покупать в зале и копить баллы.",
  },
  exists: {
    ok: true,
    text: "Клиент с таким телефоном уже есть: открыта его карточка, новый не создан.",
  },
  "contacts-saved": { ok: true, text: "Контакты сохранены." },
  "contacts-invalid": {
    ok: false,
    text: "Не сохранено: проверьте имя, телефон и почту.",
  },
  "password-saved": {
    ok: true,
    text: "Новый пароль задан. Сообщите его клиенту: он входит на сайт по своей почте или номеру телефона и этому паролю. Старые входы на других устройствах завершены.",
  },
  "password-invalid": {
    ok: false,
    text: "Пароль не изменён: нужно от 8 символов (кириллицей не больше 36).",
  },
  "password-no-email": {
    ok: false,
    text: "Пароль не изменён: у клиента нет ни почты, ни телефона. Сначала впишите их в «Контакты» и сохраните.",
  },
  "phone-ok": {
    ok: true,
    text: "Номер подтверждён. Заявки и заказы, отправленные с него без входа, перенесены в кабинет клиента.",
  },
  "phone-no-phone": {
    ok: false,
    text: "Не подтверждено: у клиента не указан телефон.",
  },
  "phone-shared": {
    ok: false,
    text: "Не подтверждено: этот номер указан ещё у другого клиента. Сначала разберитесь, чей он, и уберите его из лишней карточки.",
  },
  "phone-not-found": { ok: false, text: "Клиент не найден." },
  "phone-revoked": {
    ok: true,
    text: "Подтверждение номера снято. Новые заявки без входа с этим номером в кабинет не попадут.",
  },
  "phone-unlinked": {
    ok: true,
    text: "Заявки и заказы, привязанные только по номеру, убраны из кабинета. Если подтвердите номер, они вернутся.",
  },
  "email-taken": {
    ok: false,
    text: "Не сохранено: эта почта уже занята другим аккаунтом.",
  },
};

const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Asia/Bishkek",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const loyaltyStatusLabels: Record<LoyaltyTransactionStatus, string> = {
  [LoyaltyTransactionStatus.PENDING]: "Ожидает",
  [LoyaltyTransactionStatus.APPROVED]: "Проведено",
  [LoyaltyTransactionStatus.CANCELED]: "Отменено",
};

function formatNumber(value: number) {
  return new Intl.NumberFormat("ru-RU").format(value);
}

export default async function AdminUserProfilePage({
  params,
  searchParams,
}: AdminUserProfilePageProps) {
  const session = await requireAdminSession(
    "/login?next=/admin/users",
    "/admin/users",
  );

  const { id } = await params;
  const user = hasDatabaseUrl() ? await getAdminUserProfile(id) : null;

  if (!user) {
    notFound();
  }

  const mayManageClient = await canManageLoyalty(session);
  const phoneReview = await getClientPhoneReview(user.id);
  const noticeParam = (await searchParams)?.notice;
  const notice =
    noticeMessages[
      (Array.isArray(noticeParam) ? noticeParam[0] : noticeParam) ?? ""
    ];
  const loyaltyConfig = await getLoyaltyProgramConfig();
  const clientName =
    [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;
  const paidOrders = user.orders.filter((order) =>
    revenueOrderStatuses.has(order.status),
  );
  const spentTotal = paidOrders.reduce((sum, order) => sum + order.total, 0);
  const averageOrder =
    paidOrders.length > 0 ? Math.round(spentTotal / paidOrders.length) : 0;
  const lastOrder = user.orders[0];
  const activeCount =
    user.orders.filter((order) => activeOrderStatuses.has(order.status))
      .length +
    user.requests.filter((request) => activeRequestStatuses.has(request.status))
      .length;

  return (
    <div className="grid gap-6">
      <Link
        href="/admin/users"
        className="inline-flex items-center gap-2 text-sm text-[var(--muted)] hover:text-[var(--foreground)]"
      >
        <ArrowLeft className="size-4" /> Все клиенты
      </Link>

      <SectionHeading
        title={clientName}
        description={[
          user.companyName,
          user.phone,
          getClientEmailLabel(user.email),
          user.telegramChatId
            ? user.telegramUsername
              ? `Telegram @${user.telegramUsername}`
              : "Telegram привязан"
            : "Telegram не привязан",
        ]
          .filter(Boolean)
          .join(" · ")}
        titleClassName="text-3xl sm:text-4xl"
      />

      <div className="empty:hidden">
        <ClientTelegramConnect userId={user.id} />
      </div>

      {notice ? (
        <p
          role="status"
          className={`rounded-[14px] border px-4 py-3 text-sm font-medium ${notice.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}
        >
          {notice.text}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <StatusBadge tone="neutral">{user.role.name}</StatusBadge>
        <StatusBadge tone="accent">
          {getLoyaltyTierLabel(user.loyaltyTier, loyaltyConfig)}
        </StatusBadge>
        {user.personalDiscountPercent ? (
          <StatusBadge tone="success">
            Личная скидка {user.personalDiscountPercent}%
          </StatusBadge>
        ) : null}
        <StatusBadge tone="neutral">
          Клиент с {dateFormatter.format(user.createdAt)}
        </StatusBadge>
      </div>

      <section className="rounded-[var(--radius-inner)] border border-[color:var(--line)] bg-white p-4 sm:p-5">
        <h2 className="text-lg font-semibold text-[var(--foreground)]">
          Контакты
        </h2>
        <form
          action={updateClientContactsAction}
          className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_1.3fr_auto] lg:items-end"
        >
          <input type="hidden" name="id" value={user.id} />
          <label className="grid gap-1.5 text-xs font-medium text-[var(--foreground)]">
            Имя
            <Input
              name="firstName"
              required
              maxLength={80}
              defaultValue={user.firstName ?? ""}
              className="h-10"
            />
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-[var(--foreground)]">
            Фамилия
            <Input
              name="lastName"
              maxLength={80}
              defaultValue={user.lastName ?? ""}
              className="h-10"
            />
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-[var(--foreground)]">
            Телефон
            <Input
              name="phone"
              type="tel"
              defaultValue={user.phone ?? ""}
              className="h-10"
            />
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-[var(--foreground)]">
            Компания
            <Input
              name="companyName"
              maxLength={120}
              defaultValue={user.companyName ?? ""}
              className="h-10"
            />
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-[var(--foreground)]">
            Почта
            <Input
              name="email"
              type="email"
              placeholder="Не указана"
              defaultValue={
                isTechnicalClientEmail(user.email) ? "" : user.email
              }
              readOnly={!isTechnicalClientEmail(user.email)}
              title={
                isTechnicalClientEmail(user.email)
                  ? undefined
                  : "Почту меняет сам клиент в кабинете"
              }
              className="h-10"
            />
          </label>
          <AdminSubmitButton
            type="submit"
            variant="secondary"
            size="sm"
            className="h-10"
            idleLabel="Сохранить"
            pendingLabel="Сохраняем..."
          />
        </form>
        {isTechnicalClientEmail(user.email) ? (
          <p className="mt-2 text-xs leading-5 text-[var(--muted)]">
            Клиент заведён по телефону, почты нет. Чтобы он входил в личный
            кабинет по номеру телефона, задайте ему пароль ниже. Если впишете
            почту, он сможет входить и по ней.
          </p>
        ) : null}
      </section>

      {phoneReview?.phone ? (
        <section className="rounded-[var(--radius-inner)] border border-[color:var(--line)] bg-white p-4 sm:p-5">
          <h2 className="text-lg font-semibold text-[var(--foreground)]">
            Проверка номера
          </h2>
          {phoneReview.verified ? (
            <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
              <StatusBadge tone="success">Номер подтверждён</StatusBadge>{" "}
              {phoneReview.verifiedAt
                ? dateFormatter.format(phoneReview.verifiedAt)
                : null}
              {phoneReview.verifiedByName
                ? `, ${phoneReview.verifiedByName}`
                : null}
              . Заявки и заказы, отправленные с +{phoneReview.phone} без входа,
              попадают в кабинет клиента.
            </p>
          ) : (
            <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
              <StatusBadge tone="warning">Не подтверждён</StatusBadge> Номер при
              регистрации не проверяется, поэтому заявки и заказы, отправленные
              с +{phoneReview.phone} без входа, в кабинет не попадают.
              Подтвердите, только если убедились, что номер этого клиента: он
              позвонил или написал в WhatsApp с этого номера, пришёл в зал.
              {phoneReview.waitingCount > 0
                ? ` С этим номером ждут: ${phoneReview.waitingCount}.`
                : ""}
            </p>
          )}
          {phoneReview.sharedWithOthers ? (
            <p className="mt-2 text-sm leading-6 text-red-700">
              Этот номер указан ещё у другого клиента — подтвердить нельзя.
            </p>
          ) : null}
          {!phoneReview.verified && phoneReview.earlyLinked.length > 0 ? (
            <div className="mt-3 rounded-[12px] border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900">
              <p className="font-medium">
                Уже в кабинете только по совпадению номера (отправлены без
                входа, раньше, чем появился кабинет):
              </p>
              <ul className="mt-1 grid gap-0.5">
                {phoneReview.earlyLinked.slice(0, 20).map((record) => (
                  <li key={`${record.kind}-${record.id}`}>
                    <Link
                      href={
                        record.kind === "request"
                          ? `/admin/requests/${record.id}`
                          : `/admin/orders/${record.id}`
                      }
                      className="underline-offset-4 hover:underline"
                    >
                      {record.kind === "request" ? "Заявка" : "Заказ"}{" "}
                      {record.number ?? "без номера"}
                    </Link>{" "}
                    · {dateFormatter.format(record.createdAt)} ·{" "}
                    {record.contactName}
                  </li>
                ))}
              </ul>
              <p className="mt-2">
                Если клиент — хозяин номера, подтвердите номер. Если нет или
                сомневаетесь, уберите их из кабинета: после подтверждения номера
                они вернутся сами.
              </p>
            </div>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            {phoneReview.verified ? (
              <form action={revokeClientPhoneAction}>
                <input type="hidden" name="id" value={user.id} />
                <AdminSubmitButton
                  type="submit"
                  variant="secondary"
                  size="sm"
                  className="h-10"
                  idleLabel="Снять подтверждение"
                  pendingLabel="Снимаем..."
                />
              </form>
            ) : (
              <>
                {phoneReview.sharedWithOthers ? null : (
                  <form action={verifyClientPhoneAction}>
                    <input type="hidden" name="id" value={user.id} />
                    <AdminSubmitButton
                      type="submit"
                      size="sm"
                      className="h-10"
                      idleLabel="Номер проверен, это клиент"
                      pendingLabel="Подтверждаем..."
                    />
                  </form>
                )}
                {phoneReview.earlyLinked.length > 0 ? (
                  <form action={unlinkClientPhoneRecordsAction}>
                    <input type="hidden" name="id" value={user.id} />
                    <AdminSubmitButton
                      type="submit"
                      variant="secondary"
                      size="sm"
                      className="h-10"
                      idleLabel="Убрать их из кабинета"
                      pendingLabel="Убираем..."
                    />
                  </form>
                ) : null}
              </>
            )}
          </div>
        </section>
      ) : null}

      {mayManageClient ? (
        <section className="rounded-[var(--radius-inner)] border border-[color:var(--line)] bg-white p-4 sm:p-5">
          <h2 className="text-lg font-semibold text-[var(--foreground)]">
            Пароль для входа
          </h2>
          {isTechnicalClientEmail(user.email) && !user.phone ? (
            <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
              У клиента нет ни почты, ни телефона, поэтому войти на сайт он пока
              не может. Впишите их в «Контакты» выше и сохраните.
            </p>
          ) : (
            <>
              <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
                Если клиент забыл пароль, задайте новый и сообщите его клиенту.
                Вход:{" "}
                {isTechnicalClientEmail(user.email)
                  ? `телефон ${user.phone}`
                  : `почта ${user.email}${user.phone ? ` или телефон ${user.phone}` : ""}`}{" "}
                и этот пароль.
              </p>
              <form
                action={setClientPasswordAction}
                className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,20rem)_auto] sm:items-end"
              >
                <input type="hidden" name="id" value={user.id} />
                <label className="grid gap-1.5 text-xs font-medium text-[var(--foreground)]">
                  Новый пароль
                  <Input
                    name="password"
                    type="text"
                    required
                    minLength={8}
                    maxLength={72}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Не меньше 8 символов"
                    className="h-10"
                  />
                </label>
                <AdminSubmitButton
                  type="submit"
                  variant="secondary"
                  size="sm"
                  className="h-10"
                  idleLabel="Задать пароль"
                  pendingLabel="Сохраняем..."
                />
              </form>
            </>
          )}
        </section>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
        <MetricCard
          label="Покупки"
          value={formatPrice(spentTotal)}
          detail={`Подтверждённых заказов: ${paidOrders.length} из ${user._count.orders}`}
        />
        <MetricCard
          label="Средний заказ"
          value={formatPrice(averageOrder)}
          detail={
            lastOrder
              ? `Последний заказ ${dateFormatter.format(lastOrder.createdAt)}`
              : "Заказов пока нет"
          }
          tone="neutral"
        />
        <MetricCard
          label="Сейчас в работе"
          value={activeCount}
          detail={`Заявок всего: ${user._count.requests}`}
          tone={activeCount > 0 ? "warning" : "neutral"}
        />
        <MetricCard
          label="Бонусы"
          value={formatNumber(user.loyaltyPointsBalance)}
          detail={`Накоплено за всё время: ${formatNumber(user.loyaltyPointsLifetime)}`}
          tone="success"
        />
      </div>

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold text-[var(--foreground)]">
          Заказы
        </h2>
        <DataTable
          emptyMessage="У клиента пока нет заказов."
          columns={[
            { key: "number", label: "Заказ" },
            { key: "date", label: "Дата" },
            { key: "items", label: "Позиций" },
            { key: "total", label: "Сумма" },
            { key: "status", label: "Статус" },
          ]}
          rows={user.orders.map((order) => ({
            number: (
              <Link
                href={`/admin/orders/${order.id}`}
                className="font-medium underline-offset-4 hover:underline"
              >
                {order.number ?? "Без номера"}
              </Link>
            ),
            date: dateFormatter.format(order.createdAt),
            items: order._count.items,
            total: formatPrice(order.total),
            status: (
              <StatusBadge
                tone={
                  activeOrderStatuses.has(order.status) ? "warning" : "neutral"
                }
              >
                {orderStatusLabels[order.status]}
              </StatusBadge>
            ),
          }))}
        />
      </section>

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold text-[var(--foreground)]">
          Заявки и распил
        </h2>
        <DataTable
          emptyMessage="У клиента пока нет заявок."
          columns={[
            { key: "number", label: "Заявка" },
            { key: "date", label: "Дата" },
            { key: "type", label: "Тип" },
            { key: "total", label: "Сумма" },
            { key: "status", label: "Статус" },
          ]}
          rows={user.requests.map((request) => ({
            number: (
              <Link
                href={`/admin/requests/${request.id}`}
                className="font-medium underline-offset-4 hover:underline"
              >
                {request.number ?? request.subject}
              </Link>
            ),
            date: dateFormatter.format(request.createdAt),
            type: requestTypeLabels[request.type],
            total:
              typeof request.quotedTotal === "number"
                ? formatPrice(request.quotedTotal)
                : "—",
            status: (
              <StatusBadge
                tone={
                  activeRequestStatuses.has(request.status)
                    ? "warning"
                    : "neutral"
                }
              >
                {requestStatusLabels[request.status]}
              </StatusBadge>
            ),
          }))}
        />
      </section>

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold text-[var(--foreground)]">
          Бонусные операции
        </h2>
        <DataTable
          emptyMessage="Операций по баллам пока нет."
          columns={[
            { key: "date", label: "Дата" },
            { key: "title", label: "Операция" },
            { key: "points", label: "Баллы" },
            { key: "balance", label: "Баланс после" },
            { key: "status", label: "Статус" },
          ]}
          rows={user.loyaltyTransactions.map((transaction) => ({
            date: dateFormatter.format(transaction.createdAt),
            title: transaction.title,
            points: `${transaction.points > 0 ? "+" : ""}${formatNumber(transaction.points)}`,
            balance: formatNumber(transaction.balanceAfter),
            status: loyaltyStatusLabels[transaction.status],
          }))}
        />
      </section>
    </div>
  );
}
