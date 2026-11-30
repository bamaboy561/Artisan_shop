import { RoleCode } from "@/generated/prisma";
import { requireAdminSession } from "@/lib/auth/dal";
import { canManageProduction } from "@/lib/auth/roles";
import { productionDateKey } from "@/features/production/queue";
import { monthBounds, parseMonth } from "@/features/production/shift";
import { buildTimesheet, timesheetCsv } from "@/features/production/timesheet";
import {
  getShiftsForRange,
  getWorkshopStaff,
} from "@/lib/server/production-shifts";
import { getBreakMinutes } from "@/lib/server/production-timesheet";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Табель за месяц файлом для Excel.
export async function GET(request: Request) {
  const actor = await requireAdminSession(
    "/login?next=/admin/production/shifts?tab=timesheet",
    "/admin/production/shifts",
  );
  if (!canManageProduction(actor.roleCode))
    return new Response("Forbidden", { status: 403 });
  const today = productionDateKey(new Date());
  const month = parseMonth(
    new URL(request.url).searchParams.get("month"),
    today.slice(0, 7),
  );
  const { from, next } = monthBounds(month);
  const [staff, shifts, breakMinutes] = await Promise.all([
    getWorkshopStaff(),
    getShiftsForRange(from, next),
    getBreakMinutes(),
  ]);
  const people = staff.filter(
    (p) =>
      p.roleCode === RoleCode.PRODUCTION_OPERATOR ||
      shifts.some((s) => s.userId === p.id),
  );
  const csv = timesheetCsv(
    buildTimesheet({ month, people, shifts, breakMinutes, today }),
  );
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="tabel-${month}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
