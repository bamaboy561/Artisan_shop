import Link from "next/link";
import { Download } from "lucide-react";

import { RoleCode } from "@/generated/prisma";

import { addDaysToDateKey } from "@/features/production/queue";
import { monthBounds, shiftMonth } from "@/features/production/shift";
import {
  workStationLabels,
  workStations,
} from "@/features/production/cycle-time";
import {
  absenceCodes,
  acceptancePhaseLabels,
  acceptancePhases,
  acceptanceStatusLabels,
  buildTimesheet,
  formatWorkHours,
  summarizeAcceptance,
  timesheetClock,
  weekdayOf,
  type AcceptanceStatus,
} from "@/features/production/timesheet";
import {
  getShiftsForDay,
  getShiftsForRange,
  getWorkshopStaff,
  shiftTimeFormatter,
} from "@/lib/server/production-shifts";
import {
  getAcceptanceForDay,
  getAcceptanceMachines,
  getBreakMinutes,
} from "@/lib/server/production-timesheet";
import {
  markMachineAcceptanceAction,
  saveAcceptanceMachinesAction,
  saveBreakAction,
} from "../shift-actions";
import styles from "@/features/production/shift.module.css";

const basePath = "/admin/production/shifts";

function href(tab: string, extra: Record<string, string> = {}) {
  return `${basePath}?${new URLSearchParams({ tab, ...extra })}`;
}

const statusTone: Record<AcceptanceStatus, string | undefined> = {
  ok: "good",
  issue: "bad",
  idle: undefined,
};

// ——— Приёмка станков ———

