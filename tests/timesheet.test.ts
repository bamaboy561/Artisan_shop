import assert from "node:assert/strict";
import test from "node:test";
import {
  buildTimesheet,
  clockOnDay,
  dayKeysOfMonth,
  defaultAcceptanceMachines,
  formatWorkHours,
  machineIdFor,
  parseAcceptanceMachines,
  summarizeAcceptance,
  timesheetCsv,
  workedMinutes,
} from "../features/production/timesheet";

test("дни месяца с учётом високосного февраля", () => {
  assert.equal(dayKeysOfMonth("2026-11").length, 30);
  assert.equal(dayKeysOfMonth("2028-02").length, 29);
  assert.equal(dayKeysOfMonth("2026-12")[30], "2026-12-31");
});

test("часы смены: обед вычитается только из длинной смены", () => {
  const from = new Date("2026-11-30T03:00:00Z");
  assert.equal(workedMinutes(from, null, 60), null);
  assert.equal(workedMinutes(from, new Date("2026-11-30T12:00:00Z"), 60), 480);
  assert.equal(workedMinutes(from, new Date("2026-11-30T06:00:00Z"), 60), 180);
  assert.equal(formatWorkHours(480), "8");
  assert.equal(formatWorkHours(510), "8,5");
});

test("время по Бишкеку", () => {
  assert.equal(
    clockOnDay("2026-11-30", "09:15")?.toISOString(),
    "2026-11-30T03:15:00.000Z",
  );
  assert.equal(clockOnDay("2026-11-30", "9:15"), null);
  assert.equal(clockOnDay("x", "09:15"), null);
});

test("табель: часы, незакрытые смены, опоздания и отсутствия", () => {
  const sheet = buildTimesheet({
    month: "2026-11",
    breakMinutes: 60,
    people: [
      { id: "a", name: "Азамат", stationLabel: "Распил" },
      { id: "b", name: "Бакыт" },
    ],
    shifts: [
      {
        userId: "a",
        userName: "Азамат",
        shiftDate: new Date("2026-11-02T00:00:00Z"),
        startedAt: new Date("2026-11-02T03:10:00Z"),
        endedAt: new Date("2026-11-02T12:10:00Z"),
        lateMinutes: 10,
        lateExcused: false,
        absence: null,
      },
      {
        userId: "a",
        userName: "Азамат",
        shiftDate: new Date("2026-11-03T00:00:00Z"),
        startedAt: new Date("2026-11-03T03:00:00Z"),
        endedAt: null,
        lateMinutes: 0,
        lateExcused: false,
        absence: null,
      },
      {
        userId: "b",
        userName: "Бакыт",
        shiftDate: new Date("2026-11-02T00:00:00Z"),
        startedAt: null,
        endedAt: null,
        lateMinutes: 0,
        lateExcused: false,
        absence: "sick",
      },
      {
        userId: "c",
        userName: "Уволенный",
        shiftDate: new Date("2026-11-04T00:00:00Z"),
        startedAt: new Date("2026-11-04T03:00:00Z"),
        endedAt: new Date("2026-11-04T07:00:00Z"),
        lateMinutes: 5,
        lateExcused: true,
        absence: null,
      },
    ],
  });
  const [a, b, c] = sheet.rows;
  assert.deepEqual(a.totals, {
    minutes: 480,
    worked: 2,
    open: 1,
    late: 1,
    absences: 0,
  });
  assert.equal(a.cells[1].kind, "worked");
  assert.equal(b.cells[1].kind, "absent");
  assert.equal(b.totals.absences, 1);
  assert.equal(c.name, "Уволенный");
  assert.equal(c.totals.late, 0);
  const csv = timesheetCsv(sheet);
  assert.ok(csv.startsWith("﻿Сотрудник;Участок;01;"));
  assert.match(csv, /Азамат;Распил;;8;\?;/);
  assert.match(csv, /Бакыт;;;Б;/);
});

test("список станков: по умолчанию, проверка и id", () => {
  assert.equal(parseAcceptanceMachines(null), defaultAcceptanceMachines);
  assert.equal(parseAcceptanceMachines("oops"), defaultAcceptanceMachines);
  assert.deepEqual(
    parseAcceptanceMachines(
      JSON.stringify([
        { id: "x", name: " Пила ", station: "EDGING" },
        { id: "x", name: "дубль" },
        { id: "y", name: "Фреза", station: "??" },
      ]),
    ),
    [
      { id: "x", name: "Пила", station: "EDGING" },
      { id: "y", name: "Фреза", station: "CUTTING" },
    ],
  );
  const taken = new Set(["kromka"]);
  assert.equal(machineIdFor("Kromka", taken), "kromka-2");
  assert.equal(machineIdFor("Новый станок", taken), "новый-станок");
});

test("сводка приёмки считает только станки из списка", () => {
  const summary = summarizeAcceptance(defaultAcceptanceMachines, [
    { machine: "holzma", phase: "start", status: "ok" },
    { machine: "edge", phase: "start", status: "issue" },
    { machine: "edge", phase: "end", status: "ok" },
    { machine: "old", phase: "start", status: "ok" },
  ]);
  assert.deepEqual(summary, {
    total: 5,
    start: { marked: 2, issues: 1 },
    end: { marked: 1, issues: 0 },
  });
});
