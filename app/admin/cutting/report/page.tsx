import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { DownloadCsvButton } from "@/components/admin/download-csv-button";
import { MetricCard } from "@/components/admin/metric-card";
import { SetupState } from "@/components/admin/setup-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { DataTable } from "@/components/ui/table";
import {
  buildCuttingWorksReport,
  cuttingWorksReportCsv,
  formatWorkQuantity,
  type CuttingPaymentState,
} from "@/features/cutting/works-report";
import {
  addDaysToDateKey,
  productionDateKey,
  validDate,
} from "@/features/production/queue";
import { requireAdminSession } from "@/lib/auth/dal";
import { hasDatabaseUrl } from "@/lib/db";
import { getCuttingWorksReport } from "@/lib/server/cutting-works-report";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const money = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
const som = (value: number) => `${money.format(value)} сом`;

const presets = [
  { key: "today", label: "Сегодня" },
  { key: "week", label: "7 дней" },
  { key: "month", label: "Этот месяц" },
  { key: "last-month", label: "Прошлый месяц" },
] as const;

type PresetKey = (typeof presets)[number]["key"];

function presetRange(key: PresetKey, today: string) {
  const monthStart = `${today.slice(0, 7)}-01`;
  switch (key) {
    case "today":
      return [today, today];
    case "week":
      return [addDaysToDateKey(today, -6), today];
    case "month":
      return [monthStart, today];
    case "last-month": {
      const lastEnd = addDaysToDateKey(monthStart, -1);
      return [`${lastEnd.slice(0, 7)}-01`, lastEnd];
    }
  }
}

const paymentLabels: Record<CuttingPaymentState, string> = {
  paid: "Оплачено",
  unpaid: "Не оплачено",
  "no-order": "Нет заказа",
};

const paymentTone: Record<CuttingPaymentState, string> = {
  paid: "bg-emerald-50 text-emerald-800",
  unpaid: "bg-amber-50 text-amber-800",
  "no-order": "bg-zinc-100 text-zinc-600",
};

function plural(count: number, forms: [string, string, string]) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20))
    return forms[1];
  return forms[2];
}

function formatDay(value: string) {
  const [year, month, day] = value.split("-");
  return `${day}.${month}.${year}`;
}