export async function AcceptanceTab({
  day,
  today,
}: {
  day: string;
  today: string;
}) {
  const [machines, marks, staff, shifts] = await Promise.all([
    getAcceptanceMachines(),
    getAcceptanceForDay(day),
    getWorkshopStaff(),
    getShiftsForDay(day),
  ]);
  const returnPath = href("accept", day === today ? {} : { day });
  const summary = summarizeAcceptance(machines, marks);
  const inShift = new Set(
    shifts.filter((s) => s.startedAt).map((s) => s.userId),
  );
  // Сначала те, кто сегодня принял смену, — их чаще всего и выбирают.
  const operators = [...staff].sort(
    (a, b) => Number(inShift.has(b.id)) - Number(inShift.has(a.id)),
  );
  return (
    <>
      <div className={styles.monthNav}>
        <Link href={href("accept", { day: addDaysToDateKey(day, -1) })}>←</Link>
        <strong>
          {day === today ? "Сегодня, " : ""}
          {day.split("-").reverse().join(".")}
        </strong>
        {day < today ? (
          <Link href={href("accept", { day: addDaysToDateKey(day, 1) })}>
            →
          </Link>
        ) : null}
      </div>
      <dl className={styles.summary}>
        <div>
          <dt>Станков</dt>
          <dd>{summary.total}</dd>
        </div>
        <div data-tone={summary.start.marked < summary.total ? "warn" : "good"}>
          <dt>Принято утром</dt>
          <dd>
            {summary.start.marked} из {summary.total}
          </dd>
        </div>
        <div data-tone={summary.end.marked < summary.total ? "warn" : "good"}>
          <dt>Принято вечером</dt>
          <dd>
            {summary.end.marked} из {summary.total}
          </dd>
        </div>
        <div
          data-tone={
            summary.start.issues + summary.end.issues ? "bad" : undefined
          }
        >
          <dt>С замечаниями</dt>
          <dd>{summary.start.issues + summary.end.issues}</dd>
        </div>
      </dl>

      <section className={styles.section}>
        <h2>Приёмка станков</h2>
        <p className={styles.hint}>
          Утром отметьте, в каком состоянии приняли каждый станок, вечером — в
          каком его сдали. Сохраняется, кто отметил и во сколько. Отметку можно
          исправить или снять.
        </p>
        <ul className={styles.machineList}>
          {machines.map((machine) => (
            <li
              key={machine.id}
              id={`m-${machine.id}`}
              className={styles.machine}
            >
              <header>
                <strong>{machine.name}</strong>
                <span className={styles.muted}>
                  {workStationLabels[machine.station]}
                </span>
              </header>
              <div className={styles.machinePhases}>
                {acceptancePhases.map((phase) => {
                  const mark = marks.find(
                    (m) => m.machine === machine.id && m.phase === phase,
                  );
                  const status = mark?.status as AcceptanceStatus | undefined;
                  return (
                    <form
                      key={phase}
                      action={markMachineAcceptanceAction}
                      className={styles.phase}
                      data-status={status ?? "none"}
                    >
                      <input type="hidden" name="day" value={day} />
                      <input type="hidden" name="phase" value={phase} />
                      <input
                        type="hidden"
                        name="machineId"
                        value={machine.id}
                      />
                      <input
                        type="hidden"
                        name="returnPath"
                        value={returnPath}
                      />
                      <div className={styles.phaseHead}>
                        <span>{acceptancePhaseLabels[phase]}</span>
                        {status ? (
                          <span
                            className={styles.pill}
                            data-tone={statusTone[status]}
                          >
                            {acceptanceStatusLabels[status]}
                          </span>
                        ) : (
                          <span className={styles.pill} data-tone="warn">
                            Не отмечен
                          </span>
                        )}
                      </div>
                      {mark ? (
                        <p className={styles.hint}>
                          {mark.checkedByName ?? "—"},{" "}
                          {shiftTimeFormatter.format(mark.checkedAt)}
                          {mark.operatorName
                            ? ` · оператор: ${mark.operatorName}`
                            : ""}
                          {mark.note ? ` · ${mark.note}` : ""}
                        </p>
                      ) : null}
                      <div className={styles.statusChoice}>
                        {(["ok", "issue", "idle"] as const).map((value) => (
                          <label key={value}>
                            <input
                              type="radio"
                              name="status"
                              value={value}
                              defaultChecked={(status ?? "ok") === value}
                            />
                            {value === "ok"
                              ? "В порядке"
                              : value === "issue"
                                ? "Замечания"
                                : "Не работал"}
                          </label>
                        ))}
                      </div>
                      <label className={styles.field}>
                        Оператор
                        <select
                          className={styles.select}
                          name="operatorId"
                          defaultValue={mark?.operatorId ?? ""}
                        >
                          <option value="">Не указан</option>
                          {operators.map((person) => (
                            <option key={person.id} value={person.id}>
                              {person.name}
                              {inShift.has(person.id) ? " · в смене" : ""}
                            </option>
                          ))}
                        </select>
                      </label>
                      <input
                        className={styles.input}
                        name="note"
                        maxLength={1000}
                        defaultValue={mark?.note ?? ""}
                        placeholder="Замечание: что не так (для «Замечания» обязательно)"
                      />
                      <label className={styles.check}>
                        <input type="checkbox" name="fault" />
                        Записать как неисправность и сообщить в Telegram
                      </label>
                      <div className={styles.phaseButtons}>
                        <button className={styles.primary} type="submit">
                          {mark ? "Обновить отметку" : "Отметить"}
                        </button>
                        {mark ? (
                          <button
                            className={styles.secondary}
                            type="submit"
                            name="clear"
                            value="1"
                            formNoValidate
                          >
                            Снять
                          </button>
                        ) : null}
                      </div>
                    </form>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.section}>
        <details>
          <summary>
            <strong>Список станков</strong>{" "}
            <span className={styles.muted}>— добавить, переименовать</span>
          </summary>
          <form action={saveAcceptanceMachinesAction} className={styles.form}>
            <input type="hidden" name="returnPath" value={returnPath} />
            <p className={styles.hint}>
              Чтобы убрать станок, сотрите название. Последняя пустая строка —
              для нового станка.
            </p>
            {[
              ...machines,
              { id: "", name: "", station: "CUTTING" as const },
            ].map((machine, index) => (
              <div key={machine.id || `new-${index}`} className={styles.inline}>
                <input type="hidden" name="machineId" value={machine.id} />
                <input
                  className={styles.input}
                  name="machineName"
                  defaultValue={machine.name}
                  maxLength={80}
                  placeholder="Новый станок"
                  aria-label="Название станка"
                />
                <select
                  className={styles.select}
                  name="machineStation"
                  defaultValue={machine.station}
                  aria-label="Участок"
                >
                  {workStations.map((station) => (
                    <option key={station} value={station}>
                      {workStationLabels[station]}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <div>
              <button className={styles.secondary} type="submit">
                Сохранить список
              </button>
            </div>
          </form>
        </details>
      </section>
    </>
  );
}

// ——— Табель ———

const weekdayShort = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];

export async function TimesheetTab({
  month,
  today,
  title,
}: {
  month: string;
  today: string;
  title: string;
}) {
  const { from, next } = monthBounds(month);
  const [staff, shifts, breakMinutes] = await Promise.all([
    getWorkshopStaff(),
    getShiftsForRange(from, next),
    getBreakMinutes(),
  ]);
  // Табель — для тех, кто отмечается: операторы и все, у кого есть смены.
  const people = staff.filter(
    (p) =>
      p.roleCode === RoleCode.PRODUCTION_OPERATOR ||
      shifts.some((s) => s.userId === p.id),
  );
  const sheet = buildTimesheet({
    month,
    people,
    shifts,
    breakMinutes,
    today,
  });
  const returnPath = href("timesheet", { month });
  const total = sheet.rows.reduce((sum, row) => sum + row.totals.minutes, 0);
  const open = sheet.rows.reduce((sum, row) => sum + row.totals.open, 0);
  const todayRow = sheet.days.indexOf(today);
  const presentToday =
    todayRow >= 0
      ? sheet.rows.filter((row) => row.cells[todayRow].kind === "worked").length
      : null;
  return (
    <>
      <div className={styles.monthNav}>
        <Link href={href("timesheet", { month: shiftMonth(month, -1) })}>
          ←
        </Link>
        <strong>{title}</strong>
        <Link href={href("timesheet", { month: shiftMonth(month, 1) })}>→</Link>
      </div>
      <dl className={styles.summary}>
        <div>
          <dt>Сотрудников</dt>
          <dd>{sheet.rows.length}</dd>
        </div>
        {presentToday !== null ? (
          <div>
            <dt>Сегодня отметились</dt>
            <dd>{presentToday}</dd>
          </div>
        ) : null}
        <div>
          <dt>Часов за месяц</dt>
          <dd>{formatWorkHours(total)}</dd>
        </div>
        <div data-tone={open ? "warn" : undefined}>
          <dt>Смен без ухода</dt>
          <dd>{open}</dd>
        </div>
      </dl>
      <section className={styles.section}>
        <div className={styles.sheetHead}>
          <h2>Табель</h2>
          <a
            className={styles.secondary}
            href={`${basePath}/timesheet?month=${month}`}
          >
            <Download size={16} /> Скачать для Excel
          </a>
        </div>
        <p className={styles.hint}>
          Часы — от отметки «Принять смену» до «Сдать смену»
          {breakMinutes ? `, минус обед ${breakMinutes} мин` : ""}. «?» — смену
          не сдали, часы не посчитаны: нажмите на день и впишите время ухода.
          «…» — сейчас в смене. Жёлтым — опоздание.
        </p>
        <div className={styles.tableWrap}>
          <table className={styles.sheet}>
            <thead>
              <tr>
                <th className={styles.sheetName}>Сотрудник</th>
                <th>Дней</th>
                <th>Часов</th>
                <th>Опозд.</th>
                <th>Отсут.</th>
                {sheet.days.map((day) => (
                  <th
                    key={day}
                    data-weekend={weekdayOf(day) === 0 ? "" : undefined}
                    data-today={day === today ? "" : undefined}
                  >
                    {Number(day.slice(8))}
                    <span>{weekdayShort[weekdayOf(day)]}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map((row) => (
                <tr key={row.id}>
                  <td className={styles.sheetName}>
                    {row.name}
                    {row.station ? (
                      <span className={styles.muted}> · {row.station}</span>
                    ) : null}
                  </td>
                  <td className={styles.sheetTotal}>
                    <strong>{row.totals.worked}</strong>
                  </td>
                  <td className={styles.sheetTotal}>
                    <strong>{formatWorkHours(row.totals.minutes)}</strong>
                    {row.totals.open ? (
                      <span className={styles.muted}> +{row.totals.open}?</span>
                    ) : null}
                  </td>
                  <td className={styles.sheetTotal}>{row.totals.late || ""}</td>
                  <td className={styles.sheetTotal}>
                    {row.totals.absences || ""}
                  </td>
                  {row.cells.map((cell, index) => {
                    const day = sheet.days[index];
                    const link = `${basePath}?${new URLSearchParams({ day, staff: row.id })}#s-${row.id}`;
                    const weekend = weekdayOf(day) === 0 ? "" : undefined;
                    if (cell.kind === "empty")
                      return (
                        <td key={day} data-weekend={weekend}>
                          {day <= today ? (
                            <Link
                              href={link}
                              aria-label={`${row.name}, ${day}`}
                            >
                              ·
                            </Link>
                          ) : null}
                        </td>
                      );
                    if (cell.kind === "absent")
                      return (
                        <td key={day} data-weekend={weekend} data-tone="absent">
                          <Link href={link} title="Отсутствие">
                            {absenceCodes[cell.reason] ?? "О"}
                          </Link>
                        </td>
                      );
                    const range = `${timesheetClock.format(cell.from)}–${cell.to ? timesheetClock.format(cell.to) : "…"}${cell.late ? `, опоздание ${cell.late} мин` : ""}`;
                    return (
                      <td
                        key={day}
                        data-weekend={weekend}
                        data-tone={
                          cell.working
                            ? "working"
                            : cell.minutes === null
                              ? "open"
                              : cell.late
                                ? "late"
                                : "worked"
                        }
                      >
                        <Link href={link} title={range}>
                          {cell.working
                            ? "…"
                            : cell.minutes === null
                              ? "?"
                              : formatWorkHours(cell.minutes)}
                        </Link>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.hint}>
          Б — болезнь, В — выходной или отпуск, У — уважительная причина, Н —
          без подтверждения. Нажмите на день, чтобы открыть смену сотрудника,
          поставить отсутствие или исправить время.
        </p>
      </section>
      <section className={styles.section}>
        <h2>Обед</h2>
        <form action={saveBreakAction} className={styles.inline}>
          <input type="hidden" name="returnPath" value={returnPath} />
          <label className={styles.field}>
            Вычитать из смены, мин
            <input
              className={styles.input}
              type="number"
              name="break"
              min={0}
              max={180}
              step={5}
              defaultValue={breakMinutes}
            />
          </label>
          <button className={styles.secondary} type="submit">
            Сохранить
          </button>
        </form>
        <p className={styles.hint}>
          Вычитается только из смен длиннее 4 часов.
        </p>
      </section>
    </>
  );
}
