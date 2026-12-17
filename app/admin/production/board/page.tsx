import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Flame,
  LayoutGrid,
  List,
  TriangleAlert,
} from "lucide-react";

import {
  advanceProductionStageAction,
  setProductionStageAction,
} from "@/app/admin/actions";
import { AdminSubmitButton } from "@/components/admin/admin-submit-button";
import { SetupState } from "@/components/admin/setup-state";
import { Input } from "@/components/ui/input";
import { CuttingStage, RequestStatus } from "@/generated/prisma";
import { Deadline, WorkflowFlags } from "@/features/production/queue-view";
import {
  productionBoardPath,
  productionTimeZone,
} from "@/features/production/queue";
import {
  daysUntil,
  deadlineTone,
  formatDuration,
} from "@/features/production/workflow-flags";
import { requestStatusLabels } from "@/features/admin/operations-filters";
import { requireAdminSession } from "@/lib/auth/dal";
import { getProductionTransitions } from "@/features/production/workflow";
import {
  canAccessProduction,
  canManageProduction,
  isProductionOperator,
  productionStationDefinitions,
} from "@/lib/auth/roles";
import type { ProductionStation } from "@/generated/prisma";
import { hasDatabaseUrl, isDemoModeEnabled } from "@/lib/db";
import {
  getProductionBoard,
  type BoardColumnKey,
} from "@/lib/server/production-workspace";
import { parseReportDay } from "@/features/production/daily-report";
import { getProductionDailyReport } from "@/lib/server/production-daily-report";
import { getShiftDaySummary } from "@/lib/server/production-shifts";
import { getSupersededRequests } from "@/lib/server/request-snapshots";
import styles from "./board.module.css";
import { DailyReportSection } from "./daily-report";

export const dynamic = "force-dynamic";

type Card = Awaited<ReturnType<typeof getProductionBoard>>["cards"][number];

type StageStep = { stage: CuttingStage; label: string; needsCell?: boolean };

const columns: Array<{
  key: BoardColumnKey;
  title: string;
  hint: string;
  next?: StageStep;
  // После кромки можно сразу «Готово», если присадки в заказе нет.
  alt?: StageStep;
}> = [
  {
    key: "NEW",
    title: "Новые",
    hint: "Ещё не запущены в цех",
    next: { stage: CuttingStage.ACCEPTED, label: "Запустить в цех" },
  },
  {
    key: "QUEUED",
    title: "Ждут распила",
    hint: "Запущены, в очереди на станок",
    next: { stage: CuttingStage.CUTTING, label: "Начать распил" },
  },
  {
    key: "CUTTING",
    title: "Распил",
    hint: "Сейчас на распиле",
    next: { stage: CuttingStage.EDGING, label: "На кромку" },
  },
  {
    key: "EDGING",
    title: "Кромка",
    hint: "Сейчас на кромке",
    next: { stage: CuttingStage.DRILLING, label: "На присадку" },
    alt: {
      stage: CuttingStage.READY_FOR_PICKUP,
      label: "Готово",
      needsCell: true,
    },
  },
  {
    key: "DRILLING",
    title: "Присадка",
    hint: "Сейчас на присадке",
    next: {
      stage: CuttingStage.READY_FOR_PICKUP,
      label: "Готово",
      needsCell: true,
    },
  },
  {
    key: "READY_FOR_PICKUP",
    title: "К выдаче",
    hint: "Готово, ждёт клиента",
  },
];

const notices: Record<string, { tone: "success" | "error"; text: string }> = {
  "stage-updated": { tone: "success", text: "Заявка перенесена." },
  "stage-conflict": {
    tone: "error",
    text: "Этап уже изменили на другом устройстве. Доска обновлена.",
  },
  "action-forbidden": {
    tone: "error",
    text: "Для этого аккаунта действие недоступно.",
  },
  "request-missing": { tone: "error", text: "Заявка не найдена." },
  "pickup-cell-required": {
    tone: "error",
    text: "Для «Готово» укажите ячейку выдачи.",
  },
};

