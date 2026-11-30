import "server-only";

import { randomUUID } from "node:crypto";
import { RoleCode } from "@/generated/prisma";
import { canManageProduction } from "@/lib/auth/roles";
import type { SessionPayload } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import {
  actorName,
  dateFromKey,
  getShiftSettings,
  prepareShifts,
  reportFault,
} from "@/lib/server/production-shifts";
import { lateMinutes } from "@/features/production/shift";
import {
  acceptanceStatusLabels,
  clockOnDay,
  machineIdFor,
  maxAcceptanceMachines,
  parseAcceptanceMachines,
  type AcceptanceMachine,
  type AcceptancePhase,
  type AcceptanceStatus,
} from "@/features/production/timesheet";
import type { WorkStation } from "@/features/production/cycle-time";

const machinesKey = "acceptanceMachines";
const breakKey = "shiftBreakMinutes";

// ——— Список станков ———

export async function getAcceptanceMachines(): Promise<AcceptanceMachine[]> {
  if (!(await prepareShifts())) return parseAcceptanceMachines(null);
  const row = await getDb().productionShiftSetting.findUnique({
    where: { key: machinesKey },
  });
  return parseAcceptanceMachines(row?.value);
}

export async function saveAcceptanceMachines(
  actor: SessionPayload,
  rows: { id: string; name: string; station: WorkStation }[],
) {
  if (!canManageProduction(actor.roleCode)) return "forbidden" as const;
  if (!(await prepareShifts())) return "unavailable" as const;
  const current = await getAcceptanceMachines();
  const known = new Set(current.map((m) => m.id));
  const taken = new Set<string>();
  const list: AcceptanceMachine[] = [];
  for (const row of rows) {
    const name = row.name.trim().slice(0, 80);
    if (!name) continue;
    const id =
      row.id && known.has(row.id) && !taken.has(row.id)
        ? row.id
        : machineIdFor(name, new Set([...known, ...taken]));
    taken.add(id);
    list.push({ id, name, station: row.station });
    if (list.length >= maxAcceptanceMachines) break;
  }
  if (!list.length) return "empty" as const;
  await getDb().productionShiftSetting.upsert({
    where: { key: machinesKey },
    create: { key: machinesKey, value: JSON.stringify(list) },
    update: { value: JSON.stringify(list), updatedAt: new Date() },
  });
  return "saved" as const;
}

// ——— Перерыв для табеля ———

export async function getBreakMinutes() {
  if (!(await prepareShifts())) return 0;
  const row = await getDb().productionShiftSetting.findUnique({
    where: { key: breakKey },
  });
  const value = Number(row?.value);
  return Number.isInteger(value) && value >= 0 && value <= 180 ? value : 0;
}

export async function saveBreakMinutes(actor: SessionPayload, value: number) {
  if (!canManageProduction(actor.roleCode)) return "forbidden" as const;
  if (!(await prepareShifts())) return "unavailable" as const;
  const minutes = Math.min(180, Math.max(0, Math.round(value) || 0));
  await getDb().productionShiftSetting.upsert({
    where: { key: breakKey },
    create: { key: breakKey, value: String(minutes) },
    update: { value: String(minutes), updatedAt: new Date() },
  });
  return "saved" as const;
}

// ——— Приёмка станков ———

export async function getAcceptanceForDay(day: string) {
  if (!(await prepareShifts())) return [];
  return getDb().productionMachineAcceptance.findMany({
    where: { shiftDate: dateFromKey(day) },
    orderBy: { checkedAt: "asc" },
  });
}

