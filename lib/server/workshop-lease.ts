import "server-only";
import { getDb } from "@/lib/db";

type Job = "projects" | "machines";
const ttl = { projects: 45, machines: 100 };
const key = (job: Job) => "workshopLease:" + job;

export function workshopInstance(req: Request) {
  const id = req.headers.get("x-artisan-instance") ?? "";
  return /^[A-Za-z0-9_.-]{1,63}:[a-f0-9]{32}$/.test(id) ? id : null;
}

// One conditional write, including first claim. The database clock is shared across deployments.
export async function claimWorkshop(job: Job, instance: string) {
  const rows = await getDb().$queryRaw<{ value: string }[]>`
 INSERT INTO "ProductionShiftSetting" AS lease ("key","value","updatedAt")
 VALUES (${key(job)},${instance},clock_timestamp() AT TIME ZONE 'UTC')
 ON CONFLICT ("key") DO UPDATE SET "value"=EXCLUDED."value","updatedAt"=EXCLUDED."updatedAt"
 WHERE lease."value"=EXCLUDED."value" OR lease."updatedAt" <= EXCLUDED."updatedAt" - ${ttl[job]} * interval '1 second'
 RETURNING "value"`;
  return rows.length === 1;
}
export async function workshopOwner(job: Job) {
  const rows = await getDb().$queryRaw<{ value: string }[]>`
 SELECT "value" FROM "ProductionShiftSetting" WHERE "key"=${key(job)}
 AND "updatedAt" > (clock_timestamp() AT TIME ZONE 'UTC') - ${ttl[job]} * interval '1 second'`;
  return rows[0]?.value ?? null;
}