const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "2-digit",
  month: "2-digit",
  timeZone: productionTimeZone,
});

export default async function ProductionBoardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireAdminSession(
    `/login?next=${productionBoardPath}`,
    productionBoardPath,
  );
  if (!canAccessProduction(session.roleCode)) redirect("/admin/production");
  // Оператор станции видит всю доску, но двигает только заявки своего этапа.
  const manager = canManageProduction(session.roleCode);
  const station: ProductionStation | null =
    isProductionOperator(session.roleCode) && session.productionStation
      ? session.productionStation
      : null;
  if (!manager && !station) redirect("/admin/production");
  if (!hasDatabaseUrl() && !isDemoModeEnabled())
    return (
      <SetupState
        title="Доска распила появится после подключения БД"
        description="Для доски нужна рабочая база заявок."
        steps={["Настройте DATABASE_URL.", "Откройте доску повторно."]}
      />
    );

  const params = await searchParams;
  const noticeKey = typeof params.notice === "string" ? params.notice : "";
  const notice = notices[noticeKey];
  const board = await getProductionBoard();
  const now = board.now;
  const reportDay = parseReportDay(params.day, board.today);
  const [report, shift] = manager
    ? await Promise.all([
        getProductionDailyReport(board, reportDay),
        getShiftDaySummary(board.today).catch(() => null),
      ])
    : [null, null];
  // Заменённые новой ревизией — красная отметка «не резать».
  const superseded = await getSupersededRequests(
    board.cards.map((card) => card.id),
  );
  const byColumn = new Map<BoardColumnKey, Card[]>(
    columns.map((column) => [column.key, []]),
  );
  for (const card of board.cards) byColumn.get(card.column)?.push(card);
  const inWork = board.cards.filter((card) => card.column !== "NEW");
  const overdue = inWork.filter(
    (card) =>
      deadlineTone(
        card.dueDate,
        board.today,
        card.stage === CuttingStage.READY_FOR_PICKUP,
      ) === "overdue",
  ).length;
  const dueToday = inWork.filter(
    (card) =>
      deadlineTone(
        card.dueDate,
        board.today,
        card.stage === CuttingStage.READY_FOR_PICKUP,
      ) === "today",
  ).length;
  const urgent = board.cards.filter((card) => card.workflow.isUrgent).length;
  const problems = board.cards.filter(
    (card) => card.workflow.problemReason,
  ).length;

  return (
    <div className={styles.board}>
      <header className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>
            <LayoutGrid size={16} /> Производство
          </p>
          <h1>Доска распила</h1>
          {station ? (
            <p className={styles.columnHint}>
              {productionStationDefinitions[station].label}: кнопки есть у
              заявок вашего этапа.
            </p>
          ) : null}
        </div>
        <Link className={styles.listLink} href="/admin/production">
          <List size={16} /> Списком
        </Link>
      </header>

      {notice ? (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          className={notice.tone === "error" ? styles.error : styles.success}
        >
          {notice.text}
        </p>
      ) : null}

      <dl className={styles.summary}>
        <div>
          <dt>В работе</dt>
          <dd>{inWork.length}</dd>
        </div>
        <div data-tone={overdue ? "bad" : undefined}>
          <dt>Просрочено</dt>
          <dd>{overdue}</dd>
        </div>
        <div data-tone={dueToday ? "warn" : undefined}>
          <dt>Срок сегодня</dt>
          <dd>{dueToday}</dd>
        </div>
        <div data-tone={urgent ? "bad" : undefined}>
          <dt>Срочные</dt>
          <dd>{urgent}</dd>
        </div>
        <div data-tone={problems ? "warn" : undefined}>
          <dt>С проблемой</dt>
          <dd>{problems}</dd>
        </div>
        <div>
          <dt>Выдано сегодня</dt>
          <dd>{board.issuedToday}</dd>
        </div>
      </dl>

      {shift && shift.summary.total ? (
        <Link className={styles.shiftStrip} href="/admin/production/shifts">
          <strong>Смена сегодня</strong>
          <span>
            приняли{" "}
            {shift.summary.total -
              shift.summary.notStarted.length -
              shift.summary.absent.length}{" "}
            из {shift.summary.total}
          </span>
          <span>сдали {shift.summary.ended.length}</span>
          {shift.summary.late.length ? (
            <span data-tone="warn">опоздали {shift.summary.late.length}</span>
          ) : null}
          {shift.summary.deviations ? (
            <span data-tone="bad">отклонений {shift.summary.deviations}</span>
          ) : null}
          {shift.openFaults ? (
            <span data-tone="bad">неисправностей {shift.openFaults}</span>
          ) : null}
          {shift.pendingIncidents ? (
            <span data-tone="warn">
              журнал: в работе {shift.pendingIncidents}
            </span>
          ) : null}
          <ArrowRight size={16} />
        </Link>
      ) : null}

      {board.truncated ? (
        <p className={styles.error}>
          Показаны первые 400 открытых заявок. Закройте выданные, чтобы доска
          была полной.
        </p>
      ) : null}

      <div className={styles.columns}>
        {columns.map((column) => {
          const cards = byColumn.get(column.key) ?? [];
          return (
            <section
              key={column.key}
              className={styles.column}
              aria-labelledby={`column-${column.key}`}
            >
              <header className={styles.columnHead}>
                <h2 id={`column-${column.key}`}>{column.title}</h2>
                <span>{cards.length}</span>
              </header>
              <p className={styles.columnHint}>{column.hint}</p>
              {cards.length ? (
                <ul className={styles.cards}>
                  {cards.map((card) => (
                    <BoardCard
                      key={card.id}
                      card={card}
                      next={manager ? column.next : undefined}
                      alt={manager ? column.alt : undefined}
                      station={station}
                      today={board.today}
                      now={now}
                      planning={board.planning}
                      highlighted={params.id === card.id}
                      superseded={superseded.has(card.id)}
                    />
                  ))}
                </ul>
              ) : (
                <p className={styles.empty}>Пусто</p>
              )}
            </section>
          );
        })}
      </div>

      {report ? (
        <DailyReportSection
          report={report}
          day={reportDay}
          today={board.today}
          now={now}
        />
      ) : null}
    </div>
  );
}