export default async function CuttingWorksReportPage({ searchParams }: Props) {
  if (!hasDatabaseUrl()) {
    return (
      <SetupState
        title="Отчёт по распилу заработает после подключения базы данных"
        description="Отчёт строится по заявкам на распил и их счёту по строкам."
        steps={["Добавьте DATABASE_URL в окружение."]}
      />
    );
  }

  await requireAdminSession(
    "/login?next=/admin/cutting/report",
    "/admin/cutting/report",
  );

  const params = await searchParams;
  const get = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value) ?? "";
  };
  const today = productionDateKey(new Date());
  const presetParam = get("period");
  const preset = presets.find((item) => item.key === presetParam)?.key;
  let from = validDate(get("from"));
  let to = validDate(get("to"));
  const custom = !preset && Boolean(from || to);
  if (!custom) [from, to] = presetRange(preset ?? "month", today);
  if (from && to && from > to) [from, to] = [to, from];
  const paymentParam = get("pay");
  const payment = (
    ["paid", "unpaid", "no-order"] as CuttingPaymentState[]
  ).includes(paymentParam as CuttingPaymentState)
    ? (paymentParam as CuttingPaymentState)
    : null;

  const result = await getCuttingWorksReport(from, to);
  if (!result) return null;
  const { report: full, truncated } = result;
  const requests = payment
    ? full.requests.filter((request) => request.payment === payment)
    : full.requests;
  // Фильтр по оплате — тот же отчёт только по выбранным заявкам.
  const report = payment ? buildCuttingWorksReport(requests) : full;
  const maxRow = Math.max(1, ...report.rows.map((row) => Math.abs(row.amount)));
  const periodLabel =
    from === to
      ? formatDay(from)
      : `${from ? formatDay(from) : "…"} — ${to ? formatDay(to) : "…"}`;

  const href = (next: Record<string, string>) => {
    const query = new URLSearchParams();
    const merged = {
      period: custom ? "" : (preset ?? "month"),
      from: custom ? from : "",
      to: custom ? to : "",
      pay: payment ?? "",
      ...next,
    };
    for (const [key, value] of Object.entries(merged))
      if (value) query.set(key, value);
    const text = query.toString();
    return `/admin/cutting/report${text ? `?${text}` : ""}`;
  };

  const shownRequests = requests.slice(0, 300);
  const labelByKey = new Map(report.rows.map((row) => [row.key, row.label]));
  const requestRows = shownRequests.map((request) => ({
    number: (
      <Link
        href={`/admin/requests/${request.id}`}
        className="font-semibold whitespace-nowrap text-[var(--accent)] hover:underline"
      >
        № {request.number}
      </Link>
    ),
    date: (
      <span className="whitespace-nowrap">
        {formatDay(productionDateKey(request.createdAt))}
      </span>
    ),
    client: request.contactName,
    payment: (
      <span
        className={cn(
          "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
          paymentTone[request.payment],
        )}
      >
        {paymentLabels[request.payment]}
      </span>
    ),
    works:
      Object.keys(request.byWork).length === 0 ? (
        <span className="text-[var(--muted)]">Сумма не рассчитана</span>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(request.byWork)
            .sort((a, b) => b[1] - a[1])
            .map(([key, amount]) => (
              <span
                key={key}
                className="rounded-md bg-[var(--surface-muted)] px-2 py-0.5 text-xs whitespace-nowrap"
              >
                {labelByKey.get(key) ?? key}: <b>{som(amount)}</b>
              </span>
            ))}
        </div>
      ),
    total: (
      <b className="whitespace-nowrap tabular-nums">{som(request.total)}</b>
    ),
  }));

  const chip =
    "inline-flex h-8 shrink-0 items-center rounded-[9px] px-3 text-[13.5px] font-semibold whitespace-nowrap text-[var(--muted)] transition hover:text-[var(--foreground)]";
  const chipActive =
    "bg-white text-[var(--foreground)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]";

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <Link
            href="/admin/cutting"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--muted)] hover:text-[var(--foreground)]"
          >
            <ArrowLeft className="size-4" />
            Распил
          </Link>
          <h1 className="mt-1 text-[26px] font-bold tracking-[-0.02em] sm:text-[28px]">
            Отчёт по работам
          </h1>
          <p className="text-sm text-[var(--muted)]">
            {periodLabel} · за какие работы приходят деньги, по счёту каждой
            заявки
          </p>
        </div>
        <DownloadCsvButton
          csvContent={cuttingWorksReportCsv(report)}
          fileName={`otchet-raspil-${from || "start"}-${to || today}.csv`}
        />
      </header>

      <div className="flex flex-col gap-3 rounded-[var(--radius-inner)] border border-[color:var(--line)] bg-white p-3 xl:flex-row xl:items-end xl:justify-between">
        <nav
          aria-label="Период"
          className="-mx-1 flex max-w-full gap-1 overflow-x-auto rounded-[12px] bg-[var(--surface-muted)] p-1"
        >
          {presets.map((item) => (
            <Link
              key={item.key}
              href={href({ period: item.key, from: "", to: "" })}
              aria-current={!custom && preset === item.key ? "page" : undefined}
              className={cn(
                chip,
                !custom && (preset ?? "month") === item.key && chipActive,
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <form
          action="/admin/cutting/report"
          className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto] sm:items-end"
        >
          <label className="grid gap-1 text-xs font-medium text-[var(--muted)]">
            С
            <Input type="date" name="from" defaultValue={from} />
          </label>
          <label className="grid gap-1 text-xs font-medium text-[var(--muted)]">
            По
            <Input type="date" name="to" defaultValue={to} />
          </label>
          <label className="col-span-2 grid gap-1 text-xs font-medium text-[var(--muted)] sm:col-span-1">
            Оплата
            <Select name="pay" defaultValue={payment ?? ""}>
              <option value="">Все заявки</option>
              <option value="paid">Оплачено</option>
              <option value="unpaid">Не оплачено</option>
              <option value="no-order">Нет заказа</option>
            </Select>
          </label>
          <button
            type="submit"
            className="col-span-2 inline-flex h-10 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-[13.5px] font-semibold text-white hover:bg-[var(--accent-strong)] sm:col-span-1"
          >
            Показать
          </button>
        </form>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <MetricCard
          label="Работ на сумму"
          value={som(report.total)}
          detail={`${report.requestCount} ${plural(report.requestCount, ["заявка", "заявки", "заявок"])} на распил, без отменённых.`}
        />
        <MetricCard
          label="Оплачено"
          value={som(report.paid)}
          detail="Заказ по заявке оплачен."
          tone="success"
        />
        <MetricCard
          label="Не оплачено"
          value={som(report.unpaid)}
          detail="Заказ создан, но ещё не оплачен."
          tone="warning"
        />
        <MetricCard
          label="Без заказа"
          value={som(report.noOrder)}
          detail="По заявке ещё не создан заказ на оплату."
          tone="neutral"
        />
      </div>

      {report.unpricedCount > 0 || report.unpricedHoles > 0 || truncated ? (
        <p className="rounded-[var(--radius-inner)] bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          {report.unpricedCount > 0
            ? `Не вошли в отчёт (нет суммы): ${report.unpricedCount} ${plural(report.unpricedCount, ["заявка", "заявки", "заявок"])}. `
            : ""}
          {report.unpricedHoles > 0
            ? `Без цены в прайсе: ${report.unpricedHoles} ${plural(report.unpricedHoles, ["отверстие", "отверстия", "отверстий"])}. `
            : ""}
          {truncated ? "Показаны первые 5000 заявок — сузьте период." : ""}
        </p>
      ) : null}

      <section className="overflow-hidden rounded-xl border border-[color:var(--line)] bg-[var(--surface-strong)]">
        <h2 className="border-b border-[color:var(--line)] px-4 py-3 text-sm font-semibold">
          По видам работ
        </h2>
        <div className="hidden grid-cols-[minmax(0,2.2fr)_1fr_0.6fr_1fr_1fr_0.6fr] gap-4 border-b border-[color:var(--line)] px-4 py-2 text-xs font-medium text-[var(--muted)] lg:grid">
          <span>Вид работ</span>
          <span>Объём</span>
          <span>Заявок</span>
          <span>Сумма</span>
          <span>Из них оплачено</span>
          <span>Доля</span>
        </div>
        {report.rows.length === 0 ? (
          <p className="px-4 py-6 text-sm text-[var(--muted)]">
            За этот период заявок с суммой нет.
          </p>
        ) : (
          <ul className="divide-y divide-[color:var(--line)]">
            {report.rows.map((row) => {
              const share = report.total
                ? (row.amount / report.total) * 100
                : 0;
              const shareText = `${share.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%`;
              const quantity = formatWorkQuantity(row.quantity, row.unit);
              return (
                <li
                  key={row.key}
                  className="grid gap-1.5 px-4 py-3 lg:grid-cols-[minmax(0,2.2fr)_1fr_0.6fr_1fr_1fr_0.6fr] lg:items-center lg:gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="font-semibold">{row.label}</p>
                      <b className="whitespace-nowrap tabular-nums lg:hidden">
                        {som(row.amount)}
                      </b>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-[var(--surface-muted)] lg:max-w-[260px]">
                      <div
                        className="h-1.5 rounded-full bg-[var(--accent)]"
                        style={{
                          width: `${Math.max(2, (Math.abs(row.amount) / maxRow) * 100)}%`,
                        }}
                      />
                    </div>
                    <p className="mt-1.5 text-xs text-[var(--muted)] lg:hidden">
                      {[
                        quantity !== "—" ? quantity : "",
                        `${row.requests} ${plural(row.requests, ["заявка", "заявки", "заявок"])}`,
                        `оплачено ${som(row.paid)}`,
                        shareText,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {row.parts.length > 1 ? (
                      <details className="mt-2 text-xs text-[var(--muted)]">
                        <summary className="cursor-pointer font-medium">
                          Подробно: {row.parts.length} поз.
                        </summary>
                        <ul className="mt-1.5 grid gap-1 lg:max-w-[360px]">
                          {row.parts.map((part) => (
                            <li
                              key={part.key}
                              className="flex justify-between gap-3"
                            >
                              <span>
                                {part.label} ·{" "}
                                {formatWorkQuantity(part.quantity, "pcs")}
                              </span>
                              <b className="whitespace-nowrap tabular-nums">
                                {som(part.amount)}
                              </b>
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                  </div>
                  <span className="hidden text-sm lg:block">{quantity}</span>
                  <span className="hidden text-sm lg:block">
                    {row.requests}
                  </span>
                  <b className="hidden text-sm whitespace-nowrap tabular-nums lg:block">
                    {som(row.amount)}
                  </b>
                  <span className="hidden text-sm whitespace-nowrap tabular-nums lg:block">
                    {som(row.paid)}
                  </span>
                  <span className="hidden text-sm lg:block">{shareText}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <DataTable
        caption={
          requests.length > shownRequests.length
            ? `Заявки: показаны ${shownRequests.length} из ${requests.length} (все — в файле для Excel)`
            : `Заявки (${requests.length})`
        }
        columns={[
          { key: "number", label: "Заявка" },
          { key: "date", label: "Дата" },
          { key: "client", label: "Клиент" },
          { key: "payment", label: "Оплата" },
          { key: "works", label: "Из чего сумма", wide: true },
          { key: "total", label: "Итого" },
        ]}
        rows={requestRows}
        compact
        emptyMessage="За этот период заявок на распил нет."
      />

      <p className="text-xs leading-5 text-[var(--muted)]">
        Период — по дате заявки (время Бишкека). Суммы — по ценам, которые
        действовали при расчёте заявки. «Ручная правка» — разница, если менеджер
        изменил «Итог» вручную. «Без разбивки» — старые заявки, где сумма
        указана без счёта по строкам.
      </p>
    </div>
  );
}
