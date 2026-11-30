// Табель цеха и приёмка станков: чистые функции без БД,
// чтобы их можно было проверить тестами.

import type { WorkStation } from "./cycle-time";

// Тот же список, что workStations в cycle-time.ts; копия, чтобы этот файл
// не тянул за собой серверные модули.
const workStations: readonly WorkStation[] = ["CUTTING", "EDGING", "DRILLING"];
import { productionTimeZone } from "./queue";
import type { AbsenceReason } from "./shift";

// ——— Станки для приёмки ———

export type AcceptanceMachine = {
  id: string;
  name: string;
  station: WorkStation;
};

export const defaultAcceptanceMachines: AcceptanceMachine[] = [
  { id: "holzma", name: "HOMAG / HOLZMA (раскрой)", station: "CUTTING" },
  { id: "altendorf", name: "Altendorf (форматник)", station: "CUTTING" },
  { id: "nesting", name: "Nesting EK-2128", station: "CUTTING" },
  { id: "edge", name: "Кромочный станок", station: "EDGING" },
  { id: "excitech", name: "Excitech (присадка)", station: "DRILLING" },
];

export const maxAcceptanceMachines = 20;

export function parseAcceptanceMachines(
  value: string | null | undefined,
): AcceptanceMachine[] {
  if (!value) return defaultAcceptanceMachines;
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return defaultAcceptanceMachines;
    const seen = new Set<string>();
    const list: AcceptanceMachine[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const { id, name, station } = item as Record<string, unknown>;
      if (typeof id !== "string" || typeof name !== "string") continue;
      if (!id || !name.trim() || seen.has(id)) continue;
      seen.add(id);
      list.push({
        id: id.slice(0, 40),
        name: name.trim().slice(0, 80),
        station: (workStations as readonly string[]).includes(String(station))
          ? (station as WorkStation)
          : "CUTTING",
      });
    }
    return list.slice(0, maxAcceptanceMachines);
  } catch {
    return defaultAcceptanceMachines;
  }
}

// Новый станок получает id из названия; уже существующим оставляем их id,
// чтобы прошлые отметки не потерялись при переименовании.
export function machineIdFor(name: string, taken: Set<string>) {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9а-яё]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 30) || "stanok";
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  taken.add(id);
  return id;
}

export const acceptancePhases = ["start", "end"] as const;
export type AcceptancePhase = (typeof acceptancePhases)[number];
export const acceptancePhaseLabels: Record<AcceptancePhase, string> = {
  start: "Начало смены",
  end: "Конец смены",
};

export function parseAcceptancePhase(value: unknown): AcceptancePhase | null {
  return value === "start" || value === "end" ? value : null;
}

export type AcceptanceStatus = "ok" | "issue" | "idle";
export const acceptanceStatusLabels: Record<AcceptanceStatus, string> = {
  ok: "Принят, в порядке",
  issue: "Есть замечания",
  idle: "Не работал сегодня",
};

export function parseAcceptanceStatus(value: unknown): AcceptanceStatus | null {
  return value === "ok" || value === "issue" || value === "idle" ? value : null;
}

export type AcceptanceMark = {
  machine: string;
  phase: string;
  status: string;
};

export function summarizeAcceptance(
  machines: AcceptanceMachine[],
  marks: AcceptanceMark[],
) {
  const count = (phase: AcceptancePhase) => {
    const own = marks.filter(
      (mark) =>
        mark.phase === phase && machines.some((m) => m.id === mark.machine),
    );
    return {
      marked: own.length,
      issues: own.filter((mark) => mark.status === "issue").length,
    };
  };
  return { total: machines.length, start: count("start"), end: count("end") };
}

// ——— Табель ———

export type TimesheetShift = {
  userId: string;
  userName: string;
  shiftDate: Date;
  startedAt: Date | null;
  endedAt: Date | null;
  lateMinutes: number;
  lateExcused: boolean;
  absence: string | null;
};

export type TimesheetCell =
  | { kind: "empty" }
  | { kind: "absent"; reason: AbsenceReason | string }
  | {
      kind: "worked";
      minutes: number | null; // null — смена не сдана, часов нет
      working: boolean; // сегодняшняя смена ещё идёт
      from: Date;
      to: Date | null;
      late: number;
    };

export const absenceCodes: Record<string, string> = {
  sick: "Б",
  leave: "В",
  excused: "У",
  unexcused: "Н",
};