function BoardCard({
  card,
  next,
  alt,
  today,
  now,
  planning,
  highlighted,
  station,
  superseded,
}: {
  card: Card;
  next?: StageStep;
  alt?: StageStep;
  station: ProductionStation | null;
  today: string;
  now: number;
  planning: boolean;
  highlighted: boolean;
  superseded: boolean;
}) {
  const number = card.number ?? card.id.slice(0, 8).toUpperCase();
  const href = `/admin/production/${encodeURIComponent(card.id)}?${new URLSearchParams({ returnTo: productionBoardPath })}`;
  const tone = deadlineTone(
    card.dueDate,
    today,
    card.stage === CuttingStage.READY_FOR_PICKUP,
  );
  const daysLate =
    tone === "overdue" ? -(daysUntil(card.dueDate, today) ?? 0) : 0;
  return (
    <li
      className={styles.card}
      data-urgent={card.workflow.isUrgent || undefined}
      data-problem={card.workflow.problemReason ? true : undefined}
      data-due={tone}
      data-highlighted={highlighted || undefined}
    >
      <div className={styles.cardTop}>
        <Link href={href} className={styles.cardNumber}>
          {number}
        </Link>
        <Link href={href} aria-label={`Открыть ${number}`}>
          <ArrowRight size={16} />
        </Link>
      </div>
      {tone === "overdue" ? (
        <p className={styles.overdueBadge}>
          <TriangleAlert size={13} /> Просрочено на {daysLate} дн.
        </p>
      ) : null}
      {superseded ? (
        <p className={styles.overdueBadge}>
          <TriangleAlert size={13} /> Есть новая ревизия — не резать
        </p>
      ) : null}
      <WorkflowFlags workflow={card.workflow} />
      <p className={styles.material}>{card.material}</p>
      <p className={styles.meta}>
        {card.contactName}
        {card.sheets ? ` · ${card.sheets} лист.` : ""}
        {card.edgeMeters ? ` · ${card.edgeMeters} м кромки` : ""}
      </p>
      <div className={styles.meta}>
        {planning ? (
          <span>
            Срок:{" "}
            <Deadline
              date={card.dueDate}
              today={today}
              stage={card.stage ?? CuttingStage.ACCEPTED}
            />
          </span>
        ) : null}
      </div>
      <p className={styles.meta}>
        {card.column === "NEW"
          ? `${requestStatusLabels[card.status]} · с ${dateFormatter.format(card.createdAt)}`
          : `На этапе ${formatDuration(now - card.stageSince.getTime())}`}
        {card.pickupCell ? ` · ячейка ${card.pickupCell}` : ""}
      </p>
      <p className={styles.meta}>
        Менеджер: {card.manager ?? <em>не назначен</em>}
      </p>
      {station ? (
        <StationActions card={card} station={station} number={number} />
      ) : next ? (
        [next, alt].map((step) =>
          step ? (
            <form
              key={step.stage}
              action={setProductionStageAction}
              className={styles.cardAction}
            >
              <input type="hidden" name="requestId" value={card.id} />
              <input
                type="hidden"
                name="expectedStage"
                value={card.stage ?? ""}
              />
              <input type="hidden" name="cuttingStage" value={step.stage} />
              <input
                type="hidden"
                name="returnTo"
                value={productionBoardPath}
              />
              <input type="hidden" name="origin" value="board" />
              {step.needsCell ? (
                <Input
                  name="cuttingPickupCell"
                  placeholder="Ячейка"
                  aria-label={`Ячейка выдачи для ${number}`}
                  required
                  className={styles.cellInput}
                />
              ) : null}
              <AdminSubmitButton
                type="submit"
                variant="secondary"
                size="sm"
                idleLabel={step.label}
                pendingLabel="..."
              />
            </form>
          ) : null,
        )
      ) : (
        <Link href={href} className={styles.issueLink}>
          Выдать клиенту
        </Link>
      )}
      {card.workflow.problemReason ? (
        <p className={styles.problemHint}>
          <TriangleAlert size={12} /> Откройте заявку, чтобы снять проблему
        </p>
      ) : null}
      {card.workflow.isUrgent && card.status !== RequestStatus.IN_PROGRESS ? (
        <p className={styles.problemHint}>
          <Flame size={12} /> Срочная, но ещё не запущена
        </p>
      ) : null}
    </li>
  );
}