export async function markMachineAcceptance(input: {
  actor: SessionPayload;
  day: string;
  machineId: string;
  phase: AcceptancePhase;
  status: AcceptanceStatus | null;
  note: string;
  operatorId: string;
  reportAsFault: boolean;
}) {
  if (!canManageProduction(input.actor.roleCode)) return "forbidden" as const;
  if (!(await prepareShifts())) return "unavailable" as const;
  const machine = (await getAcceptanceMachines()).find(
    (m) => m.id === input.machineId,
  );
  if (!machine) return "unknown" as const;
  const db = getDb();
  const where = {
    shiftDate_machine_phase: {
      shiftDate: dateFromKey(input.day),
      machine: machine.id,
      phase: input.phase,
    },
  };
  // Пустой статус — снять отметку (ошиблись станком или сменой).
  if (!input.status) {
    await db.productionMachineAcceptance.deleteMany({
      where: {
        shiftDate: dateFromKey(input.day),
        machine: machine.id,
        phase: input.phase,
      },
    });
    return "cleared" as const;
  }
  const note = input.note.slice(0, 1000) || null;
  if (input.status === "issue" && !note) return "note-needed" as const;
  let operatorName: string | null = null;
  if (input.operatorId) {
    const user = await db.user.findUnique({
      where: { id: input.operatorId },
      select: { firstName: true, lastName: true, email: true },
    });
    operatorName = user
      ? [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email
      : null;
  }
  const data = {
    machineName: machine.name,
    status: input.status,
    note,
    operatorId: operatorName ? input.operatorId : null,
    operatorName,
    checkedById: input.actor.userId,
    checkedByName: actorName(input.actor),
    checkedAt: new Date(),
  };
  await db.productionMachineAcceptance.upsert({
    where,
    create: {
      id: randomUUID(),
      shiftDate: dateFromKey(input.day),
      machine: machine.id,
      phase: input.phase,
      ...data,
    },
    update: data,
  });
  if (input.status === "issue" && input.reportAsFault)
    await reportFault({
      actor: input.actor,
      station: machine.station,
      machine: machine.name,
      description: `${input.phase === "start" ? "При приёмке" : "При сдаче"}: ${note}`,
      stopped: false,
    });
  return "saved" as const;
}

export { acceptanceStatusLabels };

// ——— Исправление времени в табеле ———

export async function setShiftTimes(input: {
  actor: SessionPayload;
  userId: string;
  day: string;
  start: string;
  end: string;
}) {
  if (!canManageProduction(input.actor.roleCode)) return "forbidden" as const;
  if (!(await prepareShifts())) return "unavailable" as const;
  const startedAt = clockOnDay(input.day, input.start);
  if (!startedAt) return "invalid" as const;
  let endedAt: Date | null = null;
  if (input.end) {
    endedAt = clockOnDay(input.day, input.end);
    if (!endedAt) return "invalid" as const;
    // Ночная смена: уход раньше прихода — значит, на следующий день.
    if (endedAt <= startedAt)
      endedAt = new Date(endedAt.getTime() + 24 * 3600_000);
  }
  // Уход в будущем закрыл бы смену раньше времени: сотрудник не смог бы
  // сдать её сам. Пока смена идёт, поле «Ушёл» оставляют пустым.
  const soon = Date.now() + 5 * 60_000;
  if (startedAt.getTime() > soon || (endedAt && endedAt.getTime() > soon))
    return "future" as const;
  const db = getDb();
  const user = await db.user.findUnique({
    where: { id: input.userId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      productionStation: true,
      role: { select: { code: true } },
    },
  });
  if (!user) return "forbidden" as const;
  const settings = await getShiftSettings();
  const data = {
    startedAt,
    endedAt,
    lateMinutes: lateMinutes(startedAt, settings.start),
    absence: null,
    absenceNote: null,
    // Смену снова открыли — прежнее «принято» мастера больше не относится
    // к будущей сдаче.
    ...(endedAt ? {} : { confirmedAt: null, confirmedByName: null }),
    timeEditedByName: actorName(input.actor),
    timeEditedAt: new Date(),
    updatedAt: new Date(),
  };
  await db.productionShift.upsert({
    where: {
      userId_shiftDate: { userId: user.id, shiftDate: dateFromKey(input.day) },
    },
    create: {
      id: randomUUID(),
      userId: user.id,
      userName:
        [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email,
      shiftDate: dateFromKey(input.day),
      role:
        user.role.code === RoleCode.PRODUCTION_OPERATOR ? "operator" : "master",
      station: user.productionStation ?? null,
      ...data,
    },
    update: data,
  });
  return "saved" as const;
}