export function dayKeysOfMonth(month: string) {
  const [year, mon] = month.split("-").map(Number);
  const days = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return Array.from(
    { length: days },
    (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`,
  );
}

// 0 — воскресенье.
export function weekdayOf(dayKey: string) {
  return new Date(`${dayKey}T00:00:00.000Z`).getUTCDay();
}

export function workedMinutes(
  startedAt: Date,
  endedAt: Date | null,
  breakMinutes: number,
) {
  if (!endedAt) return null;
  const raw = Math.round((endedAt.getTime() - startedAt.getTime()) / 60000);
  if (raw <= 0) return 0;
  // Обед вычитаем только из смены длиннее 4 часов.
  return raw > 240 ? Math.max(0, raw - breakMinutes) : raw;
}

export function buildTimesheet(input: {
  month: string;
  people: { id: string; name: string; stationLabel?: string | null }[];
  shifts: TimesheetShift[];
  breakMinutes: number;
  today?: string; // незакрытая смена сегодня — ещё идёт, а не «не сдал»
}) {
  const days = dayKeysOfMonth(input.month);
  const people = new Map(
    input.people.map((p) => [p.id, { name: p.name, station: p.stationLabel }]),
  );
  for (const shift of input.shifts)
    if (!people.has(shift.userId))
      people.set(shift.userId, { name: shift.userName, station: null });
  const rows = [...people].map(([id, person]) => {
    const byDay = new Map(
      input.shifts
        .filter((shift) => shift.userId === id)
        .map((shift) => [shift.shiftDate.toISOString().slice(0, 10), shift]),
    );
    let minutes = 0;
    let worked = 0;
    let open = 0;
    let late = 0;
    let absences = 0;
    const cells = days.map((day): TimesheetCell => {
      const shift = byDay.get(day);
      if (!shift) return { kind: "empty" };
      if (shift.absence && !shift.startedAt) {
        absences++;
        return { kind: "absent", reason: shift.absence };
      }
      if (!shift.startedAt) return { kind: "empty" };
      worked++;
      const value = workedMinutes(
        shift.startedAt,
        shift.endedAt,
        input.breakMinutes,
      );
      if (value === null) {
        if (day !== input.today) open++;
      } else minutes += value;
      const lateValue = shift.lateExcused ? 0 : shift.lateMinutes;
      if (lateValue) late++;
      return {
        kind: "worked",
        minutes: value,
        working: value === null && day === input.today,
        from: shift.startedAt,
        to: shift.endedAt,
        late: lateValue,
      };
    });
    return {
      id,
      name: person.name,
      station: person.station ?? null,
      cells,
      totals: { minutes, worked, open, late, absences },
    };
  });
  return { days, rows };
}

export function formatWorkHours(minutes: number) {
  const hours = minutes / 60;
  return Number.isInteger(hours)
    ? String(hours)
    : hours.toFixed(1).replace(".", ",");
}

export const timesheetClock = new Intl.DateTimeFormat("ru-RU", {
  timeZone: productionTimeZone,
  hour: "2-digit",
  minute: "2-digit",
});

// Время «ЧЧ:ММ» по Бишкеку в дату смены.
export function clockOnDay(day: string, clock: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(clock);
  if (!match) return null;
  return new Date(`${day}T${match[1]}:${match[2]}:00+06:00`);
}

function csvCell(value: string | number) {
  const text = String(value);
  return /[";\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// CSV с «;» и BOM — так его сразу правильно открывает Excel.
export function timesheetCsv(sheet: ReturnType<typeof buildTimesheet>) {
  const header = [
    "Сотрудник",
    "Участок",
    ...sheet.days.map((d) => d.slice(8)),
    "Дней",
    "Часов",
    "Не сдал смену",
    "Опозданий",
    "Отсутствий",
  ];
  const lines = sheet.rows.map((row) => [
    row.name,
    row.station ?? "",
    ...row.cells.map((cell) =>
      cell.kind === "empty"
        ? ""
        : cell.kind === "absent"
          ? (absenceCodes[cell.reason] ?? "О")
          : cell.minutes === null
            ? cell.working
              ? "в смене"
              : "?"
            : formatWorkHours(cell.minutes),
    ),
    row.totals.worked,
    formatWorkHours(row.totals.minutes),
    row.totals.open,
    row.totals.late,
    row.totals.absences,
  ]);
  return (
    "﻿" +
    [header, ...lines].map((line) => line.map(csvCell).join(";")).join("\r\n")
  );
}