// Короткие подписи, как у кнопок начальника на доске.
const stationButtonLabels: Partial<Record<CuttingStage, string>> = {
  [CuttingStage.CUTTING]: "Начать распил",
  [CuttingStage.EDGING]: "На кромку",
  [CuttingStage.DRILLING]: "На присадку",
  [CuttingStage.READY_FOR_PICKUP]: "Готово",
};

// Кнопки оператора: те же переходы, что в карточке заявки на станции.
function StationActions({
  card,
  station,
  number,
}: {
  card: Card;
  station: ProductionStation;
  number: string;
}) {
  if (card.column === "NEW" || card.column === "READY_FOR_PICKUP") return null;
  const transitions = getProductionTransitions(station, card.stage);
  return transitions.map((step) => (
    <form
      key={step.to}
      action={advanceProductionStageAction}
      className={styles.cardAction}
    >
      <input type="hidden" name="requestId" value={card.id} />
      <input type="hidden" name="targetStage" value={step.to} />
      <input type="hidden" name="returnTo" value={productionBoardPath} />
      <input type="hidden" name="origin" value="board" />
      {step.requiresPickupCell ? (
        <Input
          name="cuttingPickupCell"
          placeholder="Ячейка"
          aria-label={`Ячейка выдачи для ${number}`}
          required
          className={styles.cellInput}
        />
      ) : null}
      <AdminSubmitButton
        type="submit"
        variant="secondary"
        size="sm"
        idleLabel={stationButtonLabels[step.to] ?? step.label}
        pendingLabel="..."
      />
    </form>
  ));
}
